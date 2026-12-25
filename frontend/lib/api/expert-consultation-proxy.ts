import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { isSameOriginRequest } from "@/lib/api/request-origin";
import { backendApiUrl, backendRealtimeUrl } from "@/lib/api/backend";

type Method = "GET" | "POST" | "PATCH" | "PUT";
const error = (message: string, status: number) => NextResponse.json(
  { success: false, error: { message } }, { status, headers: { "Cache-Control": "no-store" } },
);

async function forward(request: NextRequest, path: string, method: Method, roles: string[]) {
  const session = await getApiSession();
  if (session.error) return session.error;
  if (!roles.includes(session.user.role)) return error("Vai trò hiện tại không có quyền trao đổi với chuyên gia.", 403);
  const writes = method !== "GET";
  if (writes && !isSameOriginRequest(request)) return error("Nguồn yêu cầu không hợp lệ.", 403);
  const params = new URLSearchParams();
  if (!writes) {
    for (const name of ["attempt", "limit", "before", "after"]) {
      const value = request.nextUrl.searchParams.get(name);
      if (value !== null) params.set(name, value);
    }
  }
  try {
    const response = await fetch(
      backendApiUrl(`${path}${params.size ? `?${params}` : ""}`),
      {
        method,
        headers: { Authorization: `Bearer ${session.accessToken}`, ...(writes ? { "Content-Type": "application/json" } : {}) },
        ...(writes ? { body: await request.text() } : {}),
        cache: "no-store", signal: AbortSignal.timeout(15000),
      },
    );
    return NextResponse.json(await response.json(), { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return error("Chưa kết nối được dịch vụ trao đổi. Nếu vừa gửi, hãy tải lại để kiểm tra trước khi gửi lại.", 503);
  }
}

export async function proxyExpertConsultation(request: NextRequest, reviewId: string, method: "GET" | "POST" | "PATCH", resource: "messages" | "chat-ticket" | "meeting" | "meeting/slots" = "messages") {
  if (!/^[a-f\d]{24}$/i.test(reviewId)) return error("Mã lượt rà soát không hợp lệ.", 400);
  return forward(request, `/reviews/${reviewId}/verification/${resource}`, method, ["owner", "staff", "user", "expert"]);
}

/** The signed-in expert's schedule. */
export const proxyOwnSchedule = (request: NextRequest, method: "GET" | "PUT") =>
  forward(request, "/expert-schedule/mine", method, ["expert"]);

/** Adds the WebSocket address to the ticket, so it stays a runtime setting of the server. */
export async function proxyExpertChatTicket(request: NextRequest, reviewId: string) {
  const response = await proxyExpertConsultation(request, reviewId, "POST", "chat-ticket");
  if (!response.ok) return response;
  const { data } = await response.json();
  return NextResponse.json(
    { success: true, data: { ...data, url: backendRealtimeUrl() } },
    { status: response.status, headers: { "Cache-Control": "no-store" } },
  );
}
