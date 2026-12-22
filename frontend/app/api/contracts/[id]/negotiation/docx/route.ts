import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { backendApiUrl } from "@/lib/api/backend";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(request: NextRequest, context: RouteContext<"/api/contracts/[id]/negotiation/docx">) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ success: false, error: { message: "Mã hợp đồng không hợp lệ." } }, { status: 400 });
  }
  try {
    const upstream = await fetch(backendApiUrl(`/contracts/${id}/negotiation/docx`), {
      headers: { Authorization: `Bearer ${session.accessToken}` },
      cache: "no-store",
      signal: request.signal,
    });
    if (upstream.ok && upstream.headers.get("Content-Type")?.split(";")[0] === DOCX) {
      return new Response(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": DOCX,
          "Content-Disposition": upstream.headers.get("Content-Disposition") ?? 'attachment; filename="de-nghi-sua-doi.docx"',
          "Cache-Control": "no-store",
        },
      });
    }
    const payload = await upstream.json().catch(() => ({
      success: false,
      error: { message: "Máy chủ trả về dữ liệu không hợp lệ." },
    }));
    return NextResponse.json(payload, { status: upstream.ok ? 502 : upstream.status });
  } catch {
    return NextResponse.json(
      { success: false, error: { message: "Không thể kết nối máy chủ. Vui lòng thử lại." } },
      { status: 503 },
    );
  }
}
