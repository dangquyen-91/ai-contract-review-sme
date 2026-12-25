import { getApiSession } from "@/lib/auth/api-session";
import { NextRequest, NextResponse } from "next/server";
import { backendApiUrl } from "@/lib/api/backend";

const positiveInteger = /^[1-9]\d{0,5}$/;

export async function GET(request: NextRequest, context: RouteContext<"/api/organizations/[id]/review-policy/history">) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const { id } = await context.params;
  const page = request.nextUrl.searchParams.get("page");
  const limit = request.nextUrl.searchParams.get("limit");
  if (!/^[a-f\d]{24}$/i.test(id) || (page && !positiveInteger.test(page)) || (limit && !positiveInteger.test(limit))) {
    return NextResponse.json({ success: false, error: { message: "Tham số không hợp lệ." } }, { status: 400 });
  }
  const query = new URLSearchParams({ ...(page ? { page } : {}), ...(limit ? { limit } : {}) }).toString();
  try {
    const upstream = await fetch(backendApiUrl(`/organizations/${id}/review-policy/history${query ? `?${query}` : ""}`), {
      headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store",
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Không thể tải lịch sử thay đổi chính sách." } }, { status: 503 });
  }
}
