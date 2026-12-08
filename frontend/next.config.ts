import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // Excel export runs on demand in the browser. Avoid bundling ExcelJS's
  // Node-only streaming/filesystem dependencies into the server's async graph.
  serverExternalPackages: ["exceljs"],
  experimental: {
    // On Windows this workspace spends tens of seconds compacting the disk
    // cache. Keep Turbopack's in-memory cache and avoid that extra filesystem IO.
    turbopackFileSystemCacheForDev: process.platform !== "win32",
    // proxy.ts buffers API request bodies; legal documents may be uploaded up to 20 MB.
    proxyClientMaxBodySize: "25mb",
  },
  async redirects() {
    return [
      { source: "/dashboard/contracts/new", destination: "/review", permanent: true },
      { source: "/dashboard/review", destination: "/review", permanent: true },
      { source: "/dashboard/contracts/:path*", destination: "/contract/:path*", permanent: true },
      { source: "/management/users", destination: "/admin/users", permanent: true },
      { source: "/dashboard/admin/users", destination: "/admin/users", permanent: true },
      { source: "/dashboard/admin/management", destination: "/admin/users", permanent: true },
      { source: "/dashboard/admin/userManagement", destination: "/admin/users", permanent: true },
      { source: "/dashboard/admin/:path*", destination: "/admin/:path*", permanent: true },
      { source: "/dashboard/manager/legal-sources/:path*", destination: "/management/legal-sources/:path*", permanent: true },
      { source: "/dashboard/manager/organizations", destination: "/management/organizations", permanent: true },
      { source: "/dashboard/:role(owner|staff|expert|manager|user)/contract", destination: "/contract", permanent: true },
      { source: "/dashboard/:role(owner|staff|expert|manager|user)/review", destination: "/review", permanent: true },
      { source: "/dashboard/members", destination: "/members", permanent: true },
      { source: "/dashboard/settings", destination: "/settings", permanent: true },
      { source: "/dashboard/subscription", destination: "/subscription", permanent: true },
      { source: "/dashboard/owner/members", destination: "/members", permanent: true },
      { source: "/dashboard/owner/administration", destination: "/settings", permanent: true },
      { source: "/dashboard/user/subscription", destination: "/subscription", permanent: true },
      { source: "/dashboard/manager", destination: "/management", permanent: true },
      { source: "/dashboard/:role(owner|staff|expert|user)", destination: "/dashboard", permanent: true },
      { source: "/admin/management", destination: "/admin/users", permanent: true },
      { source: "/admin/userManagement", destination: "/admin/users", permanent: true },
      // Legacy Vietnamese routes (links already sent in emails, payOS return URLs, bookmarks).
      { source: "/dang-nhap", destination: "/login", permanent: true },
      { source: "/dang-ky", destination: "/register", permanent: true },
      { source: "/quen-mat-khau", destination: "/forgot-password", permanent: true },
      { source: "/xac-minh-email", destination: "/verify-email", permanent: true },
      { source: "/loi-moi", destination: "/invitation", permanent: true },
      { source: "/ho-so", destination: "/profile", permanent: true },
      { source: "/:path(bao-cao-mau|sample-report)", destination: "/#bao-cao", permanent: false },
      { source: "/chon-to-chuc", destination: "/select-organization", permanent: true },
      { source: "/goi-dich-vu/xac-nhan", destination: "/pricing/confirm", permanent: true },
      { source: "/goi-dich-vu", destination: "/pricing", permanent: true },
      { source: "/thanh-toan/ket-qua", destination: "/payment/result", permanent: true },
      { source: "/thanh-toan/huy", destination: "/payment/cancel", permanent: true },
      { source: "/thanh-toan/bien-nhan", destination: "/payment/receipt", permanent: true },
    ];
  },
};
export default nextConfig;
