// Gemini token counting, the monthly budget and the state of the API key, for Administrators.
process.env.GEMINI_API_KEY = 'test-gemini-key-1234';
process.env.GEMINI_MODEL = 'gemini-3.1-flash-lite';
process.env.USD_VND_RATE = '26000';
const mockModels = { generateContent: jest.fn(), generateContentStream: jest.fn(), embedContent: jest.fn(), get: jest.fn() };
jest.mock('@google/genai', () => ({
  ...jest.requireActual('@google/genai'),
  GoogleGenAI: class { constructor() { this.models = mockModels; } },
}));
const { ApiError } = require('@google/genai');
const { start, stop, account, call, errorOf } = require('./helpers/invitations');
const { usageRow } = require('./helpers/admin');
const { AiTokenUsageModel, AiKeyStatusModel, AiSettingModel } = require('../dist/models/aiUsage.model');
const { UsageRunModel } = require('../dist/models/subscription.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const llm = require('../dist/services/ai/llm.service');
const usage = require('../dist/services/ai/aiUsage.service');
const { getAiUsageReport, setAiBudget } = require('../dist/services/reporting/aiUsageReport.service');

let admin;
const apiError = (status, message) => new ApiError({ status, message: JSON.stringify({ error: { code: status, message } }) });
const answer = (text, usageMetadata) => ({ text, usageMetadata });
// Counting runs in the background; wait until it reaches the database.
async function eventually(read) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Nothing was recorded');
}
const NOW = new Date('2026-12-26T05:00:00Z');

beforeAll(async () => {
  await start();
  await Promise.all([AiTokenUsageModel.init(), AiKeyStatusModel.init(), AiSettingModel.init()]);
  admin = await account('administrator');
});
afterAll(stop);
beforeEach(async () => {
  await Promise.all([AiTokenUsageModel, AiKeyStatusModel, AiSettingModel, UsageRunModel].map((model) => model.deleteMany({})));
  Object.values(mockModels).forEach((mock) => mock.mockReset());
});

test('a call is counted for the feature it was made for, thinking tokens as output', async () => {
  mockModels.generateContent.mockResolvedValue(answer('{"a":1}', { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50 }));
  await usage.withAiFeature('analysis', () => llm.generateJson('x'));
  const row = await eventually(() => AiTokenUsageModel.findOne({ feature: 'analysis' }).lean());
  expect(row).toMatchObject({ calls: 1, inputTokens: 1000, outputTokens: 250, model: 'gemini-3.1-flash-lite', day: usage.vietnamDay(new Date()) });
  expect(row.costUsd).toBeCloseTo((1000 * 0.25 + 250 * 1.5) / 1e6, 10);
});

test('a stream counts its last total once, even when the reader stops early', async () => {
  mockModels.generateContentStream.mockImplementation(async () => (async function* () {
    yield answer('Xin ', { promptTokenCount: 10, candidatesTokenCount: 1 });
    yield answer('chào', { promptTokenCount: 10, candidatesTokenCount: 2 });
    yield answer('!', { promptTokenCount: 10, candidatesTokenCount: 3 });
  })());
  await usage.withAiFeature('chat', async () => {
    for await (const token of llm.generateTextStream('x')) if (token === 'chào') break;
  });
  expect(await eventually(() => AiTokenUsageModel.findOne({ feature: 'chat' }).lean())).toMatchObject({ calls: 1, inputTokens: 10, outputTokens: 2 });
});

test('embedding tokens, which Google does not report, are estimated from the text', async () => {
  mockModels.embedContent.mockResolvedValue({ embeddings: [{ values: [1] }] });
  await llm.embedTexts(['a'.repeat(300)], { taskType: 'RETRIEVAL_DOCUMENT', feature: 'content' });
  const row = await eventually(() => AiTokenUsageModel.findOne({ feature: 'content' }).lean());
  expect(row.inputTokens).toBe(llm.estimateTokens(['a'.repeat(300)]));
});

test('simultaneous first calls of the day add up in one row', async () => {
  await Promise.all(Array.from({ length: 10 }, () => usage.recordTokens('gemini-3.1-flash-lite', { input: 5, output: 1 }, 'chat', NOW)));
  const rows = await AiTokenUsageModel.find().lean();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ calls: 10, inputTokens: 50, outputTokens: 10 });
});

test('usage, key and setting rows share one collection, each kind with its own uniqueness', async () => {
  await usage.recordTokens('gemini-3.1-flash-lite', { input: 1, output: 1 }, 'chat', NOW);
  await usage.recordTokens('gemini-3.1-flash-lite', { input: 1, output: 1 }, 'analysis', NOW);
  await AiKeyStatusModel.create([{ fingerprint: 'a', last4: 'a', state: 'ok', seenAt: NOW }, { fingerprint: 'b', last4: 'b', state: 'ok', seenAt: NOW }]);
  await setAiBudget(1000);
  await setAiBudget(2000);
  const rows = await AiTokenUsageModel.collection.find().toArray();
  expect(AiTokenUsageModel.collection.name).toBe('airecords');
  expect(rows.map((row) => row.kind).sort()).toEqual(['key', 'key', 'setting', 'usage', 'usage']);
  await expect(AiKeyStatusModel.create({ fingerprint: 'a', last4: 'a', state: 'ok', seenAt: NOW })).rejects.toMatchObject({ code: 11000 });
  await expect(AiSettingModel.create({ monthlyBudgetVnd: 1 })).rejects.toMatchObject({ code: 11000 });
  await expect(AiTokenUsageModel.create({ day: '2026-12-26', model: 'gemini-3.1-flash-lite', feature: 'chat' })).rejects.toMatchObject({ code: 11000 });
});

test('a day follows Vietnam time and cached input is cheaper', () => {
  expect(usage.vietnamDay(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
  expect(usage.tokenCostUsd('gemini-3.1-flash-lite', { input: 1e6, cachedInput: 1e6, output: 0 })).toBeCloseTo(0.025, 10);
  expect(usage.tokenCostUsd('unknown-model', { input: 1e6, output: 1e6 })).toBe(0);
});

test('only errors about the key or its quota change the key state', () => {
  expect([401, 403, 429, 500, 404].map((status) => usage.keyStateOf(apiError(status, 'x')))).toEqual(['invalid', 'invalid', 'limited', null, null]);
  expect(usage.keyStateOf(apiError(400, 'API key not valid.'))).toBe('invalid');
  expect(usage.keyStateOf(apiError(400, 'Bad request'))).toBeNull();
  expect(usage.keyStateOf(new Error('API key not valid'))).toBeNull();
});

test('a refused key shows in the report with its last characters only, and recovers with the next answer', async () => {
  mockModels.generateContent.mockRejectedValueOnce(apiError(401, 'API key not valid. Please pass a valid API key.'));
  await expect(llm.generateText('x')).rejects.toBeInstanceOf(ApiError);
  await eventually(() => AiKeyStatusModel.exists({ state: 'invalid' }));
  const { key } = await getAiUsageReport();
  expect(key).toMatchObject({ configured: true, last4: '1234', state: 'invalid', message: 'API key not valid. Please pass a valid API key.' });
  expect(JSON.stringify(await AiKeyStatusModel.find().lean())).not.toContain('test-gemini-key');
  mockModels.generateContent.mockResolvedValueOnce(answer('ok', { promptTokenCount: 1 }));
  await llm.generateText('x');
  await eventually(() => AiKeyStatusModel.exists({ state: 'ok', message: null }));
});

test('the report adds up today and the month, the cost per unit sold and the budget level', async () => {
  const million = (output) => ({ input: 0, output });
  await usage.recordTokens('gemini-3.1-flash-lite', million(1e6), 'analysis', NOW);
  await usage.recordTokens('gemini-3.1-flash-lite', million(1e6), 'analysis', new Date('2026-12-02T05:00:00Z'));
  await usage.recordTokens('gemini-3.1-flash-lite', million(1e6), 'analysis', new Date('2026-11-30T05:00:00Z'));
  await usage.recordTokens('new-model', million(5), 'other', NOW);
  await AiTokenUsageModel.collection.updateMany({}, { $set: { createdAt: new Date('2026-12-02T05:00:00Z') } });
  await UsageRunModel.collection.insertMany([
    usageRow({ kind: 'analysis', status: 'succeeded', units: 10, createdAt: new Date('2026-12-05T00:00:00Z') }),
    usageRow({ kind: 'analysis', status: 'succeeded', units: 90, createdAt: new Date('2026-12-01T00:00:00Z') }),
    usageRow({ kind: 'analysis', status: 'failed', units: 90, createdAt: new Date('2026-12-05T00:00:00Z') }),
  ]);
  const report = await getAiUsageReport(NOW);
  expect(report).toMatchObject({ month: '2026-12', today: { costVnd: 39000 }, thisMonth: { costVnd: 78000 }, unpricedModels: ['new-model'], budget: { amountVnd: null, level: 'none' } });
  expect(report.features.find((row) => row.feature === 'analysis')).toMatchObject({ costVnd: 78000, units: 10, costPerUnitVnd: 7800 });
  expect(report.features.find((row) => row.feature === 'chat')).toMatchObject({ calls: 0, costPerUnitVnd: null });
  const level = async (amount) => { await setAiBudget(amount); return (await getAiUsageReport(NOW)).budget.level; };
  expect([await level(100000), await level(97500), await level(78000), await level(null)]).toEqual(['ok', 'warning', 'exceeded', 'none']);
});

test('another server on a key Google refuses is reported apart from the current key', async () => {
  await AiKeyStatusModel.create([
    { fingerprint: 'other', last4: 'zzzz', state: 'invalid', message: 'No', seenAt: NOW },
    { fingerprint: 'old', last4: 'yyyy', state: 'invalid', message: 'No', seenAt: new Date(NOW.getTime() - 2 * 86400000) },
    { fingerprint: 'fine', last4: 'xxxx', state: 'ok', seenAt: NOW },
  ]);
  expect((await getAiUsageReport(NOW)).otherKeysFailing.map((key) => key.last4)).toEqual(['zzzz']);
});

test('checking the key spends no tokens; an accepted key stays limited until a real answer', async () => {
  mockModels.get.mockResolvedValue({});
  expect((await call('post', '/ai-usage/key-check', admin)).body.data).toEqual({ accepted: true });
  expect(await AiKeyStatusModel.exists({ state: 'ok' })).toBeTruthy();
  await usage.recordKeyState('limited', apiError(429, 'Quota'));
  await call('post', '/ai-usage/key-check', admin);
  expect(await AiKeyStatusModel.exists({ state: 'limited' })).toBeTruthy();
  mockModels.get.mockRejectedValueOnce(apiError(400, 'API key not valid.'));
  expect((await call('post', '/ai-usage/key-check', admin)).body.data).toEqual({ accepted: false });
  mockModels.get.mockRejectedValueOnce(new Error('offline'));
  expect((await call('post', '/ai-usage/key-check', admin)).status).toBe(503);
  mockModels.get.mockRejectedValueOnce(apiError(404, 'missing'));
  expect(errorOf(await call('post', '/ai-usage/key-check', admin))).toContain('GEMINI_MODEL');
  expect(mockModels.generateContent).not.toHaveBeenCalled();
});

test('only an Administrator reads the report and sets a valid budget, which is audited once', async () => {
  for (const role of ['manager', 'expert', 'user']) expect((await call('get', '/ai-usage', await account(role))).status).toBe(403);
  for (const monthlyBudgetVnd of [0, -5, 1.5, 'abc', undefined, 2e9])
    expect((await call('put', '/ai-usage/budget', admin, { monthlyBudgetVnd })).status).toBe(400);
  const saved = await call('put', '/ai-usage/budget', admin, { monthlyBudgetVnd: 500000 });
  expect(saved.status).toBe(200);
  expect(saved.body.data.budget).toMatchObject({ amountVnd: 500000, usedPercent: 0, level: 'ok' });
  await call('put', '/ai-usage/budget', admin, { monthlyBudgetVnd: 500000 });
  const events = await AuditEventModel.find({ action: 'ai_job.budget_update' }).lean();
  expect(events).toHaveLength(1);
  expect(events[0].changes).toEqual({ monthlyBudgetVnd: { from: null, to: 500000 } });
});
