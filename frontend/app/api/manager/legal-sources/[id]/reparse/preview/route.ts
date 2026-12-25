import { proxyLegalSourcePath } from "@/lib/api/legal-source-proxy";

export async function POST(request: Request, context: RouteContext<"/api/manager/legal-sources/[id]/reparse/preview">) {
  return proxyLegalSourcePath(request, (await context.params).id, "/reparse/preview", "POST", "json");
}
