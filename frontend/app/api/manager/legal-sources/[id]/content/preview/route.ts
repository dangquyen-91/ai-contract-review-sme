import { proxyLegalSourcePath } from "@/lib/api/legal-source-proxy";

export async function POST(request: Request, context: RouteContext<"/api/manager/legal-sources/[id]/content/preview">) {
  return proxyLegalSourcePath(request, (await context.params).id, "/content/preview", "POST", "form");
}
