import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { isSameOriginRequest } from "@/lib/api/request-origin";
import { backendApiUrl } from "@/lib/api/backend";

type Context = { params: Promise<{ path?: string[] }> };

// GET / lists the catalog; PATCH /plans/:code and /top-up-packs/:code edit one item.
function allowed(method: string, path: string[]) {
  if (path.length === 0) return method === "GET";
  return method === "PATCH" && path.length === 2 && ["plans", "top-up-packs"].includes(path[0]) && /^[a-z0-9_]{1,40}$/.test(path[1]);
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
    const upstream = await fetch(backendApiUrl(`/manager/plan-catalog${path.length ? "/" + path.join("/") : ""}`), {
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

export { handle as GET, handle as PATCH };
