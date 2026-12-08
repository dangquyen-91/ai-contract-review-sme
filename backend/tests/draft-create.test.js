// Unit test cases for DRF-03 createDraft (UTCID01–UTCID10 in the test-case sheet).
const {
  start, stop, business, personal, values, partyOf, expectError, missingId, service, stored,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
const create = (actor, fields = {}, input = values('service')) =>
  service.createDraft(actor, { templateCode: 'service', title: 'Hợp đồng dịch vụ', ourParty: 'provider', input, ...fields });
const without = (input, ...keys) => Object.fromEntries(Object.entries(input).filter(([key]) => !keys.includes(key)));

test('UTCID01: a draft is created from the published template with the company details filled in', async () => {
  const { ownerActor, owner } = await business();
  const draft = await create(ownerActor, {}, without(values('service'), 'companyAddress', 'companyTaxCode'));
  expect(draft).toMatchObject({
    templateCode: 'service', title: 'Hợp đồng dịch vụ', status: 'draft', revision: 0, ourParty: 'provider', content: '', document: null,
    createdBy: owner.id, organization: { name: 'Công ty TNHH Minh Tâm', taxCode: '0312345678' },
    input: { companyAddress: '12 Lê Lợi, Quận 1, TP. Hồ Chí Minh', companyTaxCode: '0312345678', partnerName: 'Nguyễn Văn Kiểm Thử' },
  });
  expect(draft.template).toMatchObject({ code: 'service', version: draft.templateVersion });
  expect(await stored(draft)).toMatchObject({ ownerType: 'organization' });
});

test('UTCID02: values typed by the user win over the company details', async () => {
  const { ownerActor } = await business();
  const draft = await create(ownerActor, {}, { ...values('service'), companyAddress: '99 Nguyễn Huệ, TP. Hồ Chí Minh' });
  expect(draft.input.companyAddress).toBe('99 Nguyễn Huệ, TP. Hồ Chí Minh');
});

test('UTCID03: a studio draft is built with its document and text', async () => {
  const { staffActor } = await business();
  const draft = await create(staffActor, { editorMode: 'studio' });
  expect(draft.document).toBeTruthy();
  expect(draft.content).toContain('HỢP ĐỒNG DỊCH VỤ');
  expect(draft.content).toContain('Nguyễn Văn Kiểm Thử');
});

test('UTCID04: a personal labor draft puts the user\'s name as the employer', async () => {
  const { user, actor } = await personal();
  const draft = await service.createDraft(actor, { templateCode: 'labor', title: 'Hợp đồng lao động', ourParty: partyOf('labor', true), input: {} });
  expect(draft).toMatchObject({ ourParty: 'employee', input: { partnerName: user.name }, organization: { name: user.name, taxCode: '' } });
  expect(await stored(draft)).toMatchObject({ ownerType: 'personal', orgId: null });
});

test('UTCID05: a draft can be saved before every required field is filled', async () => {
  const { ownerActor } = await business();
  const draft = await create(ownerActor, {}, { partnerName: 'Công ty Đối Tác' });
  expect(draft.input).toMatchObject({ partnerName: 'Công ty Đối Tác' });
  expect(draft.input.scope).toBeUndefined();
});

test('UTCID06: a party that the template does not have is rejected', async () => {
  const { ownerActor } = await business();
  await expectError(create(ownerActor, { ourParty: 'employer' }), 'Vai trò giao kết hợp đồng không hợp lệ.', 400);
});

test('UTCID07: unknown fields and invalid values are rejected with every reason', async () => {
  const { ownerActor } = await business();
  await expectError(create(ownerActor, {}, { ...values('service'), bonus: 'x' }), 'Trường không hợp lệ: bonus', 400);
  await expectError(create(ownerActor, {}, { ...values('service'), price: '-5' }), 'Tổng giá trị trước thuế (VND) phải là số dương hợp lệ', 400);
  await expectError(
    create(ownerActor, {}, { ...values('service'), startDate: '2026-02-30', endDate: '2026-01-01' }),
    'Ngày bắt đầu hiệu lực không hợp lệ. Ngày kết thúc phải từ ngày bắt đầu trở đi', 400,
  );
});

test('UTCID08: an end date one day before the start date is rejected, the same day is accepted', async () => {
  const { ownerActor } = await business();
  await expectError(create(ownerActor, {}, { ...values('service'), startDate: '2026-10-25', endDate: '2026-10-24' }), 'Ngày kết thúc phải từ ngày bắt đầu trở đi', 400);
  await expect(create(ownerActor, {}, { ...values('service'), startDate: '2026-10-25', endDate: '2026-10-25' })).resolves.toMatchObject({ status: 'draft' });
});

test('UTCID09: a template outside the workspace is rejected', async () => {
  const { actor } = await personal();
  await expectError(create(actor), 'Loại mẫu hợp đồng không thuộc phạm vi của không gian hiện tại.', 403);
  const { ownerActor } = await business();
  await expectError(
    service.createDraft(ownerActor, { templateCode: 'life_insurance', title: 'Bảo hiểm', ourParty: 'policyholder', input: {} }),
    'Loại mẫu hợp đồng không thuộc phạm vi của không gian hiện tại.', 403,
  );
});

test('UTCID10: a template version that is not published is rejected', async () => {
  const { ownerActor } = await business();
  await expectError(create(ownerActor, { templateId: missingId() }), 'Mẫu chưa phát hành hoặc đã ngừng sử dụng. Hãy chọn mẫu khác.', 409);
});
