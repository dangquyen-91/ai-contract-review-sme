import { proxyLegalSourcePath } from "@/lib/api/legal-source-proxy";

export async function GET(request: Request, context: RouteContext<"/api/manager/legal-sources/[id]/articles">) {
  return proxyLegalSourcePath(request, (await context.params).id, "/articles", "GET", "none");
}
