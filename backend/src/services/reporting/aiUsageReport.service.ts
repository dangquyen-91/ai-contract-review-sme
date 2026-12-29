import { env } from '../../config/env';
import { AI_FEATURES, AiFeature, AiKeyStatusModel, AiSettingModel, AiTokenUsageModel } from '../../models/aiUsage.model';
import { UsageRunModel } from '../../models/subscription.model';
import { AI_PRICES } from '../ai/aiPricing.data';
import { keyFingerprint, vietnamDay } from '../ai/aiUsage.service';

const DAY_MS = 24 * 60 * 60 * 1000;
export const BUDGET_WARNING_PERCENT = 80;
// Features sold in units: their cost can be compared with what a unit is sold for.
const UNIT_FEATURES: AiFeature[] = ['analysis', 'chat', 'drafting'];

type Totals = { calls: number; inputTokens: number; outputTokens: number; costUsd: number };
type Row = Totals & { day: string; model: string; feature: AiFeature; createdAt: Date };

const toVnd = (usd: number) => Math.round(usd * env.USD_VND_RATE);
function totals(rows: Totals[]) {
  const sum = (key: keyof Totals) => rows.reduce((value, row) => value + row[key], 0);
  return { calls: sum('calls'), inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), costVnd: toVnd(sum('costUsd')) };
}

function budgetState(amountVnd: number | null, usedVnd: number) {
  if (!amountVnd) return { amountVnd: null, usedPercent: null, level: 'none' as const };
  const usedPercent = (usedVnd / amountVnd) * 100;
  return { amountVnd, usedPercent, level: usedPercent >= 100 ? ('exceeded' as const) : usedPercent >= BUDGET_WARNING_PERCENT ? ('warning' as const) : ('ok' as const) };
}

/** Tokens and estimated cost of this Vietnam month, against the budget, with the state of the API key. */
export async function getAiUsageReport(now = new Date()) {
  const today = vietnamDay(now);
  const month = today.slice(0, 7);
  const [rows, setting, keys] = await Promise.all([
    AiTokenUsageModel.find({ day: { $gte: `${month}-01`, $lte: today } }).lean() as unknown as Promise<Row[]>,
    AiSettingModel.findOne().lean(),
    AiKeyStatusModel.find({ seenAt: { $gte: new Date(now.getTime() - DAY_MS) } }).sort({ seenAt: -1 }).lean(),
  ]);

  // Units charged before counting began would make a unit look cheaper than it is.
  const since = rows.length ? new Date(Math.min(...rows.map((row) => row.createdAt.getTime()))) : null;
  const units = since
    ? await UsageRunModel.aggregate<{ _id: string; units: number }>([
        { $match: { status: 'succeeded', createdAt: { $gte: since, $lte: now } } },
        { $group: { _id: '$kind', units: { $sum: '$units' } } },
      ])
    : [];

  const used = totals(rows);
  const current = env.GEMINI_API_KEY ? keyFingerprint(env.GEMINI_API_KEY) : null;
  const status = current ? await AiKeyStatusModel.findOne({ fingerprint: current }).lean() : null;
  const keyView = (key: NonNullable<typeof status>) => ({ last4: key.last4, state: key.state, message: key.message ?? null, seenAt: key.seenAt });
  return {
    computedAt: now,
    month,
    model: env.GEMINI_MODEL,
    usdVndRate: env.USD_VND_RATE,
    since,
    today: totals(rows.filter((row) => row.day === today)),
    thisMonth: used,
    features: AI_FEATURES.map((feature) => {
      const total = totals(rows.filter((row) => row.feature === feature));
      const sold = units.find((row) => row._id === feature)?.units ?? 0;
      return { feature, ...total, units: UNIT_FEATURES.includes(feature) ? sold : null, costPerUnitVnd: sold ? Math.round(total.costVnd / sold) : null };
    }).filter((row) => row.calls > 0 || UNIT_FEATURES.includes(row.feature)),
    unpricedModels: [...new Set(rows.map((row) => row.model))].filter((model) => !AI_PRICES[model]),
    budget: budgetState(setting?.monthlyBudgetVnd ?? null, used.costVnd),
    key: { configured: Boolean(current), ...(status ? keyView(status) : { last4: null, state: null, message: null, seenAt: null }) },
    // Another server or worker running on a different key, when Google refused that key.
    otherKeysFailing: keys.filter((key) => key.fingerprint !== current && key.state !== 'ok').map(keyView),
  };
}

type FeatureDay = Totals & { _id: { day: string; feature: AiFeature } };

/**
 * Tokens and estimated cost of the whole platform between two Vietnam days (inclusive),
 * per feature and per day. `units` are the units sold in the same days, to cost a unit.
 * Token rows are per day, so a period cut in the middle of a day counts that whole day.
 */
export async function getAiCostForDays(
  startDay: string,
  endDay: string,
  units: Partial<Record<AiFeature, number>> = {},
) {
  const rows = await AiTokenUsageModel.aggregate<FeatureDay>([
    { $match: { kind: 'usage', day: { $gte: startDay, $lte: endDay } } },
    {
      $group: {
        _id: { day: '$day', feature: '$feature' },
        calls: { $sum: '$calls' },
        inputTokens: { $sum: '$inputTokens' },
        outputTokens: { $sum: '$outputTokens' },
        costUsd: { $sum: '$costUsd' },
      },
    },
  ]);
  const byDay = new Map<string, number>();
  for (const row of rows) byDay.set(row._id.day, (byDay.get(row._id.day) ?? 0) + row.costUsd);
  return {
    ...totals(rows),
    model: env.GEMINI_MODEL,
    usdVndRate: env.USD_VND_RATE,
    features: AI_FEATURES.map((feature) => {
      const total = totals(rows.filter((row) => row._id.feature === feature));
      const sold = UNIT_FEATURES.includes(feature) ? (units[feature] ?? 0) : null;
      return { feature, ...total, units: sold, costPerUnitVnd: sold ? Math.round(total.costVnd / sold) : null };
    }).filter((row) => row.calls > 0 || UNIT_FEATURES.includes(row.feature)),
    daily: new Map([...byDay].map(([day, usd]) => [day, toVnd(usd)])),
  };
}

/** Sets or clears the monthly budget; returns what it was before. */
export async function setAiBudget(monthlyBudgetVnd: number | null) {
  const before = await AiSettingModel.findOneAndUpdate({}, { $set: { monthlyBudgetVnd } }, { upsert: true, new: false }).lean();
  return { previous: before?.monthlyBudgetVnd ?? null };
}
