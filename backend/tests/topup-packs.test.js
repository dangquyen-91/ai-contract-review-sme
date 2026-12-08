// Unit test cases for SUB-15 listTopUpPacks (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/payments');
const { TopUpPackModel } = require('../dist/models/subscription.model');
const { listTopUpPacks } = require('../dist/services/billing/topUp.service');

beforeAll(h.start);
afterAll(h.stop);

test('UTCID01: the six packs are listed by audience, kind and price', async () => {
  const packs = await listTopUpPacks();
  expect(packs.map((pack) => [pack.code, pack.price])).toEqual([
    ['business_analysis_50', 199000],
    ['business_chat_300', 99000],
    ['business_drafting_30', 149000],
    ['personal_analysis_10', 49000],
    ['personal_chat_100', 29000],
    ['personal_drafting_10', 49000],
  ]);
});

test('UTCID02: every pack states its units, kind, audience and currency', async () => {
  for (const pack of await listTopUpPacks()) {
    expect(pack).toMatchObject({ currency: 'VND', units: expect.any(Number), kind: expect.stringMatching(/^(analysis|chat|drafting)$/) });
    expect(['personal', 'business']).toContain(pack.audience);
  }
});

test('UTCID03: the catalog is public and needs no sign-in', async () => {
  const response = await h.api().get('/api/v1/top-up-packs');
  expect(response.status).toBe(200);
  expect(response.body.data).toHaveLength(6);
});

test('UTCID04: a changed price is listed as stored', async () => {
  await TopUpPackModel.updateOne({ code: 'personal_chat_100' }, { $set: { price: 39000 } });
  const pack = (await listTopUpPacks()).find((item) => item.code === 'personal_chat_100');
  expect(pack.price).toBe(39000);
  await TopUpPackModel.updateOne({ code: 'personal_chat_100' }, { $set: { price: 29000 } });
});

test('UTCID05: with no pack stored the catalog is empty', async () => {
  const saved = await TopUpPackModel.find().lean();
  await TopUpPackModel.deleteMany({});
  expect(await listTopUpPacks()).toEqual([]);
  await TopUpPackModel.insertMany(saved);
});
