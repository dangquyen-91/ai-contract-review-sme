// Unit test cases for DRF-11 decideDraft (UTCID01–UTCID10 in the test-case sheet).
const {
  start, stop, business, personal, createDraft, generated, updateDraft, decideDraft, values, expectError, stored,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
const CANNOT = 'Bản nháp đã thay đổi hoặc không thể thực hiện thao tác này. Vui lòng tải lại.';
const decide = (actor, draft, action, note = '') => decideDraft(actor, draft.id, draft.revision, action, note);
/** A complete classic draft whose text is exactly `length` characters. */
async function withText(actor, length) {
  const draft = await createDraft(actor);
  return updateDraft(actor, draft.id, { revision: 0, title: draft.title, ourParty: draft.ourParty, input: draft.input, content: 'n'.repeat(length) });
}

test('UTCID01: the Owner completes a generated draft', async () => {
  const { ownerActor, owner } = await business();
  const draft = await generated(ownerActor);
  const done = await decide(ownerActor, draft, 'approve');
  expect(done).toMatchObject({ status: 'approved', revision: draft.revision + 1, decisionNote: '' });
  expect(done.approvedAt).toBeInstanceOf(Date);
  expect(String((await stored(done)).approvedBy)).toBe(owner.id);
});

test('UTCID02: a Staff member who submits completes the draft directly', async () => {
  const { staffActor } = await business();
  const draft = await generated(staffActor);
  expect((await decide(staffActor, draft, 'submit')).status).toBe('approved');
});

test('UTCID03: the Owner can send a draft for approval and return it with a reason', async () => {
  const { ownerActor } = await business();
  const draft = await generated(ownerActor);
  const pending = await decide(ownerActor, draft, 'submit');
  expect(pending.status).toBe('pending_approval');
  const returned = await decide(ownerActor, pending, 'return', 'Bổ sung điều khoản bảo mật.');
  expect(returned).toMatchObject({ status: 'draft', decisionNote: 'Bổ sung điều khoản bảo mật.' });
});

test('UTCID04: a personal draft is completed by its owner, not submitted', async () => {
  const { actor } = await personal();
  const draft = await generated(actor, { code: 'life_insurance' });
  await expectError(decide(actor, draft, 'submit'), 'Hãy tự duyệt bản nháp cá nhân trước khi xuất hợp đồng.', 400);
  expect((await decide(actor, draft, 'approve')).status).toBe('approved');
});

test('UTCID05: a text of 200 characters can be completed, 199 characters cannot', async () => {
  const { ownerActor } = await business();
  await expectError(decide(ownerActor, await withText(ownerActor, 199), 'approve'), 'Vui lòng tạo và kiểm tra nội dung hợp đồng trước.', 400);
  expect((await decide(ownerActor, await withText(ownerActor, 200), 'approve')).status).toBe('approved');
});

test('UTCID06: a draft with required values missing cannot be completed', async () => {
  const { ownerActor } = await business();
  const input = values('service');
  delete input.payment;
  const draft = await createDraft(ownerActor, { input });
  const saved = await updateDraft(ownerActor, draft.id, { revision: 0, title: draft.title, ourParty: draft.ourParty, input: draft.input, content: 'n'.repeat(300) });
  await expectError(decide(ownerActor, saved, 'approve'), 'Vui lòng nhập phương thức, các đợt và thời hạn thanh toán', 400);
});

test('UTCID07: returning a draft needs a reason', async () => {
  const { ownerActor } = await business();
  const pending = await decide(ownerActor, await generated(ownerActor), 'submit');
  await expectError(decide(ownerActor, pending, 'return', '   '), 'Vui lòng nhập lý do yêu cầu chỉnh sửa.', 400);
});

test('UTCID08: a Staff member cannot return a draft', async () => {
  const { staffActor } = await business();
  const draft = await generated(staffActor);
  await expectError(decide(staffActor, draft, 'return', 'Sửa lại'), 'Chỉ chủ tổ chức hoặc chủ bản nháp cá nhân được thực hiện thao tác này.', 403);
});

test('UTCID09: a draft that is not waiting for approval cannot be returned and a completed one cannot be submitted', async () => {
  const { ownerActor } = await business();
  const draft = await generated(ownerActor);
  await expectError(decide(ownerActor, draft, 'return', 'Sửa lại'), CANNOT, 409);
  const done = await decide(ownerActor, draft, 'approve');
  await expectError(decide(ownerActor, done, 'submit'), CANNOT, 409);
});

test('UTCID10: a stale revision is rejected', async () => {
  const { ownerActor } = await business();
  const draft = await generated(ownerActor);
  await expectError(decideDraft(ownerActor, draft.id, draft.revision - 1, 'approve', ''), 'Bản nháp đã thay đổi. Vui lòng tải lại.', 409);
});
