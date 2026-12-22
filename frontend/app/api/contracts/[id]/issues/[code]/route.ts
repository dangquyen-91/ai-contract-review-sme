import { NextRequest, NextResponse } from "next/server";
import { proxyContractRequest } from "@/lib/api/contract-proxy";

const codePattern = /^[A-Za-z0-9_-]{1,40}$/;
const sources = new Set(["playbook", "document", "company"]);

function invalid(message: string) {
  return NextResponse.json({ success: false, error: { message } }, { status: 400 });
}

export async function PUT(request: NextRequest, context: RouteContext<"/api/contracts/[id]/issues/[code]">) {
  const { id, code } = await context.params;
  if (!codePattern.test(code)) return invalid("Mã tiêu chí không hợp lệ.");
  return proxyContractRequest(request, id, `/issues/${code}`, { method: "PUT" });
}

export async function DELETE(request: NextRequest, context: RouteContext<"/api/contracts/[id]/issues/[code]">) {
  const { id, code } = await context.params;
  if (!codePattern.test(code)) return invalid("Mã tiêu chí không hợp lệ.");
  const source = request.nextUrl.searchParams.get("source");
  if (!source || !sources.has(source)) return invalid("Nguồn tiêu chí không hợp lệ.");
  return proxyContractRequest(request, id, `/issues/${code}?source=${source}`, { method: "DELETE" });
}
