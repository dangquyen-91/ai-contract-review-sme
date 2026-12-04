import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { encodeSessionUser, userSessionCookie } from "@/lib/auth/auth-session";
import { rememberedCookieAge, tokenMaxAge } from "@/lib/auth/token-expiry";
import type { AuthUser } from "@/types/auth";
import { isSameOriginRequest } from "@/lib/api/request-origin";
import { emailVerificationCookie, emailVerificationCookieAge, encodeEmailVerification } from "@/lib/auth/email-verification-session";
import { getApiSession } from "@/lib/auth/api-session";
import { backendApiUrl } from "@/lib/api/backend";

const allowedActions = new Set(["login", "register", "refresh", "workspace", "logout", "verify-email", "resend-verification", "google", "forgot-password", "reset-password"]);

export async function GET(request: NextRequest, context: RouteContext<"/api/auth/[action]">) {
  const { action } = await context.params;
  if (action === "workspace") {
    const session = await getApiSession();
    if (session.error) return session.error;
    return NextResponse.json({ success: true, data: session.user }, { headers: { "Cache-Control": "no-store" } });
  }
  if (action !== "google") return NextResponse.json({ success: false }, { status: 404 });
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return NextResponse.json({ success: false, error: { message: "Máy chủ chưa cấu hình đăng nhập Google. Vui lòng liên hệ quản trị viên." } }, { status: 503 });
  const nonce = randomBytes(32).toString("hex");
  const response = NextResponse.json({ success: true, data: { clientId, nonce } });
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set("lawscan_google_nonce", nonce, { ...cookieOptions(process.env.NODE_ENV === "production"), maxAge: 600 });
  return response;
}

function cookieOptions(secure: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/" };
}

function clearSessionCookies(response: NextResponse, secure: boolean) {
  const options = { ...cookieOptions(secure), maxAge: 0 };
  response.cookies.set("lawscan_access", "", options);
  response.cookies.set("lawscan_refresh", "", options);
  response.cookies.set("lawscan_remember", "", options);
  response.cookies.set(userSessionCookie, "", options);
}

export async function POST(request: NextRequest, context: RouteContext<"/api/auth/[action]">) {
  const { action } = await context.params;
  if (!allowedActions.has(action)) {
    return NextResponse.json({ success: false, error: { message: "Endpoint không hợp lệ." } }, { status: 404 });
  }

  const secure = process.env.NODE_ENV === "production";

  if (action === "logout") {
    const response = NextResponse.json({ success: true, data: { loggedOut: true } });
    clearSessionCookies(response, secure);
    response.cookies.set(emailVerificationCookie, "", { ...cookieOptions(secure), maxAge: 0 });
    return response;
  }

  try {
    const switchingWorkspace = action === "workspace";
    const isRefresh = action === "refresh" || switchingWorkspace;
    let requestBody: Record<string, unknown> = {};
    if (action !== "refresh") {
      let parsed: unknown;
      try { parsed = await request.json(); }
      catch { return NextResponse.json({ success: false, error: { message: "Nội dung yêu cầu phải là JSON hợp lệ." } }, { status: 400 }); }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json({ success: false, error: { message: "Dữ liệu yêu cầu phải là một đối tượng." } }, { status: 400 });
      }
      requestBody = parsed as Record<string, unknown>;
    }
    if (switchingWorkspace && !isSameOriginRequest(request)) {
      return NextResponse.json({ success: false, error: { message: "Yêu cầu không hợp lệ." } }, { status: 403 });
    }
    if (switchingWorkspace && (typeof requestBody.workspace !== "string" || !["personal", "organization"].includes(requestBody.workspace))) {
      return NextResponse.json({ success: false, error: { message: "Không gian làm việc không hợp lệ." } }, { status: 400 });
    }
    const passwordRecovery = action === "forgot-password" || action === "reset-password";
    if (passwordRecovery && !isSameOriginRequest(request)) {
      return NextResponse.json({ success: false, error: { message: "Yêu cầu không hợp lệ. Vui lòng tải lại trang." } }, { status: 403 });
    }
    if (action === "google") {
      const nonce = request.cookies.get("lawscan_google_nonce")?.value;
      if (!isSameOriginRequest(request) || !nonce || requestBody.nonce !== nonce) {
        return NextResponse.json({ success: false, error: { message: "Phiên đăng nhập Google đã hết hạn. Hãy tải lại trang và chọn tài khoản một lần nữa." } }, { status: 403 });
      }
    }
    let remember = isRefresh
      ? request.cookies.get("lawscan_remember")?.value === "1"
      : (action === "login" || action === "google") && requestBody.remember === true;
    const refreshToken = request.cookies.get("lawscan_refresh")?.value;

    if (isRefresh && !refreshToken) {
      const response = NextResponse.json(
        { success: false, error: { message: "Phiên đăng nhập đã hết hạn." } },
        { status: 401 },
      );
      clearSessionCookies(response, secure);
      return response;
    }

    const upstreamBody = isRefresh ? { refreshToken, ...(switchingWorkspace ? { workspace: requestBody.workspace } : {}) } : requestBody;
    const upstream = await fetch(backendApiUrl(`/auth/${isRefresh ? "refresh" : action}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(upstreamBody),
      cache: "no-store",
    });
    const payload = await upstream.json();
    if (!upstream.ok) {
      const response = NextResponse.json(payload, { status: upstream.status });
      if (isRefresh && upstream.status === 401) clearSessionCookies(response, secure);
      return response;
    }

    if (passwordRecovery) {
      const response = NextResponse.json(payload, { status: upstream.status });
      response.headers.set("Cache-Control", "no-store");
      if (action === "reset-password") {
        clearSessionCookies(response, secure);
        response.cookies.set(emailVerificationCookie, "", { ...cookieOptions(secure), maxAge: 0 });
      }
      return response;
    }

    if (payload.data?.verificationRequired === true) {
      const response = NextResponse.json(payload, { status: upstream.status });
      response.headers.set("Cache-Control", "no-store");
      // A pending verification is not an authenticated session.
      if (action !== "resend-verification") clearSessionCookies(response, secure);
      response.cookies.set(emailVerificationCookie, encodeEmailVerification(payload.data), {
        ...cookieOptions(secure), maxAge: emailVerificationCookieAge,
      });
      return response;
    }
    if (action === "verify-email") remember = payload.data?.remember === true;

    const { accessToken, refreshToken: nextRefreshToken, user } = payload.data as {
      accessToken: string;
      refreshToken: string;
      user?: AuthUser;
    };
    const response = NextResponse.json({
      success: true,
      data: isRefresh && !switchingWorkspace ? { refreshed: true } : { user },
    });
    response.headers.set("Cache-Control", "no-store");
    const options = cookieOptions(secure);
    if (!isRefresh) response.cookies.set(emailVerificationCookie, "", { ...options, maxAge: 0 });
    if (action === "google") response.cookies.set("lawscan_google_nonce", "", { ...options, maxAge: 0 });
    response.cookies.set("lawscan_access", accessToken, { ...options, maxAge: tokenMaxAge(accessToken) });
    response.cookies.set("lawscan_refresh", nextRefreshToken, {
      ...options,
      ...rememberedCookieAge(remember, nextRefreshToken),
    });
    response.cookies.set("lawscan_remember", remember ? "1" : "0", {
      ...options,
      ...rememberedCookieAge(remember, nextRefreshToken),
    });
    if (user) {
      response.cookies.set(userSessionCookie, encodeSessionUser(user), {
        ...options,
        ...rememberedCookieAge(remember, nextRefreshToken),
      });
    }
    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: { message: "Không thể kết nối máy chủ LawScan." } },
      { status: 503 },
    );
  }
}
