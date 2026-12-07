export type DashboardRole = "administrator" | "owner" | "manager" | "staff" | "expert" | "user";

export const roleAccess: Record<string, { upload: boolean; review: boolean; administer: boolean }> = {
  administrator: { upload: false, review: false, administer: true },
  owner: { upload: true, review: true, administer: true },
  manager: { upload: false, review: false, administer: false },
  staff: { upload: true, review: true, administer: false },
  expert: { upload: false, review: true, administer: false },
  user: { upload: true, review: true, administer: false },
};

export const roleLabels: Record<string, string> = {
  administrator: "Quản trị hệ thống", owner: "Chủ tổ chức", manager: "Quản trị viên",
  staff: "Nhân viên", expert: "Chuyên gia", user: "Người dùng",
};
