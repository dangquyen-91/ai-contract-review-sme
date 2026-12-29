"use client";

import { useSyncExternalStore } from "react";
import { Download, Mail, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const SHARE_TITLE = "Tóm tắt rà soát hợp đồng";
const DOWNLOAD_NAME = "tom-tat-hop-dong.txt";
// Many mail clients cut a mailto: link around 2000 characters; stay below that.
const MAILTO_MAX_LENGTH = 1800;
// Web Share support never changes while the page is open, so there is nothing to subscribe to.
const subscribeNever = () => () => {};
const TRUNCATED_NOTE ="\n\n…(Nội dung đầy đủ đã được sao chép, hãy dán vào email.)";

export function buildMailtoHref(text: string): { href: string; truncated: boolean } {
  const prefix = `mailto:?subject=${encodeURIComponent(SHARE_TITLE)}&body=`;
  const full = prefix + encodeURIComponent(text);
  if (full.length <= MAILTO_MAX_LENGTH) return { href: full, truncated: false };

  // Cut by code point so an emoji is never split into a lone surrogate (encodeURIComponent throws on those).
  const chars = Array.from(text);
  const bodyOf = (count: number) => encodeURIComponent(chars.slice(0, count).join("").trimEnd() + TRUNCATED_NOTE);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (prefix.length + bodyOf(middle).length <= MAILTO_MAX_LENGTH) low = middle;
    else high = middle - 1;
  }
  return { href: prefix + bodyOf(low), truncated: true };
}

export function ShareChannels({ id, text, onCopy, onStatus }: {
  id: string;
  text: string;
  onCopy: () => Promise<void>;
  onStatus: (message: string) => void;
}) {
  // The server snapshot is false, so the server render and the first client render match.
  const canNativeShare = useSyncExternalStore(
    subscribeNever,
    () => typeof navigator.share === "function",
    () => false,
  );
  const mail = buildMailtoHref(text);

  async function nativeShare() {
    try {
      await navigator.share({ title: SHARE_TITLE, text });
      onStatus("Đã mở bảng chia sẻ của thiết bị.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      onStatus("Chưa mở được bảng chia sẻ. Hãy sao chép tóm tắt để gửi thủ công.");
    }
  }

  function download() {
    try {
      const blob = new Blob(["\uFEFF", text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = DOWNLOAD_NAME;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      onStatus("Đã tải tệp tóm tắt.");
    } catch {
      onStatus("Chưa tải được tệp. Hãy sao chép tóm tắt để gửi thủ công.");
    }
  }

  return (
    <section
      id={id}
      aria-label="Chia sẻ tóm tắt"
      className="rounded-xl border border-border bg-muted p-4 text-ui leading-6 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150"
    >
      <h3 className="font-semibold">Chia sẻ tóm tắt</h3>
      <p className="mb-3 mt-1 text-muted-foreground">
        Gửi bản tóm tắt đã che thông tin qua ứng dụng trên máy bạn.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <a
            href={mail.href}
            onClick={() => { if (mail.truncated) void onCopy(); }}
          >
            <Mail />Mở ứng dụng email
          </a>
        </Button>
        {canNativeShare && (
          <Button variant="outline" size="sm" onClick={() => { void nativeShare(); }}>
            <Share2 />Chia sẻ qua ứng dụng khác
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={download}>
          <Download />Tải về (.txt)
        </Button>
      </div>
      {mail.truncated && (
        <p className="mb-0 mt-2 text-ui-meta text-muted-foreground">
          Tóm tắt dài nên email chỉ điền sẵn phần đầu; nội dung đầy đủ sẽ được sao chép để bạn dán vào.
        </p>
      )}
    </section>
  );
}
