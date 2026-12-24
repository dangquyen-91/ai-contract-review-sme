import { proxyLegalSourcePath } from "@/lib/api/legal-source-proxy";

export async function GET(request: Request, context: RouteContext<"/api/manager/legal-sources/[id]/usage">) {
  return proxyLegalSourcePath(request, (await context.params).id, "/usage", "GET", "none");
}
