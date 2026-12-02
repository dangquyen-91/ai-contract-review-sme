import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { isSameOriginRequest } from "@/lib/api/request-origin";
import { backendApiUrl } from "@/lib/api/backend";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const MAX_JSON_BYTES = 1_000_000;

function allowedMethods(path: string[]): string[] {
  const [section, id, action] = path;
  if (path.length === 1) {
    if (section === "meta" || section === "candidate" || section === "releases") return ["GET"];
    if (section === "units" || section === "test-runs") return ["GET", "POST"];
    if (section === "legal-check") return ["GET", "POST"];
    if (section === "publish") return ["POST"];
    return [];
  }
  if (!id || !OBJECT_ID.test(id)) return [];
  if (section === "units") {
    if (path.length === 2) return ["GET", "PATCH", "DELETE"];
    return path.length === 3 && (action === "retire" || action === "restore") ? ["POST"] : [];
  }
  if (section === "releases") {
    if (path.length === 2) return ["GET"];
    if (path.length === 3 && action === "activate") return ["POST"];
    if (path.length === 3 && action === "catalog") return ["GET"];
    return [];
  }
  if (section === "test-runs") return path.length === 2 ? ["GET"] : [];
  return [];
}

function timeoutFor(path: string[], method: string) {
  if (path[0] === "test-runs" && method === "POST") return 120_000;
  if (path[0] === "candidate" || path[0] === "publish" || path[0] === "legal-check" || path[2] === "activate" || path[2] === "catalog") return 60_000;
  return 20_000;
}

async function requestBody(
  request: NextRequest,
): Promise<{ body: BodyInit | undefined; headers: Record<string, string> } | null> {
  if (request.method === "GET") return { body: undefined, headers: {} };
  const type = request.headers.get("content-type") ?? "";
  if (type.startsWith("multipart/form-data")) return { body: await request.formData(), headers: {} };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES) return null;
  return { body: text || undefined, headers: text ? { "Content-Type": "application/json" } : {} };
}

export async function proxyPlaybook(request: NextRequest, path: string[]) {
  if (request.method !== "GET" && !isSameOriginRequest(request))
    return NextResponse.json({ success: false }, { status: 403 });
  const session = await getApiSession();
  if (session.error) return session.error;
  if (session.user.role !== "manager")
    return NextResponse.json(
      { success: false, error: { message: "Bạn không có quyền quản lý bộ tiêu chí rà soát." } },
      { status: 403 },
    );
  if (!allowedMethods(path).includes(request.method))
    return NextResponse.json({ success: false }, { status: 404 });
  try {
    const payload = await requestBody(request);
    if (!payload)
      return NextResponse.json(
        { success: false, error: { message: "Nội dung gửi lên quá lớn." } },
        { status: 413 },
      );
    const query = new URLSearchParams();
    const kind = request.nextUrl.searchParams.get("kind");
    if (path[0] === "units" && path.length === 1 && kind) query.set("kind", kind);
    const upstream = await fetch(
      backendApiUrl(`/manager/playbooks/${path.join("/")}${query.size ? `?${query}` : ""}`),
      {
        method: request.method,
        headers: { Authorization: `Bearer ${session.accessToken}`, ...payload.headers },
        body: payload.body,
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutFor(path, request.method)),
      },
    );
    const contentType = upstream.headers.get("content-type") ?? "";
    if (contentType.startsWith("text/markdown")) {
      return new NextResponse(await upstream.text(), {
        status: upstream.status,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": upstream.headers.get("content-disposition") ?? "inline",
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: { message: "Chưa xác nhận được kết quả. Hãy tải lại trước khi thử lại." },
      },
      { status: 503 },
    );
  }
}
