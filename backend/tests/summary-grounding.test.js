// Unit test cases for PIPE-08 groundClauseSummaries (UTCID01–UTCID09 in the test-case sheet).
// The AI model is a fake that judges and rewrites summaries; the rule checks are real.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'grounding-test-access';
process.env.JWT_REFRESH_SECRET = 'grounding-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
jest.mock('../dist/services/ai/llm.service', () => ({
  ...jest.requireActual('../dist/services/ai/llm.service'),
  generateJson: jest.fn(),
}));
const { generateJson } = require('../dist/services/ai/llm.service');
const { createRedactor } = require('../dist/services/ai/redaction.service');
const { groundClauseSummaries } = require('../dist/services/analysis/summaryGrounding.service');

const WAGES = 'Điều 2. Tiền lương\nMức lương 15.000.000 đồng mỗi tháng, trả vào ngày 05 hằng tháng.';
const NOTICE = 'Điều 3. Chấm dứt\nBên bị vi phạm thông báo trong thời gian hợp lý trước khi chấm dứt.';
const plain = () => createRedactor('', []);

/**
 * The fake AI: `verdict(summary)` judges each summary (supported by default) and `rewrites`
 * gives the replacement summary of each clause index, or `rewriteError` makes rewriting fail.
 */
function fakeAi({ verdict = () => 'supported', rewrites = {}, rewriteError } = {}) {
  const calls = { verify: 0, rewrite: 0 };
  generateJson.mockImplementation(async (prompt) => {
    if (prompt.startsWith('You check plain-language summaries')) {
      calls.verify++;
      const items = [...prompt.matchAll(/\[id=(\d+)\][\s\S]*?Summary: (.*)/g)];
      return { verdicts: items.map(([, id, summary]) => ({ id, verdict: verdict(summary) })) };
    }
    if (prompt.startsWith('Rewrite the plain-language')) {
      calls.rewrite++;
      if (rewriteError) throw rewriteError;
      return { summaries: Object.entries(rewrites).map(([index, summary]) => ({ index: Number(index), summary })) };
    }
    throw new Error(`Unexpected prompt: ${prompt.slice(0, 40)}`);
  });
  return calls;
}
const ground = (clauses, signal) => groundClauseSummaries(clauses, plain(), signal);

beforeEach(() => generateJson.mockReset());

test('UTCID01: a summary the clause supports is kept as AI verified', async () => {
  const calls = fakeAi();
  const result = await ground([{ index: 2, text: WAGES, summary: 'Lương 15.000.000 đồng mỗi tháng, trả ngày 05.' }]);
  expect(result.get(2)).toEqual({ summary: 'Lương 15.000.000 đồng mỗi tháng, trả ngày 05.', kind: 'ai_verified' });
  expect(calls).toEqual({ verify: 1, rewrite: 0 });
});

test('UTCID02: an amount written in words that equals the clause is accepted', async () => {
  fakeAi();
  const result = await ground([{ index: 2, text: WAGES, summary: 'Lương 15 triệu đồng mỗi tháng.' }]);
  expect(result.get(2).kind).toBe('ai_verified');
});

test('UTCID03: a summary with a number the clause does not have is rewritten without asking the AI to judge it first', async () => {
  const calls = fakeAi({ rewrites: { 2: 'Lương 15.000.000 đồng mỗi tháng.' } });
  const result = await ground([{ index: 2, text: WAGES, summary: 'Lương 20.000.000 đồng mỗi tháng.' }]);
  expect(result.get(2)).toEqual({ summary: 'Lương 15.000.000 đồng mỗi tháng.', kind: 'ai_verified' });
  expect(calls).toEqual({ verify: 1, rewrite: 1 });
  expect(generateJson.mock.calls[0][0]).toContain('con số 20.000.000 không có trong nội dung hợp đồng được trích');
});

test('UTCID04: a summary that drops the vague wording of the clause is rejected', async () => {
  fakeAi({ rewrites: { 3: 'Bên bị vi phạm thông báo trong thời gian hợp lý trước khi chấm dứt.' } });
  const result = await ground([{ index: 3, text: NOTICE, summary: 'Bên bị vi phạm thông báo trước khi chấm dứt trong 7 ngày.' }]);
  const rewritePrompt = generateJson.mock.calls.find(([prompt]) => prompt.startsWith('Rewrite'))[0];
  expect(rewritePrompt).toContain('bỏ mất cụm từ "hợp lý"');
  expect(result.get(3).kind).toBe('ai_verified');
});

test('UTCID05: a summary the AI says is contradicted, and whose rewrite is contradicted too, falls back to an excerpt', async () => {
  fakeAi({ verdict: () => 'contradicted', rewrites: { 2: 'Lương trả đúng hạn.' } });
  const result = await ground([{ index: 2, text: WAGES, summary: 'Lương được trả đúng hạn.' }]);
  expect(result.get(2)).toEqual({ summary: 'Mức lương 15.000.000 đồng mỗi tháng, trả vào ngày 05 hằng tháng.', kind: 'excerpt' });
});

test('UTCID06: when rewriting fails the rejected clause uses its excerpt and the others keep their summary', async () => {
  fakeAi({ verdict: (summary) => (summary.includes('đúng hạn') ? 'unclear' : 'supported'), rewriteError: new Error('LLM service is temporarily unavailable') });
  const result = await ground([
    { index: 2, text: WAGES, summary: 'Lương được trả đúng hạn.' },
    { index: 3, text: NOTICE, summary: 'Bên bị vi phạm thông báo trong thời gian hợp lý trước khi chấm dứt.' },
  ]);
  expect(result.get(2).kind).toBe('excerpt');
  expect(result.get(3).kind).toBe('ai_verified');
});

test('UTCID07: a clause the AI gives no rewrite for falls back to its excerpt', async () => {
  fakeAi({ verdict: () => 'unclear', rewrites: {} });
  const result = await ground([{ index: 2, text: WAGES, summary: 'Lương được trả đúng hạn.' }]);
  expect(result.get(2).kind).toBe('excerpt');
});

test('UTCID08: the excerpt of a long clause stops at a sentence end within 300 characters', async () => {
  const sentence = 'Người lao động được nghỉ phép năm theo quy định của công ty và thoả thuận giữa hai bên. ';
  const long = `Điều 5. Nghỉ phép\n${sentence.repeat(6)}`;
  fakeAi({ verdict: () => 'unclear' });
  const { summary, kind } = (await ground([{ index: 5, text: long, summary: 'Được nghỉ phép.' }])).get(5);
  expect(kind).toBe('excerpt');
  expect(summary.length).toBeLessThanOrEqual(300);
  expect(summary.endsWith('hai bên.')).toBe(true);
  expect(summary.startsWith('Người lao động')).toBe(true);
});

test('UTCID09: a cancelled review stops instead of falling back when rewriting is interrupted', async () => {
  const controller = new AbortController();
  fakeAi({ verdict: () => 'unclear' });
  generateJson.mockImplementation(async (prompt) => {
    if (prompt.startsWith('Rewrite')) {
      controller.abort(new Error('Yêu cầu rà soát đã được hủy.'));
      throw new Error('aborted');
    }
    return { verdicts: [{ id: '2', verdict: 'unclear' }] };
  });
  await expect(ground([{ index: 2, text: WAGES, summary: 'Lương được trả đúng hạn.' }], controller.signal)).rejects.toThrow('aborted');
});
