import { proxyLegalSourcePath } from "@/lib/api/legal-source-proxy";

export async function PUT(request: Request, context: RouteContext<"/api/manager/legal-sources/[id]/content">) {
  return proxyLegalSourcePath(request, (await context.params).id, "/content", "PUT", "form");
}
