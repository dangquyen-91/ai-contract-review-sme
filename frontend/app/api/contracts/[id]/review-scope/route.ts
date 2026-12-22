import { NextRequest } from "next/server";
import { proxyContractRequest } from "@/lib/api/contract-proxy";

export async function GET(request: NextRequest, context: RouteContext<"/api/contracts/[id]/review-scope">) {
  const { id } = await context.params;
  return proxyContractRequest(request, id, "/review-scope");
}
