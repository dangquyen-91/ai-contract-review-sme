// Unit test cases for SUB-16 listPlanCatalog (UTCID01–UTCID07 in the test-case sheet).
const { start, stop, account, call } = require('./helpers/invitations');
const { PlanModel, TopUpPackModel, TrialPlanModel } = require('../dist/models/subscription.model');
const { PaymentModel } = require('../dist/models/payment.model');
const { seedPlans } = require('../dist/services/billing/subscription.service');
const { seedTopUpPacks } = require('../dist/services/billing/topUp.service');
const { listPlanCatalog } = require('../dist/services/billing/planCatalog.service');
const mongoose = require('mongoose');

const MINUTE = 60_000;
let manager, sequence = 9_300_000_000_000;
beforeAll(async () => {
  await start();
  await PaymentModel.init();
  await seedTopUpPacks();
  manager = await account('manager');
});
afterAll(stop);
beforeEach(() => PaymentModel.deleteMany({}));

/** Stores an order for a plan or pack; it is open and waiting for payment unless `fields` says otherwise. */
const order = (fields) => PaymentModel.create({
  orderCode: ++sequence, orgId: new mongoose.Types.ObjectId(), createdBy: new mongoose.Types.ObjectId(), idempotencyKey: `catalog-list-${sequence}`,
  action: 'purchase', amount: 99000, status: 'pending', isOpen: true, expiresAt: new Date(Date.now() + 15 * MINUTE), ...fields,
});
const openOf = (items, code) => items.find((item) => item.code === code).openOrders;

test('UTCID01: the four sellable plans and the six top-up packs are listed; the business trial is shown apart', async () => {
  const { plans, topUpPacks, trial } = await listPlanCatalog();
  expect(plans.map((plan) => plan.code).sort()).toEqual(['business_pro', 'business_starter', 'personal_free', 'personal_pro']);
  expect(trial).toMatchObject({ code: 'business_trial', price: 0, durationDays: 7 });
  expect(topUpPacks).toHaveLength(6);
  expect(plans.every((plan) => plan.openOrders === 0 && plan.updatedAt instanceof Date)).toBe(true);
});

test('UTCID02: each plan shows its price, limits and whether it includes expert support', async () => {
  const { plans } = await listPlanCatalog();
  expect(plans.find((plan) => plan.code === 'personal_free')).toMatchObject({ price: 0, memberLimit: 1, expertSupport: false });
  expect(plans.find((plan) => plan.code === 'business_pro')).toMatchObject({ price: 999000, analysisLimit: 600, memberLimit: 15, expertSupport: true });
});

test('UTCID03: an order waiting for payment and a paid order not yet activated each lock their plan or pack', async () => {
  await order({ planCode: 'personal_pro' });
  await order({ planCode: 'personal_pro', status: 'paid', paidAt: new Date(), expiresAt: new Date(Date.now() - MINUTE) });
  await order({ purpose: 'top_up', packCode: 'business_chat_300' });
  const { plans, topUpPacks } = await listPlanCatalog();
  expect(openOf(plans, 'personal_pro')).toBe(2);
  expect(openOf(topUpPacks, 'business_chat_300')).toBe(1);
  expect(openOf(plans, 'business_pro')).toBe(0);
});

test('UTCID04: an expired or closed order no longer locks anything', async () => {
  await order({ planCode: 'business_starter', expiresAt: new Date(Date.now() - MINUTE) });
  await order({ planCode: 'business_starter', status: 'paid', paidAt: new Date(), fulfilledAt: new Date(), isOpen: false });
  expect(openOf((await listPlanCatalog()).plans, 'business_starter')).toBe(0);
});

test('UTCID05: with no plan, pack or trial stored the catalog is empty', async () => {
  const [plans, packs, trials] = await Promise.all([PlanModel.find().lean(), TopUpPackModel.find().lean(), TrialPlanModel.find().lean()]);
  await Promise.all([PlanModel.deleteMany({}), TopUpPackModel.deleteMany({}), TrialPlanModel.deleteMany({})]);
  try {
    expect(await listPlanCatalog()).toEqual({ plans: [], topUpPacks: [], trial: null });
  } finally {
    await Promise.all([PlanModel.insertMany(plans), TopUpPackModel.insertMany(packs), TrialPlanModel.insertMany(trials)]);
    await seedPlans();
  }
});

test('UTCID06: a Manager reads the catalog through the API, uncached', async () => {
  const response = await call('get', '/plan-catalog', manager);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toContain('no-store');
  expect(response.body.data.plans).toHaveLength(4);
});

test('UTCID07: Administrator, Expert, Owner and personal User cannot read the catalog', async () => {
  for (const role of ['administrator', 'expert', 'owner', 'user']) {
    expect((await call('get', '/plan-catalog', await account(role))).status).toBe(403);
  }
});
