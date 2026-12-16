import type { SubscriptionPlan } from "@/types/subscription";

export const formatMoney = (amount: number) =>
  new Intl.NumberFormat("vi-VN").format(amount) + "đ";
export const formatPlanNumber = (amount: number) =>
  amount.toLocaleString("vi-VN");

export const EXPERT_SUPPORT_FEATURE = "Chuyên gia pháp lý xác minh kết quả rà soát";

/**
 * What each kind of account can do beyond its units. Mirrors the backend policies: the
 * contract types each account reviews and drafts, members and roles, and reports.
 */
export const AUDIENCE_SCOPE = {
  personal: {
    contracts: "Bảo hiểm nhân thọ, mua bán nhà ở, lao động (phía người lao động)",
    team: "1 người dùng",
    roles: "Không áp dụng",
    reports: "Tổng quan cá nhân",
    trial: "Gói Free mỗi tháng",
  },
  business: {
    contracts: "Mua bán, dịch vụ, lao động, thuê văn phòng",
    team: "Mời nhân viên vào tổ chức",
    roles: "Chủ tổ chức quản lý gói, thành viên, thanh toán; nhân viên soạn và rà soát hợp đồng",
    reports: "Báo cáo tổ chức theo kỳ; nhân viên xem công việc của mình",
    trial: "Dùng thử 7 ngày từ khi tổ chức được xác thực",
  },
} as const;

/** Kind of each plan feature, so a card can show a matching icon. */
export type PlanFeatureKind = "review" | "chat" | "drafting" | "members" | "scope" | "contracts" | "team" | "expert";

function features(plan: SubscriptionPlan, personal: boolean) {
  const scope = AUDIENCE_SCOPE[personal ? "personal" : "business"];
  const items: [PlanFeatureKind, string][] = [
    ["review", `${formatPlanNumber(plan.analysisLimit)} lượt rà soát · 1 lượt/5 trang`],
    ["chat", `${formatPlanNumber(plan.chatLimit)} lượt chat về hợp đồng`],
    ["drafting", `${formatPlanNumber(plan.draftingLimit ?? 0)} lượt soạn AI / kiểm tra điều khoản`],
    ["contracts", `Hợp đồng ${scope.contracts.charAt(0).toLowerCase()}${scope.contracts.slice(1)}`],
    personal
      ? ["members", `${formatPlanNumber(plan.memberLimit)} tài khoản cá nhân`]
      : ["members", `Tối đa ${formatPlanNumber(plan.memberLimit)} thành viên, bao gồm chủ tổ chức`],
    ...(personal ? [] : [["team", "Mời nhân viên, phân quyền chủ tổ chức – nhân viên, báo cáo tổ chức"] as [PlanFeatureKind, string]]),
    ["scope", personal ? "Hạn mức riêng cho không gian cá nhân" : "Hạn mức dùng chung trong tổ chức"],
    ...(plan.expertSupport ? [["expert", EXPERT_SUPPORT_FEATURE] as [PlanFeatureKind, string]] : []),
  ];
  return { features: items.map(([, text]) => text), featureKinds: items.map(([kind]) => kind) };
}

export function describePlan(plan: SubscriptionPlan) {
  const personal = plan.audience === "personal";
  return {
    ...plan,
    id: plan.code,
    description: personal
      ? plan.price === 0
        ? "Bắt đầu rà soát hợp đồng cá nhân với hạn mức miễn phí mỗi tháng."
        : "Dành cho cá nhân cần phân tích và trao đổi về hợp đồng thường xuyên."
      : plan.code === "business_starter"
        ? "Cho doanh nghiệp nhỏ cần một quy trình rà soát hợp đồng rõ ràng."
        : "Cho đội ngũ xử lý nhiều hợp đồng và cần hạn mức lớn hơn.",
    icon: personal
      ? plan.price === 0
        ? ("document" as const)
        : ("sparkle" as const)
      : ("team" as const),
    recommended: plan.code === "business_starter",
    featureHeading: "Quyền lợi trong mỗi kỳ tháng",
    ...features(plan, personal),
  };
}

export type DisplaySubscriptionPlan = ReturnType<typeof describePlan>;
