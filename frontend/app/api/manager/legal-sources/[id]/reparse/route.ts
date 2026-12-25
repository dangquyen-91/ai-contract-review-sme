import { proxyLegalSourcePath } from "@/lib/api/legal-source-proxy";

export async function POST(request: Request, context: RouteContext<"/api/manager/legal-sources/[id]/reparse">) {
  return proxyLegalSourcePath(request, (await context.params).id, "/reparse", "POST", "json");
}
