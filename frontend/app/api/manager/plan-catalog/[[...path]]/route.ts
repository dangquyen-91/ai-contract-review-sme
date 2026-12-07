import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { isSameOriginRequest } from "@/lib/api/request-origin";
import { backendApiUrl } from "@/lib/api/backend";

type Context = { params: Promise<{ path?: string[] }> };

// GET / lists the catalog; POST /plans adds a plan; PATCH /plans/:code and /top-up-packs/:code
// edit one item; PATCH /plans/:code/status takes a plan off sale or puts it back; PATCH /trial
// edits the length and limits of the business trial.
const CODE = /^[a-z][a-z0-9_]{0,39}$/;
function allowed(method: string, path: string[]) {
  if (path.length === 0) return method === "GET";
  if (method === "POST") return path.length === 1 && path[0] === "plans";
  if (method === "PATCH" && path.length === 1) return path[0] === "trial";
  if (method !== "PATCH" || !CODE.test(path[1] ?? "")) return false;
  if (path.length === 2) return ["plans", "top-up-packs"].includes(path[0]);
  return path.length === 3 && path[0] === "plans" && path[2] === "status";
}

async function handle(request: NextRequest, context: Context) {
  const path = (await context.params).path ?? [];
  if (request.method !== "GET" && !isSameOriginRequest(request))
    return NextResponse.json({ success: false }, { status: 403 });
  const session = await getApiSession();
  if (session.error) return session.error;
  if (session.user.role !== "manager")
    return NextResponse.json({ success: false, error: { message: "Chỉ Manager được quản lý gói dịch vụ." } }, { status: 403 });
  if (!allowed(request.method, path)) return NextResponse.json({ success: false }, { status: 404 });
  try {
    const body = request.method === "GET" ? undefined : await request.text();
    if (body && body.length > 10_000) return NextResponse.json({ success: false }, { status: 413 });
    const upstream = await fetch(backendApiUrl(`/plan-catalog${path.length ? "/" + path.join("/") : ""}`), {
      method: request.method,
      headers: { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json(
      { success: false, error: { message: "Chưa xác nhận được kết quả. Hãy tải lại trước khi thử lại." } },
      { status: 503 },
    );
  }
}

export { handle as GET, handle as PATCH, handle as POST };
