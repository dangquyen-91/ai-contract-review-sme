import { isApiClientError } from "@/lib/api/client";

const messages: Record<string, string> = {
  LEGAL_ORIGIN_REQUIRED: "Chọn nơi lấy văn bản và nhập đường link cho tệp chính, và cho tệp tham chiếu nếu có gửi kèm.",
  LEGAL_DOCUMENT_NUMBER_MISMATCH: "Số hiệu trong tệp khác số hiệu của nguồn luật. Kiểm tra lại tệp; nếu đây là văn bản hợp nhất, chọn loại văn bản Hợp nhất.",
  LEGAL_ANCHOR_MISMATCH: "Tệp mới thiếu điều, hoặc không còn câu, mà bộ tiêu chí rà soát đang trích dẫn. Tệp có thể là bản cũ, bản thiếu hoặc bị đọc sai; nếu luật thật sự đã đổi, cần cập nhật bộ tiêu chí trước.",
};

export function legalContentErrorMessage(error: unknown, fallback: string) {
  if (isApiClientError(error)) return (error.serverCode && messages[error.serverCode]) || error.message || fallback;
  return error instanceof Error ? error.message : fallback;
}

export function isReferenceDifference(error: unknown) {
  return isApiClientError(error) && error.serverCode === "LEGAL_REFERENCE_DIFFERS";
}
