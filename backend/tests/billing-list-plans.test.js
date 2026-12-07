// Unit test cases for SUB-01 listPlans (UTCID01–UTCID05 in the test-case sheet).
const { start, stop, call, PlanModel } = require('./helpers/billing');
const { seedPlans, migrateExpertSupport } = require('../dist/services/billing/subscription.service');

const list = () => call('get', '/plans');

beforeAll(start);
afterAll(stop);

test('UTCID01: the four plans are listed from the cheapest, without signing in and without the trial', async () => {
  const response = await list();
  expect(response.status).toBe(200);
  expect(response.body.data.map(({ code, price }) => [code, price])).toEqual([
    ['personal_free', 0],
    ['personal_pro', 99000],
    ['business_starter', 499000],
    ['business_pro', 999000],
  ]);
  for (const plan of response.body.data) expect(plan).not.toHaveProperty('__v');
});

test('UTCID02: the order follows a price changed in the database', async () => {
  await PlanModel.updateOne({ code: 'personal_pro' }, { $set: { price: 600000 } });
  const response = await list();
  expect(response.status).toBe(200);
  expect(response.body.data.map((plan) => plan.code)).toEqual([
    'personal_free', 'business_starter', 'personal_pro', 'business_pro',
  ]);
});

test('UTCID03: an empty catalog returns an empty list', async () => {
  await PlanModel.deleteMany({});
  const response = await list();
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual([]);
});

test('UTCID04: each plan says whether it includes expert support: every plan except Free', async () => {
  await PlanModel.deleteMany({});
  await seedPlans();
  const response = await list();
  expect(Object.fromEntries(response.body.data.map((plan) => [plan.code, plan.expertSupport]))).toEqual({
    personal_free: false, personal_pro: true, business_starter: true, business_pro: true,
  });
});

test('UTCID05: a plan stored before expert support existed is listed with its default after start-up; a set value is kept', async () => {
  await PlanModel.collection.updateOne({ code: 'business_pro' }, { $unset: { expertSupport: '' } });
  await PlanModel.updateOne({ code: 'personal_free' }, { $set: { expertSupport: true } });
  await migrateExpertSupport();
  const plans = Object.fromEntries((await list()).body.data.map((plan) => [plan.code, plan.expertSupport]));
  expect(plans).toMatchObject({ business_pro: true, personal_free: true });
});
