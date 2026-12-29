"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { Download, ExternalLink, Mail, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

import { buildMailDraft, type MailDraft } from "@/lib/sharing/summary-email";

const SHARE_TITLE = "Tóm tắt rà soát hợp đồng";
const DOWNLOAD_NAME = "tom-tat-hop-dong.txt";
// Web Share support never changes while the page is open, so there is nothing to subscribe to.
const subscribeNever = () => () => {};

function MailPreview({ id, mail, onOpen, onClose }: {
  id: string;
  mail: MailDraft;
  onOpen: () => void;
  onClose: () => void;
}) {
  return (
    <div
      id={id}
      role="region"
      aria-label="Xem trước email"
      className="mt-3 overflow-hidden rounded-lg border border-border bg-card motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150"
    >
      <dl className="m-0 border-b border-border px-4 py-3 text-ui-meta leading-5">
        <div className="flex gap-2">
          <dt className="w-20 shrink-0 text-muted-foreground">Người nhận</dt>
          <dd className="m-0 italic text-muted-foreground">Bạn nhập trong ứng dụng email</dd>
        </div>
        <div className="mt-1 flex gap-2">
          <dt className="w-20 shrink-0 text-muted-foreground">Tiêu đề</dt>
          <dd className="m-0 font-semibold text-card-foreground">{mail.subject}</dd>
        </div>
      </dl>
      <pre
        tabIndex={0}
        aria-label="Nội dung email"
        className="m-0 max-h-72 overflow-y-auto whitespace-pre-wrap break-words px-4 py-3 font-sans text-ui leading-6 text-card-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        {mail.body}
      </pre>
      {mail.truncated && (
        <p className="m-0 border-t border-border bg-amber-50 px-4 py-2 text-ui-meta leading-5 text-amber-950">
          Tóm tắt quá dài nên email chỉ điền sẵn phần đầu. Khi mở ứng dụng email, nội dung đầy đủ sẽ được sao chép để bạn dán tiếp.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
        <Button variant="ghost" size="sm" onClick={onClose}>Đóng xem trước</Button>
        <Button size="sm" asChild>
          <a href={mail.href} onClick={onOpen}>
            <ExternalLink />Mở ứng dụng email
          </a>
        </Button>
      </div>
    </div>
  );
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
  const [previewing, setPreviewing] = useState(false);
  const previewId = useId();
  const mail = buildMailDraft(text);

  function openMail() {
    if (mail.truncated) void onCopy();
    else onStatus("Đã mở ứng dụng email. Nếu không thấy thư nháp, hãy sao chép tóm tắt để gửi thủ công.");
  }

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
        <Button
          variant={previewing ? "secondary" : "outline"}
          size="sm"
          aria-expanded={previewing}
          aria-controls={previewId}
          onClick={() => setPreviewing(!previewing)}
        >
          <Mail />Gửi qua email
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
      {previewing && (
        <MailPreview
          id={previewId}
          mail={mail}
          onOpen={openMail}
          onClose={() => setPreviewing(false)}
        />
      )}
    </section>
  );
}
