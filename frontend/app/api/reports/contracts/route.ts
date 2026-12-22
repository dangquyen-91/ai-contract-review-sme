import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { backendApiUrl } from "@/lib/api/backend";

export async function GET(request: NextRequest) {
  const session = await getApiSession();
  if (session.error) return session.error;
  if (session.user.role !== "owner")
    return NextResponse.json(
      { success: false, error: { message: "Chỉ chủ tổ chức mới xem được báo cáo quản lý hợp đồng." } },
      { status: 403 },
    );
  const contractType = request.nextUrl.searchParams.get("contractType");
  if (contractType && !/^[a-z_]{1,40}$/.test(contractType))
    return NextResponse.json(
      { success: false, error: { message: "Loại hợp đồng không hợp lệ." } },
      { status: 400 },
    );
  try {
    const upstream = await fetch(
      backendApiUrl(`/reports/contracts${contractType ? `?contractType=${contractType}` : ""}`),
      {
        headers: { Authorization: `Bearer ${session.accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      },
    );
    return NextResponse.json(await upstream.json(), {
      status: upstream.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: { message: "Không thể kết nối máy chủ. Vui lòng thử lại." } },
      { status: 503 },
    );
  }
}
