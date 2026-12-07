import { NextRequest, NextResponse } from "next/server";
import { proxyOrganizationMutation } from "@/lib/api/organization-proxy";
import { isSameOriginRequest } from "@/lib/api/request-origin";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string; userId: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ success: false, error: { message: "Yêu cầu không hợp lệ." } }, { status: 403 });
  }
  const { id, userId } = await context.params;
  if (![id, userId].every(value => /^[a-f\d]{24}$/i.test(value))) {
    return NextResponse.json({ success: false, error: { message: "Đường dẫn không hợp lệ." } }, { status: 404 });
  }
  const response = await proxyOrganizationMutation(request, id, `/members/${userId}/reset-password`);
  // The body carries a temporary password shown once.
  response.headers.set("Cache-Control", "no-store");
  return response;
}
