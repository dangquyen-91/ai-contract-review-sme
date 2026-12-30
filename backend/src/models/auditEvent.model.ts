import { Schema, model, InferSchemaType } from 'mongoose';

/** Sensitive administrative actions, grouped by the area they change. */
export const AUDIT_ACTIONS = [
  // Administrator: accounts
  'user.create',
  'user.update',
  'user.delete',
  // Manager: contract templates and legal sources
  'template.create',
  'template.publish',
  'template.retire',
  'template.delete',
  'legal_source.create',
  'legal_source.update',
  'legal_source.delete',
  'legal_source.reparse',
  'legal_source.replace',
  'legal_source.part_append',
  'legal_source.status_change',
  'legal_source.ingestion_resume',
  'criteria_set.unit_create',
  'criteria_set.unit_update',
  'criteria_set.unit_delete',
  'criteria_set.unit_retire',
  'criteria_set.unit_restore',
  'criteria_set.publish',
  'criteria_set.activate',
  'criteria_set.test_run',
  // Manager: plan and top-up pack prices and limits
  'plan.create',
  'plan.update',
  'plan.activate',
  'plan.deactivate',
  'plan.update_top_up',
  // Owner: organization, members and plan
  'invitation.create',
  'invitation.revoke',
  'invitation.accept',
  'invitation.decline',
  'member.remove',
  'member.create_internal',
  'member.reset_password',
  'organization.delete',
  'organization.verification_submit',
  'organization.review_policy_update',
  // Manager: business license checks
  'organization.verification_approve',
  'organization.verification_reject',
  'organization.tax_code_release',
  // Owner: plan
  'subscription.schedule_downgrade',
  'subscription.cancel_downgrade',
  // Payments settled by payOS
  'payment.fulfilled',
  'payment.activation_failed',
  'payment.invoice_requested',
  'payment.invoice_issued',
  // Members of an organization, shown to its Owner as the activity log
  'contract.upload',
  'contract.version_upload',
  'contract.delete',
  'review.start',
  'review.cancel',
  'draft.create',
  'draft.complete',
  'draft.export',
  'draft.publish',
  'draft.delete',
  'verification.request',
  // Account security
  'account.password_change',
  // Administrator: AI operations
  'ai_job.cancel',
  'ai_job.budget_update',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const AUDIT_GROUPS = ['user', 'template', 'legal_source', 'criteria_set', 'invitation', 'member', 'organization', 'subscription', 'plan', 'payment', 'account', 'ai_job', 'contract', 'review', 'draft', 'verification'] as const;
/** Groups an organization Owner sees in the activity log of the organization. */
export const ORGANIZATION_ACTIVITY_GROUPS = ['organization', 'contract', 'review', 'draft', 'verification', 'member', 'invitation', 'subscription', 'payment'] as const;

const schema = new Schema(
  {
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    // Who did it; `system` for events without a signed-in person, such as a payOS webhook.
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, required: true },
    target: {
      type: { type: String, required: true },
      id: { type: String, default: null },
      code: { type: String },
      label: { type: String, default: null },
    },
    orgId: { type: Schema.Types.ObjectId, default: null },
    // Only the changed fields that matter for review; never secrets or document text.
    changes: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
schema.index({ createdAt: -1, _id: -1 });
schema.index({ action: 1, createdAt: -1 });
schema.index({ actorId: 1, createdAt: -1 });
schema.index({ 'target.type': 1, 'target.id': 1, createdAt: -1 });

export type AuditEvent = InferSchemaType<typeof schema>;
export const AuditEventModel = model('AuditEvent', schema);
