import { NextRequest, NextResponse } from "next/server";
import { proxyContractRequest } from "@/lib/api/contract-proxy";

const actions = new Set(["submit", "approve", "reject"]);

export async function POST(request: NextRequest, context: RouteContext<"/api/contracts/[id]/approval/[action]">) {
  const { id, action } = await context.params;
  if (!actions.has(action)) {
    return NextResponse.json({ success: false, error: { message: "Thao tác duyệt không hợp lệ." } }, { status: 400 });
  }
  return proxyContractRequest(request, id, `/approval/${action}`, { method: "POST" });
}
