import { articlesBeyondExpected } from "@/lib/legal-sources/legal-source-filtering";
import type { LegalCoverage } from "@/types/legal-sources";

function coverageSummary(coverage: LegalCoverage) {
  if (!coverage.structured) return "Chưa nhận diện được cấu trúc điều luật. Hãy kiểm tra bản xem trước.";
  if (coverage.complete) return "Không phát hiện thiếu điều theo thông tin nhận diện; cần đối chiếu tài liệu gốc.";
  return "Tài liệu có thể chưa đầy đủ. Hãy kiểm tra và bổ sung các phần còn thiếu.";
}

export function LegalSourceCoverage({ coverage }: { coverage?: LegalCoverage }) {
  if (!coverage) return <p className="text-muted-foreground">Chưa có thông tin độ đầy đủ của tài liệu.</p>;
  return (
    <section className="rounded-xl border border-border bg-card p-4 text-ui" aria-label="Độ đầy đủ tài liệu">
      <h3 className="font-semibold">Độ đầy đủ tài liệu</h3>
      <p className="mt-2">
        Đã nhận diện {coverage.articleCount} điều · {coverage.chunkCount} đoạn tham chiếu
        {coverage.expectedArticleCount ? ` · Dự kiến ${coverage.expectedArticleCount} điều` : ""}.
      </p>
      <p className="mt-2 text-muted-foreground">{coverageSummary(coverage)}</p>
      {!!coverage.missingRanges?.length && (
        <p className="mt-2 text-amber-800">Khoảng điều thiếu: {coverage.missingRanges.join(", ")}</p>
      )}
      {articlesBeyondExpected(coverage) && (
        <p className="mt-2 text-amber-800">
          Tài liệu có Điều {coverage.lastArticle} nhưng tổng số điều dự kiến chỉ là {coverage.expectedArticleCount}. Hãy kiểm tra lại số điều dự kiến.
        </p>
      )}
    </section>
  );
}
