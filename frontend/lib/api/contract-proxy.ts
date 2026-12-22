import { getApiSession } from "@/lib/auth/api-session";
import { NextRequest, NextResponse } from "next/server";
import { backendApiUrl } from "@/lib/api/backend";

const objectIdPattern = /^[a-f\d]{24}$/i;

export async function proxyContractRequest(
  request: NextRequest,
  contractId: string,
  path: string,
  options: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; findingId?: string } = {},
) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const accessToken = session.accessToken;
  if (!objectIdPattern.test(contractId) || (options.findingId && !objectIdPattern.test(options.findingId))) {
    return NextResponse.json({ success: false, error: { message: "Mã không hợp lệ." } }, { status: 400 });
  }

  const method = options.method ?? "GET";
  const versionId = method === "GET" ? request.nextUrl?.searchParams.get("versionId") : null;
  if (versionId && !objectIdPattern.test(versionId)) {
    return NextResponse.json({ success: false, error: { message: "Mã phiên bản không hợp lệ." } }, { status: 400 });
  }
  const target = versionId ? `${path}${path.includes("?") ? "&" : "?"}versionId=${versionId}` : path;

  try {
    const idempotencyKey = request.headers.get("Idempotency-Key");
    const upstream = await fetch(
      backendApiUrl(`/contracts/${contractId}${target}`),
      {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(method === "POST" || method === "PUT" || method === "PATCH" ? { "Content-Type": "application/json" } : {}),
          ...(method === "POST" && idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        ...(method === "POST" || method === "PUT" || method === "PATCH" ? { body: await request.text() } : {}),
        cache: "no-store",
      },
    );
    if (upstream.status === 204) return new Response(null, { status: 204 });
    const payload = await upstream.json().catch(() => ({
      success: false,
      error: { message: "Máy chủ trả về dữ liệu không hợp lệ." },
    }));
    return NextResponse.json(payload, { status: upstream.status });
  } catch {
    return NextResponse.json(
      { success: false, error: { message: "Không thể kết nối máy chủ. Vui lòng thử lại." } },
      { status: 503 },
    );
  }
}

export async function proxyContractStream(request: NextRequest, contractId: string, path: string) {
  const idempotencyKey = request.headers.get("Idempotency-Key");
  const session = await getApiSession();
  if (session.error) return session.error;
  const accessToken = session.accessToken;
  if (!objectIdPattern.test(contractId)) {
    return NextResponse.json({ success: false, error: { message: "Mã hợp đồng không hợp lệ." } }, { status: 400 });
  }
  try {
    const upstream = await fetch(
      backendApiUrl(`/contracts/${contractId}${path}`),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body: await request.text(),
        cache: "no-store",
        signal: request.signal,
      },
    );
    if (!upstream.ok || !upstream.body) {
      const payload = await upstream.json().catch(() => ({
        success: false, error: { message: "Không thể bắt đầu luồng AI." },
      }));
      return NextResponse.json(payload, { status: upstream.status });
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
    });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Không thể kết nối máy chủ." } }, { status: 503 });
  }
}
