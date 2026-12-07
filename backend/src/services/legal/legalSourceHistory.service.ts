import { ClientSession, Types } from 'mongoose';
import { logger } from '../../config/logger';
import { AuditAction, AuditEventModel } from '../../models/auditEvent.model';
import { LEGAL_SOURCE_EVENT_ACTIONS, LegalSourceModel } from '../../models/legalSource.model';
import { UserModel } from '../../models/user.model';
import { AppError } from '../../errors/AppError';

export interface LegalActor {
  id: string;
  role: string;
}

export type LegalSourceEventAction = (typeof LEGAL_SOURCE_EVENT_ACTIONS)[number];

export interface LegalSourceEventInput {
  source: { _id: Types.ObjectId | string; code: string; title: string };
  action: LegalSourceEventAction;
  actor: LegalActor;
  details?: Record<string, unknown>;
}

const LEGAL_SOURCE_TARGET = 'legal_source';

const AUDIT_ACTION_OF: Record<LegalSourceEventAction, AuditAction> = {
  created: 'legal_source.create',
  part_appended: 'legal_source.part_append',
  updated: 'legal_source.update',
  status_changed: 'legal_source.status_change',
  ingestion_resumed: 'legal_source.ingestion_resume',
  reparsed: 'legal_source.reparse',
  content_replaced: 'legal_source.replace',
  deleted: 'legal_source.delete',
};

const EVENT_ACTION_OF = new Map(
  Object.entries(AUDIT_ACTION_OF).map(([event, audit]) => [audit as string, event as LegalSourceEventAction]),
);

const isFieldDiff = (action: LegalSourceEventAction) => action === 'updated' || action === 'status_changed';

function eventDocument({ source, action, actor, details }: LegalSourceEventInput) {
  const changes = isFieldDiff(action) ? (details?.changes as Record<string, unknown> | undefined) : details;
  return {
    action: AUDIT_ACTION_OF[action],
    actorId: actor.id,
    actorRole: actor.role,
    target: { type: LEGAL_SOURCE_TARGET, id: String(source._id), code: source.code, label: source.title },
    ...(changes && Object.keys(changes).length ? { changes } : {}),
  };
}

export async function recordLegalSourceEvent(input: LegalSourceEventInput, session?: ClientSession) {
  if (session) {
    await AuditEventModel.create([eventDocument(input)], { session });
    return;
  }
  try {
    await AuditEventModel.create(eventDocument(input));
  } catch (err) {
    logger.error('Failed to record a legal source history event', {
      legalSourceId: String(input.source._id),
      action: input.action,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function comparable(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Types.ObjectId) return value.toString();
  if (Array.isArray(value)) return value.map(comparable);
  if (typeof value === 'object') {
    const plain = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(plain)
        .filter((key) => key !== '_id' && plain[key] !== undefined)
        .sort()
        .map((key) => [key, comparable(plain[key])]),
    );
  }
  return value;
}

export function fieldChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [field, value] of Object.entries(after)) {
    const from = comparable(before[field]);
    const to = comparable(value);
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[field] = { from, to };
  }
  return changes;
}

export interface LegalSourceHistoryQuery {
  page: number;
  limit: number;
  action?: LegalSourceEventAction;
}

export async function actorsById(ids: unknown[]) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (unique.length === 0) return new Map<string, { id: string; name: string; email: string }>();
  const users = await UserModel.find({ _id: { $in: unique } }).select('name email').lean();
  return new Map(users.map((user) => [String(user._id), { id: String(user._id), name: user.name, email: user.email }]));
}

export async function listLegalSourceHistory(legalSourceId: string, { page, limit, action }: LegalSourceHistoryQuery) {
  const target = { 'target.type': LEGAL_SOURCE_TARGET, 'target.id': legalSourceId };
  const filter = { ...target, action: action ? AUDIT_ACTION_OF[action] : { $in: Object.values(AUDIT_ACTION_OF) } };
  const [events, total, exists] = await Promise.all([
    AuditEventModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditEventModel.countDocuments(filter),
    AuditEventModel.exists(target),
  ]);
  if (!exists && !(await LegalSourceModel.exists({ _id: new Types.ObjectId(legalSourceId) }))) {
    throw AppError.notFound('Không tìm thấy văn bản pháp luật.');
  }
  const actors = await actorsById(events.map((event) => event.actorId));
  const items = events.map((event) => {
    const eventAction = EVENT_ACTION_OF.get(event.action) as LegalSourceEventAction;
    const changes = (event.changes ?? undefined) as Record<string, unknown> | undefined;
    return {
      _id: String(event._id),
      action: eventAction,
      code: event.target?.code ?? null,
      title: event.target?.label ?? null,
      actor: actors.get(String(event.actorId)) ?? { id: String(event.actorId), name: null, email: null },
      actorRole: event.actorRole,
      details: isFieldDiff(eventAction) ? { changes: changes ?? {} } : (changes ?? {}),
      createdAt: event.createdAt,
    };
  });
  return { items, total };
}
