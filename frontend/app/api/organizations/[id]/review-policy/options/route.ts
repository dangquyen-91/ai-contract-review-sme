import { getApiSession } from "@/lib/auth/api-session";
import { NextRequest, NextResponse } from "next/server";
import { backendApiUrl } from "@/lib/api/backend";

export async function GET(request: NextRequest, context: RouteContext<"/api/organizations/[id]/review-policy/options">) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const { id } = await context.params;
  const contractType = request.nextUrl.searchParams.get("contractType");
  if (!/^[a-f\d]{24}$/i.test(id) || (contractType && !/^[a-z][a-z0-9_]{0,63}$/.test(contractType))) {
    return NextResponse.json({ success: false, error: { message: "Tham số không hợp lệ." } }, { status: 400 });
  }
  const query = contractType ? `?contractType=${contractType}` : "";
  try {
    const upstream = await fetch(backendApiUrl(`/organizations/${id}/review-policy/options${query}`), {
      headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store",
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Không thể tải các lựa chọn của chính sách." } }, { status: 503 });
  }
}
