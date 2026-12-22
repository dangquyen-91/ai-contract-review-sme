import { getApiSession } from "@/lib/auth/api-session";
import { NextRequest, NextResponse } from "next/server";
import { backendApiUrl } from "@/lib/api/backend";
import { proxyOrganizationMutation } from "@/lib/api/organization-proxy";

export async function GET(_request: NextRequest, context: RouteContext<"/api/organizations/[id]/review-policy">) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return NextResponse.json({ success: false, error: { message: "Mã tổ chức không hợp lệ." } }, { status: 400 });
  try {
    const upstream = await fetch(backendApiUrl(`/organizations/${id}/review-policy`), {
      headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store",
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Không thể tải chính sách công ty." } }, { status: 503 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext<"/api/organizations/[id]/review-policy">) {
  const { id } = await context.params;
  return proxyOrganizationMutation(request, id, "/review-policy");
}
