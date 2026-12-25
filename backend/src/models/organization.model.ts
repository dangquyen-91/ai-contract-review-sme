import { Schema, model, InferSchemaType } from 'mongoose';

export const VERIFICATION_STATUSES = ['unverified', 'pending', 'verified', 'rejected'] as const;

// Proof that the organization is a real company: the Owner sends the business license, a Manager decides.
const verificationSchema = new Schema(
  {
    status: { type: String, enum: VERIFICATION_STATUSES, required: true },
    document: {
      type: new Schema(
        {
          key: { type: String, required: true },
          resourceType: { type: String, required: true },
          deliveryType: { type: String, required: true },
          format: String,
          fileName: { type: String, required: true },
          mimeType: { type: String, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    submittedAt: Date,
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reason: String,
    // Digits of the approved tax code, set only while verified: one verified organization per tax code.
    taxCode: String,
  },
  { _id: false },
);

export const POLICY_TEST_KINDS = ['stated', 'at_most', 'at_least', 'is_true', 'is_false', 'clause_present'] as const;

const policyTestSchema = new Schema(
  {
    kind: { type: String, enum: POLICY_TEST_KINDS, required: true },
    field: { type: String },
    limit: { type: Number },
    clauseType: { type: String },
  },
  { _id: false },
);

export const policyRuleSchema = new Schema(
  {
    code: { type: String, required: true },
    contractType: { type: String, required: true },
    party: { type: String },
    title: { type: String, required: true },
    reason: { type: String },
    baseCheck: { type: String },
    test: { type: policyTestSchema, required: true },
  },
  { _id: false },
);

export const reviewPolicySchema = new Schema(
  {
    rules: { type: [policyRuleSchema], default: [] },
    revision: { type: Number, required: true },
    nextCode: { type: Number, required: true },
    updatedAt: { type: Date, required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { _id: false },
);

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    // The name ignoring case and spacing, set when it is created or changed: one organization per name.
    // Organizations saved before this rule have none and are matched by `name`.
    nameKey: { type: String, unique: true, sparse: true },
    taxCode: { type: String, trim: true },
    // Digits of the tax code, set when it is created or changed: one organization per tax code.
    // Organizations saved before this rule have none and are matched by `taxCode`.
    taxCodeKey: { type: String, unique: true, sparse: true },
    address: { type: String, trim: true },
    addressDetails: {
      type: new Schema({
        provinceCode: String, provinceName: String,
        wardCode: String, wardName: String, addressLine: String,
      }, { _id: false }),
      default: undefined,
    },
    industry: { type: String },
    // Login domain of internal accounts: `<username>@<accountDomain>.lawscan.local`.
    accountDomain: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
    // Missing means not verified yet.
    verification: { type: verificationSchema, default: undefined },
    // Set once, by the first approval: the 7-day trial runs from that day.
    trialStartedAt: Date,
    reviewPolicy: { type: reviewPolicySchema, default: undefined, select: false },
  },
  { timestamps: true },
);

organizationSchema.index({ 'verification.taxCode': 1 }, { unique: true, sparse: true });
organizationSchema.index({ 'verification.status': 1, createdAt: -1 });

export type Organization = InferSchemaType<typeof organizationSchema>;
export const OrganizationModel = model('Organization', organizationSchema);
