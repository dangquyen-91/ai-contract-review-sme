import { NextRequest, NextResponse } from "next/server";
import { proxyContractRequest } from "@/lib/api/contract-proxy";

const objectIdPattern = /^[a-f\d]{24}$/i;

export async function GET(request: NextRequest, context: RouteContext<"/api/contracts/[id]/versions/compare">) {
  const { id } = await context.params;
  const params = new URLSearchParams();
  for (const key of ["from", "to"] as const) {
    const value = request.nextUrl.searchParams.get(key);
    if (!value) continue;
    if (!objectIdPattern.test(value)) {
      return NextResponse.json({ success: false, error: { message: "Mã phiên bản không hợp lệ." } }, { status: 400 });
    }
    params.set(key, value);
  }
  const query = params.toString();
  return proxyContractRequest(request, id, query ? `/versions/compare?${query}` : "/versions/compare");
}
