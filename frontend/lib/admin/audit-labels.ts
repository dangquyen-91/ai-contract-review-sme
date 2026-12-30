import { roleLabels } from "@/config/dashboard-roles";
import type { AuditEvent, AuditGroup } from "@/types/admin-operations";

export const auditGroupLabels: Record<AuditGroup, string> = {
  user: "Tài khoản người dùng",
  template: "Mẫu hợp đồng",
  legal_source: "Văn bản pháp luật",
  invitation: "Lời mời",
  member: "Thành viên",
  organization: "Tổ chức",
  subscription: "Gói dịch vụ",
  plan: "Bảng giá gói",
  payment: "Thanh toán",
  account: "Bảo mật tài khoản",
  ai_job: "Tác vụ AI",
  contract: "Hợp đồng",
  review: "Rà soát AI",
  draft: "Soạn hợp đồng",
  verification: "Xác minh chuyên gia",
};

const actionLabels: Record<string, string> = {
  "user.create": "Tạo tài khoản",
  "user.update": "Cập nhật tài khoản",
  "user.delete": "Xóa tài khoản",
  "template.create": "Tạo mẫu hợp đồng",
  "template.publish": "Xuất bản mẫu hợp đồng",
  "template.retire": "Ngừng dùng mẫu hợp đồng",
  "template.delete": "Xóa mẫu hợp đồng",
  "legal_source.create": "Thêm văn bản pháp luật",
  "legal_source.update": "Sửa thông tin văn bản pháp luật",
  "legal_source.delete": "Xóa văn bản pháp luật",
  "legal_source.reparse": "Phân tích lại văn bản pháp luật",
  "legal_source.replace": "Thay tệp văn bản pháp luật",
  "legal_source.part_append": "Thêm phần văn bản pháp luật",
  "legal_source.status_change": "Đổi hiệu lực văn bản pháp luật",
  "legal_source.ingestion_resume": "Tiếp tục xử lý văn bản pháp luật",
  "invitation.create": "Gửi lời mời",
  "invitation.revoke": "Thu hồi lời mời",
  "invitation.accept": "Chấp nhận lời mời",
  "invitation.decline": "Từ chối lời mời",
  "member.remove": "Xóa thành viên",
  "member.create_internal": "Tạo tài khoản nội bộ",
  "member.reset_password": "Đặt lại mật khẩu thành viên",
  "organization.delete": "Xóa tổ chức",
  "organization.tax_code_release": "Thu hồi mã số thuế của tổ chức",
  "organization.verification_submit": "Gửi giấy phép kinh doanh",
  "organization.verification_approve": "Duyệt xác thực tổ chức",
  "organization.verification_reject": "Từ chối hoặc thu hồi xác thực tổ chức",
  "organization.review_policy_update": "Cập nhật chính sách rà soát",
  "subscription.schedule_downgrade": "Đặt lịch hạ gói",
  "subscription.cancel_downgrade": "Hủy lịch hạ gói",
  "payment.fulfilled": "Kích hoạt thanh toán",
  "payment.activation_failed": "Kích hoạt thanh toán thất bại",
  "account.password_change": "Đổi mật khẩu",
  "ai_job.cancel": "Hủy tác vụ AI",
  "ai_job.budget_update": "Đổi ngân sách AI",
  "plan.create": "Thêm gói dịch vụ",
  "plan.update": "Sửa gói dịch vụ",
  "plan.activate": "Mở bán lại gói dịch vụ",
  "plan.deactivate": "Ngừng bán gói dịch vụ",
  "payment.invoice_requested": "Yêu cầu xuất hóa đơn",
  "payment.invoice_issued": "Đã xuất hóa đơn",
  "contract.upload": "Tải lên hợp đồng",
  "contract.version_upload": "Tải lên phiên bản mới",
  "contract.delete": "Xóa hợp đồng",
  // Removed features (issue decisions, internal approval, negotiation letter): no longer
  // written, but older events in the log still carry these actions.
  "contract.issue_decide": "Quyết định xử lý vấn đề",
  "contract.issue_clear": "Bỏ quyết định xử lý vấn đề",
  "contract.approval_submit": "Gửi duyệt nội bộ hợp đồng",
  "contract.approval_approve": "Duyệt nội bộ hợp đồng",
  "contract.approval_reject": "Từ chối duyệt nội bộ hợp đồng",
  "contract.proposal_edit": "Sửa đề xuất sửa đổi gửi đối tác",
  "contract.negotiation_export": "Xuất thư đề nghị sửa đổi",
  "review.start": "Bắt đầu rà soát AI",
  "review.cancel": "Hủy rà soát AI",
  "draft.create": "Tạo bản nháp",
  "draft.complete": "Hoàn tất bản nháp",
  "draft.export": "Tải xuống hợp đồng soạn",
  "draft.publish": "Chuyển bản nháp sang rà soát",
  "draft.delete": "Xóa bản nháp",
  "verification.request": "Gửi chuyên gia xác minh",
  "plan.update_top_up": "Sửa gói mua thêm lượt",
  "criteria_set.unit_create": "Thêm tiêu chí rà soát",
  "criteria_set.unit_update": "Sửa tiêu chí rà soát",
  "criteria_set.unit_delete": "Xóa tiêu chí rà soát",
  "criteria_set.unit_retire": "Ngừng dùng tiêu chí rà soát",
  "criteria_set.unit_restore": "Dùng lại tiêu chí rà soát",
  "criteria_set.publish": "Phát hành bộ tiêu chí rà soát",
  "criteria_set.activate": "Áp dụng phiên bản bộ tiêu chí",
  "criteria_set.test_run": "Chạy thử bộ tiêu chí rà soát",
};

export const auditActionLabel = (action: string) => actionLabels[action] ?? action;
export const auditGroupOf = (action: string) => action.split(".")[0] as AuditGroup;

const targetTypeLabels: Record<string, string> = {
  user: "Tài khoản",
  template: "Mẫu hợp đồng",
  legal_source: "Văn bản pháp luật",
  invitation: "Lời mời",
  organization: "Tổ chức",
  subscription: "Gói dịch vụ",
  payment: "Đơn thanh toán",
  review: "Tác vụ rà soát",
  plan: "Gói dịch vụ",
  top_up_pack: "Gói mua thêm lượt",
  contract: "Hợp đồng",
  draft: "Bản nháp",
  criteria_set_unit: "Tiêu chí rà soát",
  criteria_set_release: "Phiên bản bộ tiêu chí",
  criteria_set_test_run: "Lượt chạy thử",
  ai_budget: "Ngân sách AI",
};
export const auditTargetTypeLabel = (type: string) => targetTypeLabels[type] ?? type;

/** Actions that remove or break something stand out in the log. */
export function auditTone(action: string) {
  if (/[._](delete|remove|revoke|activation_failed|cancel|tax_code_release)$/.test(action)) return "danger" as const;
  if (action === "account.password_change" || action.endsWith("_downgrade") || /\.(decline|verification_reject)$/.test(action)) return "warning" as const;
  return "neutral" as const;
}

export const actorLabel = (actor: AuditEvent["actor"]) =>
  actor.role === "system" ? "Hệ thống" : `${actor.name} · ${roleLabels[actor.role] ?? actor.role}`;

const fieldLabels: Record<string, string> = {
  name: "Họ tên",
  email: "Email",
  role: "Vai trò",
  isActive: "Trạng thái",
  version: "Phiên bản",
  code: "Mã mẫu",
  file: "Tệp mới",
  fields: "Trường đã sửa",
  planCode: "Gói",
  effectiveAt: "Hiệu lực từ",
  amount: "Số tiền",
  monthlyBudgetVnd: "Ngân sách mỗi tháng",
  purpose: "Loại giao dịch",
  action: "Hành động",
  reason: "Lý do",
  status: "Trạng thái tác vụ",
  refunded: "Hoàn lượt",
  format: "Định dạng",
  imported: "Nhập từ tệp",
  taxCode: "Mã số thuế",
  invoiceNumber: "Số hóa đơn",
  kind: "Loại",
  key: "Mã tiêu chí",
  revision: "Lần sửa",
  rules: "Tổng số quy định",
  added: "Quy định thêm",
  removed: "Quy định xóa",
  changed: "Quy định sửa",
  previousVersion: "Phiên bản trước",
  contractType: "Loại hợp đồng",
  baseVersion: "Phiên bản gốc",
  reused: "Dùng lại kết quả cũ",
};
// Fields a Manager can edit on a plan or top-up pack.
const planFieldLabels: Record<string, string> = {
  name: "Tên gói",
  price: "Giá",
  analysisLimit: "Lượt rà soát",
  draftingLimit: "Lượt soạn AI",
  chatLimit: "Lượt chat",
  memberLimit: "Số thành viên",
  expertSupport: "Chuyên gia xác minh",
  audience: "Loại tài khoản",
  isActive: "Trạng thái bán",
  units: "Số lượt",
  durationDays: "Số ngày dùng thử",
};
const planValueLabels: Record<string, (value: unknown) => string | undefined> = {
  isActive: (value) => (value ? "Đang bán" : "Ngừng bán"),
  audience: (value) => ({ personal: "Cá nhân", business: "Doanh nghiệp" })[String(value)],
};
// Fields a Manager can edit on a legal source, listed under "Trường đã sửa".
const legalSourceFieldLabels: Record<string, string> = {
  title: "Tên văn bản",
  documentNumber: "Số hiệu",
  sourceType: "Loại văn bản",
  status: "Tình trạng hiệu lực",
  citationLabel: "Nhãn trích dẫn",
  issuingBody: "Cơ quan ban hành",
  signer: "Người ký",
  legalField: "Lĩnh vực",
  issuingPlace: "Nơi ban hành",
  gazette: "Công báo",
  origin: "Nguồn",
  textKind: "Dạng văn bản",
  consolidatedThrough: "Hợp nhất đến",
  issuedDate: "Ngày ban hành",
  effectiveDate: "Ngày hiệu lực",
  expiryDate: "Ngày hết hiệu lực",
  expectedArticleCount: "Số điều dự kiến",
};
const reviewStatusLabels: Record<string, string> = {
  queued: "Đang chờ",
  running: "Đang xử lý",
  completed: "Hoàn tất",
  failed: "Thất bại",
  cancelled: "Đã hủy",
};
const purposeLabels: Record<string, string> = { subscription: "Gói dịch vụ", top_up: "Mua thêm lượt", contract_review: "Rà soát theo hợp đồng" };
const paymentActionLabels: Record<string, string> = { purchase: "Mua mới", renew: "Gia hạn", upgrade: "Nâng cấp", downgrade: "Hạ gói" };

/** The title of a review policy rule in an event; an edited rule is kept as `{ before, after }`. */
function policyRuleTitle(item: unknown): string | undefined {
  if (typeof item !== "object" || item === null) return undefined;
  if ("after" in item) return policyRuleTitle(item.after);
  return "title" in item ? String(item.title) : JSON.stringify(item);
}

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "isActive") return value ? "Đang hoạt động" : "Đã khóa";
  if (field === "role") return roleLabels[String(value)] ?? String(value);
  if (field === "status") return reviewStatusLabels[String(value)] ?? String(value);
  if (field === "format") return value === "print" ? "Bản in" : "Tệp Word";
  if (field === "refunded") return value ? "Đã hoàn lại cho tài khoản" : "Chưa hoàn";
  if ((field === "amount" || field === "price" || field === "monthlyBudgetVnd") && typeof value === "number") return `${value.toLocaleString("vi-VN")} ₫`;
  if (field === "purpose") return purposeLabels[String(value)] ?? String(value);
  if (field === "action") return paymentActionLabels[String(value)] ?? String(value);
  if (field === "effectiveAt") {
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  }
  if (Array.isArray(value)) return value.map((item) => policyRuleTitle(item) ?? legalSourceFieldLabels[String(item)] ?? String(item)).join(", ") || "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const isChange = (value: unknown): value is { from: unknown; to: unknown } =>
  typeof value === "object" && value !== null && "from" in value && "to" in value;

/**
 * The recorded details of an event as readable rows. An edit keeps `before` and
 * `after` apart; `value` is the one-line form, `from → to` for edits.
 */
export function describeAuditChanges(changes: AuditEvent["changes"], action = "") {
  const plan = action.startsWith("plan.");
  const labels = plan ? { ...fieldLabels, ...planFieldLabels } : fieldLabels;
  const format = (field: string, value: unknown) =>
    (plan && value !== null && value !== undefined ? planValueLabels[field]?.(value) : undefined) ?? formatValue(field, value);
  return Object.entries(changes ?? {}).map(([field, value]) => {
    const edit = isChange(value) ? { before: format(field, value.from), after: format(field, value.to) } : null;
    return {
      field,
      label: labels[field] ?? field,
      before: edit?.before ?? null,
      after: edit?.after ?? format(field, value),
      value: edit ? `${edit.before} → ${edit.after}` : format(field, value),
    };
  });
}
