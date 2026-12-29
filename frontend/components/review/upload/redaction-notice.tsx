import { ShieldCheck } from "lucide-react";
import { redactionLabels } from "@/lib/review/sensitive-data";

/** Read-only: which data of this contract type is replaced by placeholders before it reaches the AI. */
export function RedactionNotice({ policy }: { policy: readonly string[] | null | undefined }) {
  const labels = redactionLabels(policy);
  if (!labels.length) return null;
  return (
    <section aria-label="Thông tin bị ẩn trước khi gửi AI" className="mb-4 rounded-lg border border-border bg-muted/40 p-3.5 text-ui leading-6 text-card-foreground">
      <p className="m-0 flex items-center gap-2 font-semibold">
        <ShieldCheck className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
        Thông tin bị ẩn trước khi gửi AI
      </p>
      <p className="mb-2 mt-1 text-ui-meta leading-5 text-muted-foreground">
        LawScan thay các thông tin sau bằng ký hiệu trước khi gửi nội dung hợp đồng cho AI. Kết quả rà soát vẫn hiển thị cho bạn bằng thông tin gốc.
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {labels.map((label) => (
          <li key={label} className="rounded-full border border-border bg-card px-2.5 py-0.5 text-ui-caption text-card-foreground">
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
