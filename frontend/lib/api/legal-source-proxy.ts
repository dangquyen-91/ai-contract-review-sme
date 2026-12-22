import { NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { backendApiUrl } from "@/lib/api/backend";

type LegalSourceAction = "catalog" | "create" | "delete" | "detail" | "preview" | "parts" | "resume" | "update";

export async function proxyLegalSource(request: Request, action: LegalSourceAction, id?: string) {
  try {
    const session = await getApiSession();
    if (session.error) return session.error;
    if (session.user.role !== "manager")
      return NextResponse.json(
        { success: false, error: { message: "Bạn không có quyền quản lý kho pháp lý." } },
        { status: 403 },
      );
    if (id !== undefined && !/^[a-f\d]{24}$/i.test(id))
      return NextResponse.json(
        {
          success: false,
          error: { message: "Mã nguồn pháp lý không hợp lệ." },
        },
        { status: 400 },
      );
    const needsId = ["delete", "detail", "parts", "resume", "update"].includes(action);
    if (needsId && !id) return NextResponse.json({ success: false, error: { message: "Thiếu mã nguồn pháp lý." } }, { status: 400 });
    const body = ["create", "preview", "parts"].includes(action) ? await request.formData() : action === "update" ? await request.text() : undefined;
    const suffix = action === "preview" || action === "catalog" ? `/${action}` : id ? `/${id}${action === "parts" || action === "resume" ? `/${action}` : ""}` : "";
    const upstream = await fetch(
      backendApiUrl(`/kb/legal-sources${suffix}`),
      {
        method: action === "detail" || action === "catalog" ? "GET" : action === "delete" ? "DELETE" : action === "update" ? "PATCH" : "POST",
        headers: { Authorization: `Bearer ${session.accessToken}`, ...(action === "update" ? { "Content-Type": "application/json" } : {}) },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(180000),
      },
    );
    if (upstream.status === 204) return new NextResponse(null, { status: 204 });
    return NextResponse.json(await upstream.json(), {
      status: upstream.status,
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: {
          message:
            "Chưa xác nhận được kết quả thao tác. Hãy làm mới danh sách trước khi thử lại.",
        },
      },
      { status: 503 },
    );
  }
}

export function mutateLegalSource(request: Request, id?: string) {
  return proxyLegalSource(request, id ? "delete" : "create", id);
}

export async function proxyLegalSourcePath(
  request: Request,
  id: string,
  path: string,
  method: "GET" | "POST" | "PUT",
  body: "form" | "json" | "none",
) {
  try {
    const session = await getApiSession();
    if (session.error) return session.error;
    if (session.user.role !== "manager")
      return NextResponse.json({ success: false, error: { message: "Bạn không có quyền quản lý kho pháp lý." } }, { status: 403 });
    if (!/^[a-f\d]{24}$/i.test(id))
      return NextResponse.json({ success: false, error: { message: "Mã nguồn pháp lý không hợp lệ." } }, { status: 400 });
    const payload = body === "form" ? await request.formData() : body === "json" ? await request.text() : undefined;
    const upstream = await fetch(backendApiUrl(`/kb/legal-sources/${id}${path}${method === "GET" ? new URL(request.url).search : ""}`), {
      method,
      headers: { Authorization: `Bearer ${session.accessToken}`, ...(body === "json" ? { "Content-Type": "application/json" } : {}) },
      body: payload || (body === "json" ? "{}" : undefined),
      cache: "no-store",
      signal: AbortSignal.timeout(180000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json(
      { success: false, error: { message: "Chưa xác nhận được kết quả thao tác. Hãy làm mới chi tiết nguồn trước khi thử lại." } },
      { status: 503 },
    );
  }
}
