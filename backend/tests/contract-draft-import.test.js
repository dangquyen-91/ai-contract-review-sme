// Importing an uploaded contract file (DOCX/PDF/TXT) as an editable studio draft.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'draft-import-access';
process.env.JWT_REFRESH_SECRET = 'draft-import-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.MONGOMS_DOWNLOAD_DIR = require('path').join(__dirname, '../node_modules/.cache/mongodb-memory-server');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const { createApp } = require('../dist/app');
require('../dist/config/logger').logger.silent = true;
const { OrganizationModel } = require('../dist/models/organization.model');
const { ContractDraftModel } = require('../dist/models/contractDraft.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { createAccount } = require('./helpers/accounts');
const { createDraftDocx } = require('../dist/services/drafting/docx.service');
const { seedPlans, activatePaidSubscription } = require('../dist/services/billing/subscription.service');
const { PlanModel, initializeSubscriptionModels } = require('../dist/models/subscription.model');

let repl, app, org, staff, otherStaff, sequence = 0;
const member = (role, orgId) => createAccount({ role, orgId, name: `Import ${role}`, email: `import-${++sequence}@example.com` });
const upload = (user, buffer, filename, fields = { templateCode: 'service', ourParty: 'provider' }) => {
  let req = request(app).post('/api/v1/contract-drafts/import').set('Authorization', `Bearer ${user.testSession.accessToken}`);
  for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
  return buffer ? req.attach('file', buffer, filename) : req;
};
const CONTRACT = [
  'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
  'HỢP ĐỒNG DỊCH VỤ QUẢNG CÁO',
  '',
  'Điều 1. Phạm vi công việc',
  'Bên B thực hiện chiến dịch quảng cáo cho Bên A.',
  'Điều 2. Giá dịch vụ',
  'Giá dịch vụ là 50.000.000 đồng.',
].join('\n');
const blocks = (document) => document.content.map((node) => [node.type, node.content?.[0]?.text]);

beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(repl.getUri());
  await seedDefaultRoles();
  await initializeSubscriptionModels();
  await seedPlans();
  org = await OrganizationModel.create({ name: 'Công ty Nhập Mẫu', taxCode: '0101234567', address: 'Hà Nội' });
  const plan = await PlanModel.findOne({ code: 'business_starter' });
  await activatePaidSubscription({ orgId: org.id, planCode: plan.code, action: 'purchase', amount: plan.price, paymentReference: 'import-test-plan' });
  staff = await member('staff', org._id);
  otherStaff = await member('staff', org._id);
  app = createApp();
});
afterAll(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

test('a TXT contract becomes a studio draft with headings for its articles', async () => {
  const response = await upload(staff, Buffer.from(CONTRACT), 'Hợp đồng quảng cáo.txt');
  expect(response.status).toBe(201);
  const draft = response.body.data;
  expect(draft).toMatchObject({ title: 'Hợp đồng quảng cáo', templateCode: 'service', ourParty: 'provider', status: 'draft' });
  expect(blocks(draft.document)).toEqual([
    ['paragraph', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'],
    ['heading', 'HỢP ĐỒNG DỊCH VỤ QUẢNG CÁO'],
    ['heading', 'Điều 1. Phạm vi công việc'],
    ['paragraph', 'Bên B thực hiện chiến dịch quảng cáo cho Bên A.'],
    ['heading', 'Điều 2. Giá dịch vụ'],
    ['paragraph', 'Giá dịch vụ là 50.000.000 đồng.'],
  ]);
  expect(draft.document.content[1].attrs).toMatchObject({ level: 1, textAlign: 'center' });
  expect(draft.content).toContain('Giá dịch vụ là 50.000.000 đồng.');
});

test('a Word contract is imported and the given title is used', async () => {
  const docx = await createDraftDocx(CONTRACT);
  const response = await upload(staff, docx, 'hop-dong.docx', { templateCode: 'service', ourParty: 'provider', title: 'Quảng cáo Tết' });
  expect(response.status).toBe(201);
  expect(response.body.data.title).toBe('Quảng cáo Tết');
  expect(response.body.data.content).toContain('Điều 2. Giá dịch vụ');
});

test('the imported draft is only visible to its author', async () => {
  const { body } = await upload(staff, Buffer.from(CONTRACT), 'rieng.txt');
  const other = await request(app).get(`/api/v1/contract-drafts/${body.data.id}`).set('Authorization', `Bearer ${otherStaff.testSession.accessToken}`);
  expect(other.status).toBe(404);
});

test('a request without a file is rejected', async () => {
  const response = await upload(staff, null);
  expect(response.status).toBe(400);
  expect(response.body.error.message).toBe('Vui lòng chọn tệp hợp đồng tối đa 10 MB.');
});

test('an unsupported file type is rejected and nothing is saved', async () => {
  const before = await ContractDraftModel.countDocuments();
  const response = await upload(staff, Buffer.from('image'), 'scan.png');
  expect(response.status).toBe(400);
  expect(response.body.error.message).toBe('Chỉ hỗ trợ tệp PDF có chữ, Word .docx hoặc TXT UTF-8.');
  expect(await ContractDraftModel.countDocuments()).toBe(before);
});

test('an empty file is rejected', async () => {
  const response = await upload(staff, Buffer.from('   \n  '), 'trong.txt');
  expect(response.status).toBe(400);
  expect(response.body.error.message).toBe('Tệp chưa có nội dung chữ đọc được. PDF dạng ảnh cần chuyển thành văn bản trước.');
});

test('an unknown contract type is rejected', async () => {
  const response = await upload(staff, Buffer.from(CONTRACT), 'a.txt', { templateCode: 'unknown', ourParty: 'provider' });
  expect(response.status).toBe(400);
});

test('an invalid role is rejected', async () => {
  const response = await upload(staff, Buffer.from(CONTRACT), 'a.txt', { templateCode: 'service', ourParty: 'Z' });
  expect(response.status).toBe(400);
  expect(response.body.error.message).toBe('Vai trò giao kết hợp đồng không hợp lệ.');
});

// Word files keep their formatting; a file LawScan exported restores the draft it came from.
const JSZip = require('jszip');
const { packageDocx } = require('../dist/services/drafting/docx.service');
const { createStudioDocx } = require('../dist/services/drafting/studioDocx.service');
const { buildStudioTemplate } = require('../dist/services/drafting/studioTemplate');
const { accountTemplate } = require('../dist/services/drafting/templatePolicy');
const run = (text, properties = '') => `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const para = (runs, properties = '') => `<w:p><w:pPr>${properties}</w:pPr>${runs}</w:p>`;
const cell = (text) => `<w:tc>${para(run(text), '<w:jc w:val="center"/>')}</w:tc>`;
const SIGNATURE = '<w:tbl><w:tblPr><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr>'
  + `<w:tr>${cell('ĐẠI DIỆN BÊN A')}${cell('ĐẠI DIỆN BÊN B')}</w:tr><w:tr>${cell('(Ký, ghi rõ họ tên)')}${cell('(Ký, ghi rõ họ tên)')}</w:tr></w:tbl>`;
const NUMBERING = '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
const bullet = (text) => para(run(text), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>');
const formattedDocx = () => packageDocx([
  para(run('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', '<w:b/>'), '<w:jc w:val="center"/>'),
  para(run('Độc lập – Tự do – Hạnh phúc', '<w:b/><w:u w:val="single"/>'), '<w:jc w:val="center"/>'),
  para(''),
  para(run('HỢP ĐỒNG DỊCH VỤ QUẢNG CÁO', '<w:b/><w:sz w:val="32"/>'), '<w:jc w:val="center"/><w:keepNext/>'),
  para(run('Số: 12/2026/HĐDV', '<w:i/>'), '<w:jc w:val="right"/>'),
  para(run('Điều 1. Phạm vi công việc', '<w:b/>'), '<w:jc w:val="both"/><w:keepNext/>'),
  para(run('Bên B thực hiện ') + run('chiến dịch quảng cáo', '<w:b/>') + run(' cho Bên A.'), '<w:jc w:val="both"/>'),
  bullet('Thiết kế nội dung'),
  bullet('Đặt quảng cáo'),
  SIGNATURE,
].join(''), NUMBERING);
const texts = (node) => node.type === 'text' ? node.text : (node.content ?? []).map(texts).join('');
const studio = () => {
  const template = accountTemplate('service', false);
  const values = { reference: '07/2026/HĐDV', partnerName: 'Công ty Đối Tác Quảng Cáo', partnerAddress: 'Đà Nẵng', scope: 'Chạy quảng cáo trên mạng xã hội' };
  return { template, values, document: buildStudioTemplate(template, values, 'Công ty Nhập Mẫu', 'provider') };
};

test('a Word contract keeps its alignment, character formatting, headings, lists and signature table', async () => {
  const response = await upload(staff, await formattedDocx(), 'quang-cao.docx');
  expect(response.status).toBe(201);
  const [nation, motto, title, number, article, body, list, signature] = response.body.data.document.content;
  expect(nation).toMatchObject({ type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', marks: [{ type: 'bold' }] }] });
  expect(motto).toMatchObject({ type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ text: 'Độc lập – Tự do – Hạnh phúc', marks: [{ type: 'bold' }, { type: 'underline' }] }] });
  expect(title).toMatchObject({ type: 'heading', attrs: { level: 1, textAlign: 'center' } });
  expect(number).toMatchObject({ type: 'paragraph', attrs: { textAlign: 'right' }, content: [{ text: 'Số: 12/2026/HĐDV', marks: [{ type: 'italic' }] }] });
  expect(article).toMatchObject({ type: 'heading', attrs: { level: 2, textAlign: 'justify' } });
  expect(body.content).toEqual([{ type: 'text', text: 'Bên B thực hiện ' }, { type: 'text', text: 'chiến dịch quảng cáo', marks: [{ type: 'bold' }] }, { type: 'text', text: ' cho Bên A.' }]);
  expect(list.type).toBe('bulletList');
  expect(list.content.map(texts)).toEqual(['Thiết kế nội dung', 'Đặt quảng cáo']);
  expect(signature).toMatchObject({ type: 'table', attrs: { layout: 'signature' } });
  expect(signature.content.map((row) => row.content.map(texts))).toEqual([['ĐẠI DIỆN BÊN A', 'ĐẠI DIỆN BÊN B'], ['(Ký, ghi rõ họ tên)', '(Ký, ghi rõ họ tên)']]);
});

test('a Word file downloaded from LawScan restores the draft and the filled information exactly', async () => {
  const { template, values, document } = studio();
  const docx = await createStudioDocx(document, template, { templateCode: 'service', document, input: values });
  const response = await upload(staff, docx, 'tai-ve.docx');
  expect(response.status).toBe(201);
  const draft = response.body.data;
  expect(draft.input).toMatchObject(values);
  // Still an uploaded text, so the AI can fill the fields left empty in it.
  expect(draft.uploaded).toBe(true);
  expect(draft.document.content.map(texts)).toEqual(document.content.map(texts));
  expect(draft.document.content.map((node) => [node.type, node.attrs?.textAlign ?? null])).toEqual(document.content.map((node) => [node.type, node.attrs?.textAlign ?? null]));
});

test('a downloaded file changed in Word is read again with its formatting, without the packed draft', async () => {
  const { template, values, document } = studio();
  const zip = await JSZip.loadAsync(await createStudioDocx(document, template, { templateCode: 'service', document, input: values }));
  const xml = await zip.file('word/document.xml').async('string');
  zip.file('word/document.xml', xml.replace('<w:sectPr>', `${para(run('Phụ lục bổ sung trong Word'))}<w:sectPr>`));
  const response = await upload(staff, await zip.generateAsync({ type: 'nodebuffer' }), 'da-sua.docx');
  expect(response.status).toBe(201);
  const draft = response.body.data;
  expect(draft.input.partnerName).toBeUndefined();
  expect(draft.content).toContain('Phụ lục bổ sung trong Word');
  expect(draft.document.content.find((node) => texts(node).startsWith('HỢP ĐỒNG'))).toMatchObject({ type: 'heading', attrs: { level: 1, textAlign: 'center' } });
});

test('a packed draft of another contract type is not restored', async () => {
  const { template, values, document } = studio();
  const docx = await createStudioDocx(document, template, { templateCode: 'service', document, input: values });
  const response = await upload(staff, docx, 'khac-loai.docx', { templateCode: 'sales', ourParty: 'seller' });
  expect(response.status).toBe(201);
  expect(response.body.data.input.partnerName).toBeUndefined();
  expect(response.body.data.content).toContain('Công ty Đối Tác Quảng Cáo');
});

test('an uploaded contract is not filled with the account organization details', async () => {
  // The organization's own address is malformed; it must not leak into an uploaded text.
  await OrganizationModel.updateOne({ _id: org._id }, { $set: { address: 'jjjj, Hà Nội' } });
  const response = await upload(staff, Buffer.from(CONTRACT), 'Hợp đồng bên ngoài.txt');
  expect(response.status).toBe(201);
  const { input } = response.body.data;
  for (const key of ['companyName', 'companyTaxCode', 'companyAddress']) expect(input[key]).toBeUndefined();
  await OrganizationModel.updateOne({ _id: org._id }, { $set: { address: 'Hà Nội' } });
});

test('an uploaded contract is completed even when a value not shown in its text is malformed', async () => {
  const longContract = `${CONTRACT}\n${'Các bên cam kết thực hiện đúng nội dung đã thỏa thuận trong hợp đồng này. '.repeat(4)}`;
  const created = (await upload(staff, Buffer.from(longContract), 'Hợp đồng dài.txt')).body.data;
  await ContractDraftModel.updateOne({ _id: created.id }, { $set: { inputJson: JSON.stringify({ companyAddress: 'jjjj, Hà Nội' }) } });
  const response = await request(app).post(`/api/v1/contract-drafts/${created.id}/decision`)
    .set('Authorization', `Bearer ${staff.testSession.accessToken}`)
    .send({ revision: created.revision, action: 'approve' });
  expect(response.status).toBe(200);
  expect(response.body.data.status).toBe('approved');
});
