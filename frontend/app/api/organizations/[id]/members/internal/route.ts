import { NextRequest, NextResponse } from "next/server";
import { proxyOrganizationMutation } from "@/lib/api/organization-proxy";
import { isSameOriginRequest } from "@/lib/api/request-origin";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ success: false, error: { message: "Yêu cầu không hợp lệ." } }, { status: 403 });
  }
  const { id } = await context.params;
  const response = await proxyOrganizationMutation(request, id, "/members/internal");
  // The body carries a temporary password shown once.
  response.headers.set("Cache-Control", "no-store");
  return response;
}
