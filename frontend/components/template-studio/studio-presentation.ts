import type { TemplateStudioState } from "@/hooks/contract-drafts/use-template-studio";
import type { AuthUser } from "@/types/auth";
import {
  readLineItems,
  totalLineItems,
} from "@/lib/contract-drafts/draft-line-items";
import { fieldFormatError } from "@/lib/contract-drafts/field-formats";
import {
  studioCharacterCount,
  studioInput,
} from "@/lib/contract-drafts/studio-document";

export type StudioPresentation = ReturnType<typeof getStudioPresentation>;
export function getStudioPresentation(
  studio: TemplateStudioState,
  user: AuthUser,
) {
  const { draft, values, busy, dirty, error } = studio;
  const owner =
    user.role === "owner" ||
    (user.role === "user" && draft.createdBy === user.id);
  const canFinalize =
    owner || (user.role === "staff" && draft.createdBy === user.id);
  const readOnly = draft.status !== "draft";
  const editable = !readOnly && (!busy || busy === "save");
  const canExport =
    draft.status === "approved" && (owner || draft.createdBy === user.id);
  // Fields placed in the text. An uploaded text only counts these; the others are written in its
  // own words.
  const placed = new Set(Object.keys(studioInput(values.document)));
  const uploaded = Boolean(draft.uploaded);
  // Fields left empty. They never block completion: they can be filled in on the downloaded file.
  const missing = draft.template.fields.filter((field) => {
    if (uploaded && !placed.has(field.key)) return false;
    const required =
      field.required ||
      (field.key === "endDate" &&
        (draft.templateCode !== "labor" || values.input.termType === "fixed"));
    if (!required) return false;
    const value = values.input[field.key] ?? "";
    return field.kind === "items"
      ? !totalLineItems(readLineItems(value))
      : !value.trim();
  });
  // Filled fields in the wrong format (a phone with letters, a name with digits) block completion.
  // An uploaded text only shows the fields placed in it, so only those must be well formed.
  const invalid = draft.template.fields.filter(
    (field) =>
      (!uploaded || placed.has(field.key)) &&
      values.input[field.key]?.trim() &&
      fieldFormatError(field, values.input[field.key]),
  );
  // How many template fields have a value. An uploaded text can be completed without them all.
  const fieldTotal = draft.template.fields.filter((field) => field.kind !== "items");
  const filledCount = fieldTotal.filter((field) => values.input[field.key]?.trim()).length;
  // An uploaded text with fields still empty: the AI can fill them from the text.
  const recognition = draft.recognition ?? { charged: false, remaining: 5 };
  // An uploaded text (a restored LawScan file included) always shows the AI button; it is enabled
  // while some field is still empty, whether or not it is placed in the text.
  const showRecognize = uploaded && !readOnly;
  const hasEmptyField = draft.template.fields.some(
    (field) => field.kind !== "items" && !values.input[field.key]?.trim(),
  );
  const canRecognize =
    showRecognize && editable && recognition.remaining > 0 && hasEmptyField;
  const outline = values.document.content
    .filter((node) => node.type === "heading")
    .map((node) => ({
      id: String(node.attrs?.blockId),
      text: node.content?.map((item) => item.text ?? "").join("") ?? "",
    }));
  let status = "Đã lưu";
  if (dirty) status = "Chưa lưu";
  if (busy === "save") status = "Đang lưu…";
  if (dirty && error) status = "Chưa lưu được";
  const characterCount = studioCharacterCount(values.document, draft.template);
  return {
    owner,
    canFinalize,
    readOnly,
    editable,
    canExport,
    canPublish: canFinalize && Boolean(user.orgId) && draft.templateCode !== 'rental',
    missing,
    invalid,
    placed,
    uploaded,
    showRecognize,
    canRecognize,
    // The first run that fills something uses one unit; later runs on the draft are free.
    recognitionNote: !hasEmptyField
      ? "Mọi mục thông tin đã có giá trị, không còn mục nào để AI nhận diện."
      : recognition.remaining <= 0
        ? "Bản nháp này đã dùng hết lần nhận diện bằng AI. Bạn vẫn tự điền được từng mục."
        : recognition.charged
          ? `Miễn phí · còn ${recognition.remaining} lần cho bản nháp này.`
          : `1 lượt soạn cho lần đầu AI tìm thấy thông tin; các lần sau miễn phí (tối đa ${recognition.remaining} lần).`,
    filledCount,
    fieldCount: fieldTotal.length,
    outline,
    status,
    characterCount,
  };
}
