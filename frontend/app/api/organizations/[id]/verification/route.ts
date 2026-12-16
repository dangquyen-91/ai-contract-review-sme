import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { backendApiUrl } from "@/lib/api/backend";
import { proxyOrganizationMutation } from "@/lib/api/organization-proxy";

/** The Owner sends the business license of the organization. */
export async function POST(request: NextRequest, context: RouteContext<"/api/organizations/[id]/verification">) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return NextResponse.json({ success: false, error: { message: "Mã tổ chức không hợp lệ." } }, { status: 400 });
  try {
    const upstream = await fetch(backendApiUrl(`/organizations/${id}/verification`), {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: await request.formData(),
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Không thể gửi giấy phép kinh doanh. Vui lòng thử lại." } }, { status: 503 });
  }
}

/** A Manager approves or rejects the license. */
export async function PATCH(request: NextRequest, context: RouteContext<"/api/organizations/[id]/verification">) {
  return proxyOrganizationMutation(request, (await context.params).id, "/verification");
}
