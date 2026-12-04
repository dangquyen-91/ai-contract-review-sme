import { AppError } from '../../errors/AppError';
import { AuditAction, ORGANIZATION_ACTIVITY_GROUPS } from '../../models/auditEvent.model';
import { ContractModel } from '../../models/contract.model';
import { findMembership } from '../identity/account.service';
import { AuditFilters, listAuditEvents, recordAudit } from './audit.service';

type Member = { sub: string; role: string; orgId?: string | null };

/**
 * Records what a member did in an organization, for its Owner's activity log. Personal
 * workspaces have no one else to report to and are not logged.
 */
export async function recordActivity(
  member: Member | undefined,
  action: AuditAction,
  target: { type: string; id?: string | null; label?: string | null },
  changes?: Record<string, unknown>,
) {
  if (!member?.orgId || !['owner', 'staff'].includes(member.role)) return;
  await recordAudit({ action, actor: { id: member.sub, role: member.role }, orgId: member.orgId, target, changes });
}

/** The title of a contract, to name it in the log; null when it no longer exists. */
export async function contractTitle(contractId: unknown) {
  if (!contractId) return null;
  return (await ContractModel.findById(contractId).select('title').lean())?.title ?? null;
}

/** What happened in the organization, newest first. Only its Owner can read it. */
export async function listOrganizationActivity(
  userId: string,
  orgId: string,
  page: number,
  limit: number,
  filters: Omit<AuditFilters, 'orgId' | 'groups'> = {},
) {
  const membership = await findMembership(userId, orgId);
  if (membership?.role !== 'owner') throw AppError.forbidden('Chỉ chủ tổ chức được xem nhật ký hoạt động.');
  if (filters.group && !(ORGANIZATION_ACTIVITY_GROUPS as readonly string[]).includes(filters.group))
    throw AppError.badRequest('Nhóm hoạt động không hợp lệ.');
  const result = await listAuditEvents(page, limit, { ...filters, orgId, groups: ORGANIZATION_ACTIVITY_GROUPS });
  // LawScan staff, such as a Manager issuing an invoice, appear as LawScan, not by name.
  const items = result.items.map((item) =>
    PLATFORM_ROLES.includes(item.actor.role)
      ? { ...item, actor: { id: null, role: item.actor.role, name: 'LawScan', email: null } }
      : item,
  );
  return { items, total: result.total };
}

const PLATFORM_ROLES = ['administrator', 'manager', 'expert'];
