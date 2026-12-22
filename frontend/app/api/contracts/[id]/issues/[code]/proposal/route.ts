import { NextRequest, NextResponse } from "next/server";
import { proxyContractRequest } from "@/lib/api/contract-proxy";

export async function PUT(request: NextRequest, context: RouteContext<"/api/contracts/[id]/issues/[code]/proposal">) {
  const { id, code } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(code)) {
    return NextResponse.json({ success: false, error: { message: "Mã tiêu chí không hợp lệ." } }, { status: 400 });
  }
  return proxyContractRequest(request, id, `/issues/${code}/proposal`, { method: "PUT" });
}
