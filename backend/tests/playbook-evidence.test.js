// Unit test cases for PIPE-04 collectContractEvidence (UTCID01–UTCID11 in the test-case sheet).
// The AI model is a fake that answers each kind of request from a table; the labor playbooks,
// quote matching and the verification of values are real.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'evidence-test-access';
process.env.JWT_REFRESH_SECRET = 'evidence-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
jest.mock('../dist/services/ai/llm.service', () => ({
  ...jest.requireActual('../dist/services/ai/llm.service'),
  generateJson: jest.fn(),
}));
const { generateJson } = require('../dist/services/ai/llm.service');
const { createRedactor } = require('../dist/services/ai/redaction.service');
const { collectContractEvidence } = require('../dist/services/playbook/playbookEvidence.service');
const { playbook } = require('./helpers/playbook');

const TEXTS = [
  ['parties', 'HỢP ĐỒNG LAO ĐỘNG giữa Công ty TNHH Minh Tâm và Ông Nguyễn Văn An, điện thoại 0901234567.'],
  ['subject_scope', 'Điều 1. Người lao động làm nhân viên kinh doanh tại TP. Hồ Chí Minh. Lương được trả vào ngày 05 hằng tháng.'],
  ['wages', 'Điều 2. Mức lương 15.000.000 đồng mỗi tháng, trả bằng tiền Việt Nam. Công ty được khấu trừ 10% tiền lương khi người lao động làm hư hỏng tài sản.'],
  ['termination', 'Điều 3. Mỗi bên báo trước 30 ngày khi đơn phương chấm dứt hợp đồng. Hai bên đóng bảo hiểm xã hội theo quy định.'],
];
function clausesOf(texts = TEXTS) {
  let offset = 0;
  return texts.map(([type, text], index) => {
    const clause = { index, text, startOffset: offset, clauseTypes: [type] };
    offset += text.length + 1;
    return clause;
  });
}
const CONTEXT = {
  profileCode: 'labor', contractLabel: 'labor contract', governingLaws: ['Bộ luật Lao động 2019'], legalSourceCodes: [],
  partyCode: 'employee', partyName: 'Người lao động', clauseCategories: [], redactionPolicy: ['phone'],
};
const plain = () => createRedactor('', []);

/**
 * The fake AI. `clause[key]` answers a field inside its own clause, `search[key]` answers the
 * whole-contract lookup, `facts[name]` and `coverage[type]` answer tasks 2 and 3, and
 * `verdict` decides every claim check (supported by default). Unlisted fields are absent.
 */
function fakeAi({ clause = {}, search = {}, facts = {}, coverage = {}, verdict = () => 'supported' } = {}) {
  const prompts = { clause: [], search: [], verify: [] };
  generateJson.mockImplementation(async (prompt) => {
    if (prompt.startsWith('You extract information')) {
      prompts.clause.push(prompt);
      const items = [...prompt.matchAll(/\[itemId=(\d+)\] Clause index=(\d+)[\s\S]*?Fields:\n((?:- key=.*\n?)+)/g)];
      return {
        items: items.map(([, itemId, index, fields]) => ({
          itemId: Number(itemId),
          fields: [...fields.matchAll(/key="([^"]+)"/g)].map(([, key]) => {
            const answer = clause[key];
            return answer && (answer.clauseIndex ?? Number(index)) === Number(index) ? { key, ...answer } : { key, state: 'absent', quote: null };
          }),
        })),
      };
    }
    if (prompt.startsWith('You look up information')) {
      prompts.search.push(prompt);
      const keys = [...prompt.matchAll(/^- key="([^"]+)" →/gm)].map(([, key]) => key);
      const askedFacts = [...prompt.matchAll(/^- fact="([^"]+)":/gm)].map(([, fact]) => fact);
      const askedTopics = [...prompt.matchAll(/^- id="([^"]+)":/gm)].map(([, id]) => id);
      return {
        fields: keys.map((key) => ({ key, ...(search[key.split('.').pop()] ?? { state: 'absent', quote: null }) })),
        facts: askedFacts.map((fact) => ({ fact, ...(facts[fact] ?? facts['*'] ?? { value: 'unknown' }) })),
        coverage: askedTopics.map((id) => ({ id, ...(coverage[id] ?? { covered: false }) })),
      };
    }
    if (prompt.startsWith('You check claims')) {
      prompts.verify.push(prompt);
      const claims = [...prompt.matchAll(/\[id=(c\d+)\] Quote: "([^"]*)"\nClaim: (.*)/g)];
      return { verdicts: claims.map(([, id, quote, claim]) => ({ id, verdict: verdict(claim, quote) })) };
    }
    throw new Error(`Unexpected prompt: ${prompt.slice(0, 40)}`);
  });
  return prompts;
}
const wagesOf = (evidence) => evidence.playbooks.find((group) => group.playbook.clauseTypes.includes('wages'));
const collect = (fields = {}) => collectContractEvidence({ context: CONTEXT, clauses: clausesOf(), redactor: plain(), playbook, ...fields });

beforeEach(() => generateJson.mockReset());

test('UTCID01: a value stated in its own clause is kept with the exact quote and offsets', async () => {
  fakeAi({ clause: { wage_amount: { state: 'stated', quote: 'Mức lương 15.000.000 đồng mỗi tháng', value: '15.000.000 đồng mỗi tháng' } } });
  const evidence = await collect();
  const clauses = clausesOf();
  const start = clauses[2].startOffset + clauses[2].text.indexOf('Mức lương');
  expect(wagesOf(evidence).fields.wage_amount).toMatchObject({
    state: 'stated', foundBy: 'clause', clauseIndex: 2, value: '15.000.000 đồng mỗi tháng',
    quote: 'Mức lương 15.000.000 đồng mỗi tháng', startOffset: start, endOffset: start + 35,
  });
  expect(wagesOf(evidence).clauseIndexes).toEqual([2]);
});

test('UTCID02: a value missing from its clause is found by searching the whole contract', async () => {
  fakeAi({ search: { pay_schedule: { state: 'stated', clauseIndex: 1, quote: 'Lương được trả vào ngày 05 hằng tháng', value: 'ngày 05 hằng tháng' } } });
  const evidence = await collect();
  expect(wagesOf(evidence).fields.pay_schedule).toMatchObject({ state: 'stated', foundBy: 'contract_search', clauseIndex: 1, value: 'ngày 05 hằng tháng' });
});

test('UTCID03: a value whose quote is not in the contract is marked uncertain', async () => {
  fakeAi({ search: { pay_schedule: { state: 'stated', clauseIndex: 2, quote: 'trả lương vào ngày 10 hằng tháng', value: 'ngày 10' } } });
  const evidence = await collect();
  expect(wagesOf(evidence).fields.pay_schedule).toMatchObject({ state: 'uncertain', uncertainReason: 'quote_not_found' });
});

test('UTCID04: a place left with dots to fill in is recorded as a blank', async () => {
  const texts = TEXTS.map(([type, text]) => [type, type === 'wages' ? 'Điều 2. Mức lương: .................. đồng mỗi tháng.' : text]);
  fakeAi({ clause: { wage_amount: { state: 'blank', quote: 'Mức lương: .................. đồng mỗi tháng' } } });
  const evidence = await collect({ clauses: clausesOf(texts) });
  expect(wagesOf(evidence).fields.wage_amount).toMatchObject({ state: 'absent', blank: true, quote: 'Mức lương: .................. đồng mỗi tháng' });
});

test('UTCID05: a percentage written in the quote is accepted without asking the AI to confirm it', async () => {
  const prompts = fakeAi({ clause: { wage_deduction_percent: { state: 'stated', quote: 'khấu trừ 10% tiền lương', numberValue: 10 } } });
  const evidence = await collect();
  expect(wagesOf(evidence).fields.wage_deduction_percent).toMatchObject({ state: 'stated', value: 10 });
  expect(prompts.verify.join('\n')).not.toContain('khấu trừ 10% tiền lương');
});

test('UTCID06: a true/false value the quote contradicts is dropped to absent', async () => {
  fakeAi({
    clause: { wage_in_foreign_currency: { state: 'stated', quote: 'trả bằng tiền Việt Nam', booleanValue: true } },
    verdict: (claim) => (claim.includes('TRUE') ? 'contradicted' : 'supported'),
  });
  const evidence = await collect();
  const field = wagesOf(evidence).fields.wage_in_foreign_currency;
  expect(field.state).toBe('absent');
  expect(field.value).toBeUndefined();
});

test('UTCID07: a value the quote does not clearly support becomes uncertain', async () => {
  fakeAi({
    clause: { wage_in_foreign_currency: { state: 'stated', quote: 'trả bằng tiền Việt Nam', booleanValue: true } },
    verdict: () => 'unclear',
  });
  const evidence = await collect();
  expect(wagesOf(evidence).fields.wage_in_foreign_currency).toMatchObject({
    state: 'uncertain',
    uncertainReason: 'value_not_supported',
  });
});

test('UTCID08: a contract fact backed by a quote is kept, and reset to unknown when the check is unclear', async () => {
  fakeAi({ facts: { '*': { value: 'true', clauseIndex: 3, quote: 'Mỗi bên báo trước 30 ngày' } } });
  const kept = await collect();
  const known = Object.values(kept.facts).filter((fact) => fact.value === true);
  expect(known.length).toBeGreaterThan(0);
  expect(known[0]).toMatchObject({ clauseIndex: 3, quote: 'Mỗi bên báo trước 30 ngày' });
  fakeAi({ facts: { '*': { value: 'true', clauseIndex: 3, quote: 'Mỗi bên báo trước 30 ngày' } }, verdict: () => 'unclear' });
  const reset = await collect();
  expect(Object.values(reset.facts).every((fact) => fact.value === 'unknown')).toBe(true);
});

test('UTCID09: a required topic covered inside another clause is recorded with its quote', async () => {
  fakeAi({ coverage: { social_insurance: { covered: true, clauseIndex: 3, quote: 'Hai bên đóng bảo hiểm xã hội theo quy định' } } });
  const evidence = await collect();
  expect(evidence.clauseCoverage.social_insurance).toMatchObject({ clauseIndex: 3, quote: 'Hai bên đóng bảo hiểm xã hội theo quy định' });
  expect(evidence.clauseCoverage.working_time).toBeUndefined();
});

test('UTCID10: personal data is masked in every request sent to the AI', async () => {
  const clauses = clausesOf();
  const prompts = fakeAi();
  await collectContractEvidence({ context: CONTEXT, clauses, redactor: createRedactor(clauses.map((c) => c.text).join('\n'), ['phone']), playbook });
  const sent = [...prompts.clause, ...prompts.search].join('\n');
  expect(sent).not.toContain('0901234567');
  expect(sent).toMatch(/\[[A-Z_]+_1\]/);
});

test('UTCID11: an AI answer that is invalid twice fails the evidence step', async () => {
  generateJson.mockResolvedValue({ wrong: true });
  await expect(collect()).rejects.toMatchObject({ message: 'AI trả về kết quả kiểm tra không hợp lệ. Vui lòng thử lại.', statusCode: 500 });
});
