"use client";

import { useRef, useState, type FormEvent } from "react";
import { usePreviewLegalSourceMutation } from "@/hooks/legal-sources/use-legal-sources";
import { legalContentErrorMessage } from "@/lib/legal-sources/legal-content-errors";
import { assertReferenceForOrigin, prepareLegalUpload } from "@/schemas/legal-source.schema";
import type { LegalSource, LegalSourceOrigin, LegalSourcePreview, LegalTextKind } from "@/types/legal-sources";

export type LegalUploadContext = {
  code?: string;
  documentNumber?: string;
  textKind?: LegalTextKind;
  gazette?: string;
  origin?: LegalSourceOrigin;
};

const previewFields = ["file", "expectedArticleCount", "referenceFile", "referenceOrigin", "code", "documentNumber", "textKind", "gazette", "origin"];

function previewRequest(body: FormData, context?: LegalUploadContext) {
  const request = new FormData();
  for (const key of previewFields) {
    const value = body.get(key);
    if (value !== null) request.set(key, value);
  }
  if (context) {
    if (context.code) request.set("code", context.code);
    if (context.documentNumber) request.set("documentNumber", context.documentNumber);
    if (context.textKind) request.set("textKind", context.textKind);
    if (context.gazette) request.set("gazette", context.gazette);
    if (context.origin) request.set("origin", JSON.stringify(context.origin));
  }
  return request;
}

export function useLegalSourceUpload(
  metadata: boolean,
  save: (body: FormData) => Promise<LegalSource>,
  onSaved: (source: LegalSource) => void,
  context?: LegalUploadContext,
) {
  const previewMutation = usePreviewLegalSourceMutation();
  const [preview, setPreview] = useState<LegalSourcePreview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const lock = useRef(false);
  const snapshot = useRef<FormData | null>(null);
  const differs = preview?.checks?.crossCheck?.result === "different";
  function reset() { snapshot.current = null; setPreview(null); setError(""); setAcknowledged(false); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    if (snapshot.current && preview && differs && !acknowledged) {
      setError("Xem các điều khác tệp tham chiếu và đánh dấu xác nhận trước khi lưu.");
      return;
    }
    lock.current = true; setPending(true); setError("");
    try {
      if (snapshot.current && preview) {
        const body = snapshot.current;
        if (differs) body.set("acknowledgeDifferences", "true");
        const source = await save(body);
        onSaved(source);
      } else {
        const body = prepareLegalUpload(event.currentTarget, metadata);
        if (!metadata) assertReferenceForOrigin(body, context?.origin);
        const result = await previewMutation.mutateAsync(previewRequest(body, metadata ? undefined : context));
        snapshot.current = body;
        setPreview(result);
      }
    } catch (err) {
      setError(`${legalContentErrorMessage(err, "Không thể xử lý tài liệu.")} Nếu yêu cầu lưu bị gián đoạn, hãy cập nhật danh sách hoặc chi tiết trước khi gửi lại.`);
    } finally { lock.current = false; setPending(false); }
  }
  return { preview, error, pending, reset, submit, differs, acknowledged, setAcknowledged };
}
