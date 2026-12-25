import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { isSameOriginRequest } from "@/lib/api/request-origin";
import { backendApiUrl } from "@/lib/api/backend";

const headers = { "Cache-Control": "private, no-store" };
const failure = (message: string, status: number) =>
  NextResponse.json({ success: false, error: { message } }, { status, headers });

async function forward(
  request: NextRequest,
  { path, roles, query, method = "GET" }: { path: string; roles: string[]; query: string[]; method?: "GET" | "PUT" },
) {
  const session = await getApiSession();
  if (session.error) return session.error;
  if (!roles.includes(session.user.role)) return failure("Vai trò hiện tại không có quyền xem đánh giá này.", 403);
  if (method === "PUT" && !isSameOriginRequest(request)) return failure("Nguồn yêu cầu không hợp lệ.", 403);
  const params = new URLSearchParams();
  for (const name of query) {
    const value = request.nextUrl.searchParams.get(name);
    if (value !== null) params.set(name, value);
  }
  try {
    const response = await fetch(backendApiUrl(`${path}${params.size ? `?${params}` : ""}`), {
      method,
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        ...(method === "PUT" ? { "Content-Type": "application/json" } : {}),
      },
      ...(method === "PUT" ? { body: await request.text() } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    return NextResponse.json(await response.json(), { status: response.status, headers });
  } catch {
    return failure("Chưa kết nối được dịch vụ đánh giá. Vui lòng thử lại.", 503);
  }
}

/** The requester's rating of one verification. */
export async function proxyRequestFeedback(request: NextRequest, reviewId: string, method: "GET" | "PUT") {
  if (!/^[a-f\d]{24}$/i.test(reviewId)) return failure("Mã lượt rà soát không hợp lệ.", 400);
  return forward(request, {
    path: `/reviews/${reviewId}/verification/feedback`,
    roles: ["owner", "staff", "user"],
    query: method === "GET" ? ["attempt"] : [],
    method,
  });
}

export const proxyOwnFeedback = (request: NextRequest) =>
  forward(request, { path: "/expert-feedback/mine", roles: ["expert"], query: ["period", "page", "limit"] });

export const proxyExpertRatings = (request: NextRequest) =>
  forward(request, { path: "/expert-feedback/experts", roles: ["manager"], query: ["period"] });

export const proxyManagedFeedback = (request: NextRequest) =>
  forward(request, { path: "/expert-feedback", roles: ["manager"], query: ["period", "page", "limit", "expertId", "rating"] });
