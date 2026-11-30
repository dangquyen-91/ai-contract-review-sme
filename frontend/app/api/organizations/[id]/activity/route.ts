import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { backendApiUrl } from "@/lib/api/backend";

const forwarded = ["page", "limit", "group", "search", "from", "to"];

/** Who did what in the organization; the backend lets only its Owner read it. */
export async function GET(request: NextRequest, context: RouteContext<"/api/organizations/[id]/activity">) {
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id))
    return NextResponse.json({ success: false, error: { message: "Đường dẫn không hợp lệ." } }, { status: 404 });
  const session = await getApiSession();
  if (session.error) return session.error;
  if (session.user.role !== "owner")
    return NextResponse.json({ success: false, error: { message: "Chỉ chủ tổ chức được xem nhật ký hoạt động." } }, { status: 403 });
  const query = new URLSearchParams();
  for (const name of forwarded) {
    const value = request.nextUrl.searchParams.get(name);
    if (value !== null) query.set(name, value);
  }
  try {
    const upstream = await fetch(backendApiUrl(`/organizations/${id}/activity?${query}`), {
      headers: { Authorization: `Bearer ${session.accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Không thể tải nhật ký hoạt động. Vui lòng thử lại." } }, { status: 503 });
  }
}
