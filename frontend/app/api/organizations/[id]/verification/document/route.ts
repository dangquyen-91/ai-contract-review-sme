import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/auth/api-session";
import { backendApiUrl } from "@/lib/api/backend";

const inlineTypes = new Set(["application/pdf", "image/png", "image/jpeg"]);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

function isStorageUrl(url: URL) {
  return url.protocol === "https:" && !url.username && !url.password && !url.port
    && (url.hostname === "api.cloudinary.com" || url.hostname === "res.cloudinary.com");
}

/** Shows the submitted business license to a Manager or the Owner; the storage link stays on the server. */
export async function GET(request: NextRequest, context: RouteContext<"/api/organizations/[id]/verification/document">) {
  const session = await getApiSession();
  if (session.error) return session.error;
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return fail("Mã tổ chức không hợp lệ.", 400);
  try {
    const metadata = await fetch(backendApiUrl(`/organizations/${id}/verification/document`), {
      headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store", signal: request.signal,
    });
    const payload = await metadata.json();
    if (!metadata.ok) return fail(payload.error?.message ?? "Không thể mở giấy phép kinh doanh.", metadata.status);
    const { url, fileName, mimeType } = payload.data as { url: string; fileName: string; mimeType: string };
    if (!inlineTypes.has(mimeType)) return fail("Không thể mở giấy phép kinh doanh.", 502);
    // Storage links can redirect to the delivery domain. Check each hop and never forward the access token.
    let target = new URL(url);
    for (let hop = 0; hop <= 3; hop++) {
      if (!isStorageUrl(target)) return fail("Đường dẫn tệp không hợp lệ.", 502);
      const file = await fetch(target, { cache: "no-store", redirect: "manual", signal: request.signal });
      const location = file.headers.get("location");
      if (file.status >= 300 && file.status < 400 && location) {
        await file.body?.cancel();
        target = new URL(location, target);
        continue;
      }
      if (!file.ok || !file.body) return fail("Không thể tải giấy phép kinh doanh.", 502);
      return new Response(file.body, {
        headers: {
          "Content-Type": mimeType,
          "Content-Disposition": `inline; filename="license"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    return fail("Không thể tải giấy phép kinh doanh.", 502);
  } catch {
    return fail("Không thể tải giấy phép kinh doanh.", 503);
  }
}
