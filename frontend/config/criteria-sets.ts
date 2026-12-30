import type {
  CheckOutcome,
  DifferenceCause,
  CriteriaSetUnitKind,
  TestRunStage,
  TestRunStatus,
  UnverifiedRef,
} from "@/types/criteria-sets";

export const criteriaSetsPath = "/management/criteria-sets";
export const criteriaSetUnitPath = (id: string) => `${criteriaSetsPath}/units/${id}`;
export const criteriaSetPublishPath = `${criteriaSetsPath}/publish`;
export const criteriaSetTestRunsPath = `${criteriaSetsPath}/test-runs`;
export const criteriaSetTestRunPath = (id: string) => `${criteriaSetTestRunsPath}/${id}`;
export const criteriaSetReleasesPath = `${criteriaSetsPath}/releases`;
export const criteriaSetReleasePath = (id: string) => `${criteriaSetReleasesPath}/${id}`;
export const criteriaSetLegalCheckPath = `${criteriaSetsPath}/legal-check`;

export const unitKindLabels: Record<CriteriaSetUnitKind, string> = {
  facts: "Điều kiện áp dụng",
  contract: "Theo loại hợp đồng",
  clause: "Theo loại điều khoản",
};

export const unitKindDescriptions: Record<CriteriaSetUnitKind, string> = {
  facts: "Các tình tiết AI xác định đúng hoặc sai cho từng hợp đồng, dùng làm điều kiện áp dụng tiêu chí.",
  contract: "Tiêu chí và nội dung bắt buộc của cả hợp đồng, theo từng loại hợp đồng.",
  clause: "Trường thông tin AI trích từ điều khoản và tiêu chí chấm trên các trường đó.",
};

export const outcomeLabels: Record<CheckOutcome, string> = {
  passed: "Đạt",
  failed: "Không đạt",
  not_applicable: "Không áp dụng",
  not_checked: "Không kiểm tra được",
  unverified: "Chưa xác minh được",
};

export const outcomeTones: Record<CheckOutcome, string> = {
  passed: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
  not_applicable: "bg-slate-100 text-slate-600",
  not_checked: "bg-amber-50 text-amber-700",
  unverified: "bg-amber-50 text-amber-700",
};

export const differenceCauseLabels: Record<DifferenceCause, string> = {
  draft_change: "Do thay đổi trong bản nháp",
  ai_variance: "Do AI đọc lại hợp đồng",
};

export const testRunStatusLabels: Record<TestRunStatus, string> = {
  queued: "Đang chờ",
  running: "Đang chạy",
  completed: "Hoàn tất",
  failed: "Thất bại",
};

export const testRunStatusVariant: Record<TestRunStatus, "neutral" | "info" | "success" | "danger"> = {
  queued: "neutral",
  running: "info",
  completed: "success",
  failed: "danger",
};

export const testRunStageLabels: Record<TestRunStage, string> = {
  extracting: "Đang đọc tệp",
  segmenting: "Đang tách điều khoản",
  collecting_evidence: "AI đang đọc hợp đồng",
  evaluating_candidate: "Đang chấm bản nháp",
  evaluating_active: "Đang chấm bản đang áp dụng",
};

export const refStatusLabels: Record<UnverifiedRef["status"], string> = {
  source_unavailable: "Văn bản chưa có trong kho hoặc hết hiệu lực",
  article_not_found: "Không tìm thấy điều này trong văn bản",
  anchor_not_found: "Không tìm thấy câu neo trong điều này",
};

export const verificationTriggerLabels: Record<string, string> = {
  seed: "Khởi tạo",
  startup: "Khởi động hệ thống",
  publish: "Khi áp dụng phiên bản",
  activate: "Khi quay lại phiên bản",
  manual: "Kiểm tra thủ công",
  legal_source_ingested: "Văn bản luật vừa được nạp",
  legal_source_updated: "Văn bản luật vừa được sửa",
  legal_source_deleted: "Văn bản luật vừa bị xoá",
};

export const criteriaSetInputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50";
