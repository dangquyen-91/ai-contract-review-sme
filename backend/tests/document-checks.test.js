// Unit test cases for PIPE-06 runDocumentChecks (UTCID01–UTCID10 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'document-checks-test-access';
process.env.JWT_REFRESH_SECRET = 'document-checks-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const { runDocumentChecks } = require('../dist/services/playbook/documentChecks.service');

/** Clauses from [type, text] pairs, laid out one after another. */
function clausesOf(...texts) {
  let offset = 0;
  return texts.map(([type, text], index) => {
    const clause = { index, text, startOffset: offset, clauseTypes: [type] };
    offset += text.length + 1;
    return clause;
  });
}
const ARTICLES = [
  ['subject_scope', 'Điều 1. Công việc: nhân viên kinh doanh tại TP. Hồ Chí Minh.'],
  ['wages', 'Điều 2. Mức lương 15.000.000 đồng mỗi tháng, trả vào ngày 05 hằng tháng.'],
  ['termination', 'Điều 3. Mỗi bên báo trước 30 ngày khi đơn phương chấm dứt hợp đồng.'],
];
const codes = (findings) => findings.map((finding) => finding.code);

test('UTCID01: a complete contract has no document findings', () => {
  expect(runDocumentChecks(clausesOf(...ARTICLES))).toEqual([]);
});

test('UTCID02: one place left to fill in is reported with its line', () => {
  const clauses = clausesOf(['parties', 'Bên B: Ông ...................., sinh năm 1990.']);
  const [finding] = runDocumentChecks(clauses);
  expect(finding).toMatchObject({
    code: 'VB-01', clauseIndex: 0, blankCount: 1, detail: 'Còn 1 chỗ trống chưa điền.',
    quote: 'Bên B: Ông ...................., sinh năm 1990.', relatedQuotes: [],
  });
});

test('UTCID03: several blanks on several lines are counted in one finding', () => {
  const clauses = clausesOf(['parties', 'Bên B: Ông ..............., CCCD ...............\nĐịa chỉ: .....................']);
  const [finding] = runDocumentChecks(clauses);
  expect(finding).toMatchObject({ code: 'VB-01', blankCount: 3, detail: 'Còn 3 chỗ trống chưa điền trên 2 dòng.' });
  expect(finding.relatedQuotes).toEqual([expect.objectContaining({ quote: 'Địa chỉ: .....................' })]);
});

test('UTCID04: a reference to an article the contract does not have is reported', () => {
  const clauses = clausesOf(...ARTICLES, ['claims', 'Điều 4. Tranh chấp được giải quyết theo Điều 9 của hợp đồng này.']);
  const findings = runDocumentChecks(clauses);
  expect(findings).toEqual([
    expect.objectContaining({ code: 'VB-02', clauseIndex: 3, quote: 'Điều 9', detail: 'Hợp đồng dẫn chiếu "Điều 9" nhưng không có điều khoản số 9.' }),
  ]);
});

test('UTCID05: references to a law article, or in a contract with fewer than three articles, are not reported', () => {
  const withLaw = clausesOf(...ARTICLES, ['claims', 'Điều 4. Hai bên áp dụng Điều 36 Bộ luật Lao động 2019.']);
  expect(codes(runDocumentChecks(withLaw))).not.toContain('VB-02');
  const short = clausesOf(ARTICLES[0], ['claims', 'Điều 2. Xem Điều 9.']);
  expect(codes(runDocumentChecks(short))).not.toContain('VB-02');
});

test('UTCID06: an appendix that is mentioned but not attached is reported once, unless it is attached or negated', () => {
  const missing = clausesOf(...ARTICLES, ['payment', 'Điều 4. Đơn giá theo Phụ lục 01. Thanh toán theo Phụ lục 01.']);
  expect(runDocumentChecks(missing).filter((finding) => finding.code === 'VB-03')).toEqual([
    expect.objectContaining({ quote: 'Phụ lục 01', detail: 'Hợp đồng dẫn chiếu "Phụ lục 01" nhưng tài liệu tải lên không có phụ lục này.' }),
  ]);
  const attached = clausesOf(...missing.map((clause) => [clause.clauseTypes[0], clause.text]), ['other', 'PHỤ LỤC 01\nBảng đơn giá.']);
  expect(codes(runDocumentChecks(attached))).not.toContain('VB-03');
  const negated = clausesOf(...ARTICLES, ['other', 'Điều 4. Hợp đồng này không có phụ lục kèm theo.']);
  expect(codes(runDocumentChecks(negated))).not.toContain('VB-03');
});

test('UTCID07: an amount whose digits and words differ is reported', () => {
  const clauses = clausesOf(['wages', 'Điều 2. Mức lương 15.000.000 đồng (Mười lăm triệu năm trăm nghìn đồng) mỗi tháng.']);
  expect(runDocumentChecks(clauses)).toEqual([
    expect.objectContaining({ code: 'VB-04', detail: 'Bằng số là 15.000.000, bằng chữ là 15.500.000.' }),
  ]);
  const matching = clausesOf(['wages', 'Điều 2. Mức lương 15.000.000 đồng (Mười lăm triệu đồng) mỗi tháng.']);
  expect(runDocumentChecks(matching)).toEqual([]);
});

test('UTCID08: vague wording in an obligation clause is reported unless the contract defines it', () => {
  const vague = clausesOf(['wages', 'Điều 2. Lương được trả trong thời gian hợp lý.']);
  expect(runDocumentChecks(vague)).toEqual([
    expect.objectContaining({ code: 'VB-05', quote: 'hợp lý', detail: 'Cụm từ "hợp lý" không cho biết cụ thể mức độ hoặc thời gian.' }),
  ]);
  const notAnObligation = clausesOf(['parties', 'Hai bên hợp tác trên tinh thần hợp lý.']);
  expect(runDocumentChecks(notAnObligation)).toEqual([]);
  const defined = clausesOf(
    ['definitions', 'Thời gian hợp lý được hiểu là không quá 5 ngày.'],
    ['wages', 'Điều 2. Lương được trả trong thời gian hợp lý.'],
  );
  expect(codes(runDocumentChecks(defined))).not.toContain('VB-05');
});

test('UTCID09: the same field written with different values is reported with both places', () => {
  const evidence = {
    key: 'wage_amount', state: 'stated', value: 15000000, quote: '15.000.000 đồng', clauseIndex: 1, startOffset: 80, endOffset: 95,
    conflicts: [{ key: 'wage_amount', state: 'stated', value: 12000000, quote: '12.000.000 đồng', clauseIndex: 2, startOffset: 150, endOffset: 165 }],
  };
  const findings = runDocumentChecks(clausesOf(...ARTICLES), [{ label: 'Mức lương', evidence }]);
  expect(findings).toEqual([
    expect.objectContaining({
      code: 'VB-06', clauseIndex: 1, detail: '"Mức lương" được ghi là "15000000" nhưng ở chỗ khác lại là "12000000".',
      relatedQuotes: [{ clauseIndex: 2, quote: '12.000.000 đồng', startOffset: 150, endOffset: 165 }],
    }),
  ]);
});

test('UTCID10: findings are returned in the order they appear in the contract', () => {
  const clauses = clausesOf(
    ['wages', 'Điều 1. Lương được trả kịp thời.'],
    ['parties', 'Bên B: ....................'],
    ['payment', 'Điều 2. Thanh toán theo Phụ lục 02.'],
  );
  const findings = runDocumentChecks(clauses);
  expect(codes(findings)).toEqual(['VB-05', 'VB-01', 'VB-03']);
  expect(findings.map((finding) => finding.startOffset)).toEqual([...findings.map((finding) => finding.startOffset)].sort((a, b) => a - b));
});
