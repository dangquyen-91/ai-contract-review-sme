import { getApiSession } from "@/lib/auth/api-session";
import { NextRequest, NextResponse } from "next/server";
import { backendApiUrl } from "@/lib/api/backend";

const codePattern = /^[a-z][a-z0-9_]{0,63}$/;

export async function GET(request: NextRequest, context: RouteContext<"/api/contract-profiles/[code]/criteria">) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const { code } = await context.params;
  const params = new URLSearchParams();
  for (const key of ["party", "industry"]) {
    const value = request.nextUrl.searchParams.get(key);
    if (!value) continue;
    if (!codePattern.test(value)) {
      return NextResponse.json({ success: false, error: { message: "Tham số không hợp lệ." } }, { status: 400 });
    }
    params.set(key, value);
  }
  if (!codePattern.test(code)) {
    return NextResponse.json({ success: false, error: { message: "Mã loại hợp đồng không hợp lệ." } }, { status: 400 });
  }
  const query = params.size ? `?${params}` : "";
  try {
    const upstream = await fetch(backendApiUrl(`/contract-profiles/${code}/criteria${query}`), {
      headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store",
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status });
  } catch {
    return NextResponse.json({ success: false, error: { message: "Không thể tải bộ tiêu chí." } }, { status: 503 });
  }
}
