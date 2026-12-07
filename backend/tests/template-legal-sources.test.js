// Contract templates cite only laws held in the legal knowledge base, never outside links.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'template-legal-access';
process.env.JWT_REFRESH_SECRET = 'template-legal-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
require('../dist/config/logger').logger.silent = true;
const { CONTRACT_TEMPLATES, getTemplate } = require('../dist/services/drafting/templates');
const { buildStudioTemplate } = require('../dist/services/drafting/studioTemplate');

// Document numbers of the legal sources loaded in the knowledge base.
const KNOWN = ['36/2005/QH11', '91/2015/QH13', '45/2019/QH14', '145/2020/NĐ-CP', '29/2023/QH15',
  '27/2023/QH15', '31/2024/QH15', '08/2022/QH15', '28/2005/PL-UBTVQH11'];
const MISSING = /Chất lượng sản phẩm|người tiêu dùng số|Luật Việc làm|74\/2025|78\/2025|139\/2025|55\/2024|https?:\/\//;
const numbersIn = (text) => text.match(/\b\d{2,3}\/\d{4}\/(?:QH\d{2}|NĐ-CP|PL-UBTVQH\d{2})/g) ?? [];
const textOf = (node) => (node.text ?? '') + (node.content ?? []).map(textOf).join('\n');

test.each(CONTRACT_TEMPLATES.map((template) => [template.code, template]))(
  '%s cites only laws from the knowledge base and no outside links',
  (_code, template) => {
    const text = [template.legalBasis, ...(template.reviewNotes ?? [])].join('\n');
    expect(text).not.toMatch(MISSING);
    for (const number of numbersIn(text)) expect(KNOWN).toContain(number);
  },
);

test('the sales contract opening leaves out laws missing from the knowledge base', () => {
  const sales = getTemplate('sales');
  const text = textOf(buildStudioTemplate(sales, {}, 'Công ty Minh Tâm', 'seller'));
  expect(text).toContain('Căn cứ Luật Thương mại số 36/2005/QH11');
  expect(text).toContain('Căn cứ Bộ luật Dân sự số 91/2015/QH13');
  expect(text).toContain('Căn cứ vào các văn bản hướng dẫn thi hành');
  expect(text).not.toMatch(MISSING);
});
