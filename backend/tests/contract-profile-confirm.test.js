// Unit test cases for CON-10 confirmContractProfile (UTCID01–UTCID08 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

const confirm = (w, contract, body, user = w.owner) => h.call('patch', `/contracts/${contract.id}/profile`, user, body);
const suggested = (space, type, ourParty) => h.addContract(space, {
  type: undefined, ourParty: undefined,
  classification: { status: 'completed', outcome: 'supported', type, ourParty, source: 'ai' },
});

test('UTCID01: the Owner accepts the AI suggestion', async () => {
  const w = await h.business();
  const { contract } = await suggested(w, 'labor', 'employer');
  const response = await confirm(w, contract, { type: 'labor', ourParty: 'employer' });
  expect(response.status).toBe(200);
  expect(await h.ContractModel.findById(contract._id).lean()).toMatchObject({ type: 'labor', ourParty: 'employer' });
});

test('UTCID02: the Owner corrects the suggested type and party', async () => {
  const w = await h.business();
  const { contract } = await suggested(w, 'labor', 'employer');
  await confirm(w, contract, { type: 'service', ourParty: 'client' });
  expect(await h.ContractModel.findById(contract._id).lean()).toMatchObject({ type: 'service', ourParty: 'client' });
});

test('UTCID03: a personal labor contract defaults to the employee party', async () => {
  const p = await h.personal();
  const { contract } = await suggested(p, 'labor', 'employee');
  await confirm(p, contract, { type: 'labor' });
  expect((await h.ContractModel.findById(contract._id).lean()).ourParty).toBe('employee');
});

test('UTCID04: a party that does not belong to the type is rejected', async () => {
  const w = await h.business();
  const { contract } = await suggested(w, 'service', 'client');
  await h.expectError(confirm(w, contract, { type: 'service', ourParty: 'employee' }), 'Bên của bạn phải là một trong: client, provider', 400);
});

test('UTCID05: an unknown contract type is rejected', async () => {
  const w = await h.business();
  const { contract } = await suggested(w, 'labor', 'employer');
  await h.expectError(confirm(w, contract, { type: 'rental_car' }), 'Loại hợp đồng không hợp lệ: rental_car', 400);
});

test('UTCID06: a personal account cannot review a labor contract as the employer', async () => {
  const p = await h.personal();
  const { contract } = await suggested(p, 'labor', 'employee');
  await h.expectError(confirm(p, contract, { type: 'labor', ourParty: 'employer' }),
    'Tài khoản cá nhân chỉ rà soát hợp đồng lao động ở vai trò người lao động.', 400);
});

test('UTCID07: the type cannot change while the contract is being reviewed', async () => {
  const w = await h.business();
  const { contract, version } = await suggested(w, 'labor', 'employer');
  await h.runningReview(w, contract, version);
  await h.expectError(confirm(w, contract, { type: 'service', ourParty: 'client' }), 'Hợp đồng đang được rà soát. Vui lòng chờ hoàn tất.', 409);
});

test('UTCID08: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await suggested(await h.business('Công ty Khác'), 'labor', 'employer');
  await h.expectError(confirm(w, contract, { type: 'labor', ourParty: 'employer' }), 'Không tìm thấy hợp đồng.', 404);
});
