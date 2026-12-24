"use client";

import { useId, useState } from "react";
import { Download, FileText, Pencil, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDownloadNegotiation, useNegotiation, useUpdateProposal } from "@/hooks/contracts/use-issues";
import { isApiClientError } from "@/lib/api/client";
import { companyLimitText } from "@/lib/review/criteria-display";
import type { NegotiationItem } from "@/types/issues";

const field = "block w-full resize-y rounded-lg border border-input bg-card px-3 py-2.5 text-sm leading-6 text-foreground outline-none transition-shadow placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-wait disabled:opacity-60";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Đã có lỗi xảy ra. Vui lòng thử lại.";
}

function clauseName(item: NegotiationItem) {
  return item.clause?.title ?? (item.clause ? `Điều khoản số ${item.clause.index + 1}` : null);
}

function ProposalDialog({ item, busy, error, onSave, onClose }: {
  item: NegotiationItem;
  busy: boolean;
  error: string | null;
  onSave: (input: { revisedText: string | null; reason: string | null }) => void;
  onClose: () => void;
}) {
  const textId = useId();
  const reasonId = useId();
  const [revisedText, setRevisedText] = useState(item.revisedText ?? "");
  const [reason, setReason] = useState(item.reason ?? "");
  const hasSuggestion = Boolean(item.suggested.revisedText || item.suggested.reason);

  function save() {
    const nextText = revisedText.trim();
    const nextReason = reason.trim();
    onSave({
      revisedText: nextText && nextText !== item.suggested.revisedText ? nextText : null,
      reason: nextReason && nextReason !== item.suggested.reason ? nextReason : null,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent busy={busy} className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Sửa đề xuất · {item.code}</DialogTitle>
          <DialogDescription>
            Nội dung này được in vào thư gửi đối tác. Để trống một ô để dùng lại gợi ý của lượt rà soát.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {item.currentText && (
            <div className="space-y-1">
              <p className="m-0 text-sm font-medium">Nội dung hiện tại{clauseName(item) ? ` · ${clauseName(item)}` : ""}</p>
              <blockquote className="m-0 max-h-32 overflow-y-auto whitespace-pre-line rounded-lg border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-ui-meta leading-5 text-slate-700">{item.currentText}</blockquote>
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor={textId} className="text-sm font-medium">{item.kind === "amend" ? "Đề xuất sửa thành" : "Nội dung đề xuất bổ sung"}</label>
            <textarea id={textId} value={revisedText} onChange={(event) => setRevisedText(event.target.value)} rows={6} maxLength={10000} disabled={busy} placeholder={item.suggested.revisedText ?? "Soạn nội dung điều khoản đề xuất"} className={`${field} min-h-32`} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={reasonId} className="text-sm font-medium">Lý do gửi đối tác</label>
            <textarea id={reasonId} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={2000} disabled={busy} placeholder={item.suggested.reason ?? "Giải thích vì sao đề nghị sửa đổi"} className={`${field} min-h-20`} />
            <p className="m-0 text-ui-caption text-muted-foreground">Ghi chú nội bộ khi chọn “Đề nghị sửa đổi” không được in vào thư.</p>
          </div>
          {error && <p role="alert" className="m-0 text-xs leading-5 text-rose-700">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          {hasSuggestion && (item.edited.revisedText || item.edited.reason) && (
            <Button variant="ghost" disabled={busy} onClick={() => onSave({ revisedText: null, reason: null })} className="sm:mr-auto">Dùng lại gợi ý</Button>
          )}
          <Button variant="outline" disabled={busy} onClick={onClose}>Huỷ</Button>
          <Button loading={busy} onClick={save}>Lưu đề xuất</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LetterItem({ item, editable, busy, onEdit }: { item: NegotiationItem; editable: boolean; busy: boolean; onEdit: () => void }) {
  const clause = clauseName(item);
  return (
    <li className="space-y-2 border-t border-[#eef1f5] px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="m-0 min-w-0 text-ui font-semibold leading-6 [overflow-wrap:anywhere]">
          {item.number}. {item.title}{clause ? ` – ${clause}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{item.code}</Badge>
          {(item.edited.revisedText || item.edited.reason) && <Badge variant="info">Đã chỉnh sửa</Badge>}
          {item.needsContent && <Badge variant="warning">{item.needsContentLabel ?? "Cần soạn nội dung đề xuất"}</Badge>}
          {item.needsReview && <Badge variant="warning"><TriangleAlert aria-hidden="true" />Cần xem lại</Badge>}
        </div>
      </div>
      {item.currentText && (
        <div className="space-y-0.5">
          <p className="m-0 text-ui-caption font-semibold uppercase tracking-wide text-muted-foreground">Nội dung hiện tại</p>
          <blockquote className="m-0 whitespace-pre-line border-l-4 border-slate-300 pl-3 text-ui-meta leading-5 text-slate-700">{item.currentText}</blockquote>
        </div>
      )}
      <div className="space-y-0.5">
        <p className="m-0 text-ui-caption font-semibold uppercase tracking-wide text-muted-foreground">{item.kind === "amend" ? "Đề xuất sửa thành" : clause ? `Đề xuất bổ sung vào ${clause}` : "Đề xuất bổ sung"}</p>
        {item.revisedText
          ? <p className="m-0 whitespace-pre-line text-ui-meta leading-5">{item.revisedText}</p>
          : <p className="m-0 text-ui-meta italic text-amber-800">Chưa có nội dung đề xuất.</p>}
      </div>
      <div className="space-y-0.5">
        <p className="m-0 text-ui-caption font-semibold uppercase tracking-wide text-muted-foreground">Lý do</p>
        {item.reason
          ? <p className="m-0 whitespace-pre-line text-ui-meta leading-5">{item.reason}</p>
          : <p className="m-0 text-ui-meta italic text-amber-800">Chưa có lý do.</p>}
      </div>
      {item.references.length > 0 && (
        <p className="m-0 text-ui-caption text-muted-foreground">Căn cứ: {item.references.join("; ")}</p>
      )}
      {item.alsoFailed.map((company) => {
        const limit = companyLimitText(company);
        return (
          <p key={company.code} className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-ui-meta leading-5 text-amber-900 [overflow-wrap:anywhere]">
            Chuẩn công ty {company.code}{limit ? ` yêu cầu ${limit}` : ""}, chặt hơn ngưỡng chung. Nội dung đề xuất nên đáp ứng mức này. Ghi chú này không in vào thư.
          </p>
        );
      })}
      {editable && (
        <Button size="sm" variant="outline" disabled={busy} onClick={onEdit}><Pencil aria-hidden="true" />Sửa đề xuất</Button>
      )}
    </li>
  );
}

export function NegotiationLetter({ contractId, editable, enabled }: { contractId: string; editable: boolean; enabled: boolean }) {
  const query = useNegotiation(contractId, enabled);
  const update = useUpdateProposal(contractId);
  const download = useDownloadNegotiation(contractId);
  const [editing, setEditing] = useState<NegotiationItem | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  if (!enabled) return null;

  function save(input: { revisedText: string | null; reason: string | null }) {
    if (!editing) return;
    update.mutate({ code: editing.code, source: editing.source, ...input }, {
      onSuccess: () => { toast.success(`Đã lưu đề xuất cho ${editing.code}.`); setEditing(null); setDialogError(null); },
      onError: (error) => {
        if (isApiClientError(error) && error.serverCode === "NOT_A_CHANGE_REQUEST") {
          setEditing(null);
          toast.error("Vấn đề này không còn ở trạng thái đề nghị sửa đổi", { description: errorMessage(error) });
          return;
        }
        setDialogError(errorMessage(error));
      },
    });
  }

  function downloadLetter() {
    download.mutate(undefined, {
      onError: (error) => toast.error("Chưa tải được thư", { description: errorMessage(error) }),
    });
  }

  return (
    <section aria-labelledby="negotiation-heading" className="space-y-3 rounded-xl border border-[#e4e8ef] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText aria-hidden="true" className="size-5 text-primary" />
          <h3 id="negotiation-heading" className="m-0 text-ui-card font-semibold">Thư đề nghị sửa đổi gửi đối tác</h3>
        </div>
        {query.data && (
          <Button size="sm" disabled={!query.data.summary.exportable} loading={download.isPending} onClick={downloadLetter}>
            <Download aria-hidden="true" />Tải file Word
          </Button>
        )}
      </div>
      {query.isPending && <div role="status" aria-label="Đang tải thư" className="h-32 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />}
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-ui-meta text-red-900">
          Không tải được thư đề nghị sửa đổi. {errorMessage(query.error)}
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
        </div>
      )}
      {query.data && (
        <>
          <p className="m-0 text-ui-meta text-muted-foreground">
            Gồm {query.data.summary.total} mục đang chọn “Đề nghị sửa đổi” của phiên bản {query.data.versionNumber}. Thư chỉ có nội dung đề xuất và lý do gửi đối tác, không có ghi chú nội bộ.
          </p>
          {query.data.summary.needsContent > 0 && (
            <p className="m-0 text-ui-meta text-amber-800">
              Còn {query.data.summary.needsContent} mục chưa có nội dung đề xuất hoặc lý do. Soạn đủ các mục này để tải thư.
            </p>
          )}
          {query.data.summary.needsReview > 0 && (
            <p className="m-0 text-ui-meta text-amber-800">
              {query.data.summary.needsReview} mục có điều khoản hoặc giá trị đã thay đổi so với lúc quyết định. Nên kiểm tra lại nội dung đề xuất trước khi gửi.
            </p>
          )}
          {query.data.items.length > 0 && (
            <ol className="m-0 list-none overflow-hidden rounded-lg border border-[#eef1f5] p-0">
              {query.data.items.map((item) => (
                <LetterItem key={`${item.source}:${item.code}`} item={item} editable={editable} busy={update.isPending} onEdit={() => { setDialogError(null); setEditing(item); }} />
              ))}
            </ol>
          )}
        </>
      )}
      {editing && (
        <ProposalDialog key={`${editing.source}:${editing.code}`} item={editing} busy={update.isPending} error={dialogError} onSave={save} onClose={() => { setEditing(null); setDialogError(null); }} />
      )}
    </section>
  );
}
