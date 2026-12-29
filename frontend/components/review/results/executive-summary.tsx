import { contractTypeLabels } from "@/config/contract-display";
import styles from "@/styles/review/review-design.module.css";
import type { SummaryContext } from "@/types/contracts";

function PointList({ points, empty }: { points?: string[]; empty: string }) {
  if (!points?.length) return <p className={styles.executiveEmpty}>{empty}</p>;
  return (
    <ul className={styles.executiveList}>
      {points.map((point, index) => <li key={index}>{point}</li>)}
    </ul>
  );
}

function SummaryContextLine({ context }: { context: SummaryContext }) {
  const typeLabel = context.contractType ? contractTypeLabels[context.contractType] : undefined;
  return (
    <p className="mb-2 text-xs text-muted-foreground">
      {typeLabel && <>{typeLabel} · </>}
      Ngành:{" "}
      {context.industryName
        ? <span className="font-medium text-foreground">{context.industryName}</span>
        : "Chưa chọn"}
    </p>
  );
}

export function ExecutiveSummary({ points, assessment, complete, context }: {
  points?: string[];
  assessment?: string[];
  complete?: boolean;
  context?: SummaryContext;
}) {
  return (
    <section className={`${styles.scope} ${styles.executive}`}>
      <div className="min-w-0">
        <h3 className={styles.sectionHeading}>Tóm tắt điều hành</h3>
        {context && <SummaryContextLine context={context} />}
        <PointList points={points} empty={complete ? "Chưa có ý tóm tắt để hiển thị." : "Tóm tắt chưa hoàn tất."} />
      </div>
      <div className="min-w-0">
        <h3 className={styles.sectionHeading}>Đánh giá tổng quan</h3>
        <PointList points={assessment} empty="Chưa có đánh giá tổng quan." />
      </div>
    </section>
  );
}
