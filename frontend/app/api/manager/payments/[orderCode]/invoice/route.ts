import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { isSameOriginRequest } from "@/lib/api/request-origin";
import { backendApiUrl } from "@/lib/api/backend";

/** A Manager records the VAT invoice issued for an Owner request. */
export async function PATCH(request: NextRequest, context: RouteContext<"/api/manager/payments/[orderCode]/invoice">) {
  const { orderCode } = await context.params;
  if (!isSameOriginRequest(request)) return NextResponse.json({ success: false }, { status: 403 });
  if (!/^[1-9]\d{0,15}$/.test(orderCode) || !Number.isSafeInteger(Number(orderCode)))
    return NextResponse.json({ success: false, error: { message: "Mã đơn không hợp lệ." } }, { status: 400 });
  const session = await getApiSession();
  if (session.error) return session.error;
  if (session.user.role !== "manager")
    return NextResponse.json({ success: false, error: { message: "Chỉ Manager được ghi nhận hóa đơn." } }, { status: 403 });
  try {
    const body = await request.text();
    if (body.length > 1_000) return NextResponse.json({ success: false }, { status: 413 });
    const upstream = await fetch(backendApiUrl(`/manager/payments/${orderCode}/invoice`), {
      method: "PATCH",
      headers: { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Chưa xác nhận được kết quả. Hãy tải lại trước khi thử lại." } }, { status: 503 });
  }
}
