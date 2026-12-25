import { NextResponse } from "next/server";
import { proxyLegalSourcePath } from "@/lib/api/legal-source-proxy";

const paths: Record<string, (index: string) => string> = {
  part: (index) => `/parts/${index}/file`,
  "part-reference": (index) => `/parts/${index}/reference-file`,
  previous: (index) => `/previous-parts/${index}/file`,
  "previous-reference": (index) => `/previous-parts/${index}/reference-file`,
};

export async function GET(request: Request, context: RouteContext<"/api/manager/legal-sources/[id]/files/[kind]/[partIndex]">) {
  const { id, kind, partIndex } = await context.params;
  const path = paths[kind];
  if (!path || !/^\d{1,3}$/.test(partIndex))
    return NextResponse.json({ success: false, error: { message: "Tệp yêu cầu không hợp lệ." } }, { status: 400 });
  return proxyLegalSourcePath(request, id, path(partIndex), "GET", "none");
}
