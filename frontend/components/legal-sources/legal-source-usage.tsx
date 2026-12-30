"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { criteriaSetUnitPath, refStatusLabels } from "@/config/criteria-sets";
import { useLegalSourceUsage } from "@/hooks/legal-sources/use-legal-sources";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { LegalSourceUsage } from "@/types/legal-sources";

type UsageRef = LegalSourceUsage["criteriaSet"]["refs"][number];

const IN_FORCE = ["in_force", "amended"];

export function isInForceStatus(status?: string) {
  return !status || IN_FORCE.includes(status);
}

export function usageImpactText(usage: LegalSourceUsage | undefined) {
  if (!usage?.criteriaSet.refs.length) return null;
  const { checkCount, articleCount, refs } = usage.criteriaSet;
  const required = refs.some((ref) => ref.checks.some((check) => check.kind === "required_content"));
  const who = [checkCount ? `${checkCount} tiêu chí` : "", required ? "phần nội dung bắt buộc" : ""].filter(Boolean).join(" và ");
  return `Bộ tiêu chí ${usage.criteriaSet.version} đang dẫn chiếu ${articleCount} điều của văn bản này (${who}). Khi văn bản không còn được dùng, các dẫn chiếu đó sẽ báo “${refStatusLabels.source_unavailable}” và cần sửa bộ tiêu chí.`;
}

function refLabel(ref: UsageRef) {
  return ref.clause ? `Điều ${ref.article} khoản ${ref.clause}` : `Điều ${ref.article}`;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-muted/20 p-3">
      <p className="text-ui-meta text-muted-foreground">{label}</p>
      <p className="mt-1 text-ui font-semibold">{value}</p>
      {note && <p className="mt-0.5 text-ui-meta text-muted-foreground">{note}</p>}
    </div>
  );
}

function UsageStats({ usage }: { usage: LegalSourceUsage }) {
  const { criteriaSet, reviews, chats, drafts } = usage;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Stat
        label={`Bộ tiêu chí ${criteriaSet.version}`}
        value={criteriaSet.refs.length ? `${criteriaSet.checkCount} tiêu chí · ${criteriaSet.articleCount} điều` : "Không dẫn chiếu"}
        note={criteriaSet.problemCount ? `${criteriaSet.problemCount} dẫn chiếu chưa khớp` : criteriaSet.refs.length ? "Mọi dẫn chiếu đều khớp" : undefined}
      />
      <Stat
        label="Kết quả rà soát trích dẫn"
        value={`${reviews.findings} vấn đề`}
        note={reviews.findings ? `${reviews.reviews} lượt rà soát · ${reviews.accounts} tài khoản · gần nhất ${formatVietnamDateTime(reviews.lastAt)}` : undefined}
      />
      <Stat
        label="Câu trả lời chat trích dẫn"
        value={`${chats.answers} câu trả lời`}
        note={chats.answers ? `${chats.versions} hợp đồng · ${chats.accounts} tài khoản · gần nhất ${formatVietnamDateTime(chats.lastAt)}` : undefined}
      />
      <Stat label="Bản nháp hợp đồng dùng làm căn cứ" value={`${drafts} bản nháp`} />
    </div>
  );
}

function UsageRefItem({ sourceId, item }: { sourceId: string; item: UsageRef }) {
  return (
    <li className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/management/legal-sources/${sourceId}/articles#dieu-${item.article}`} className="font-medium text-primary underline-offset-4 hover:underline">
            {refLabel(item)}
          </Link>
          <p className="mt-0.5 break-words text-ui-meta text-muted-foreground">Đoạn chữ cần có: “{item.verifyText}”</p>
        </div>
        <Badge variant={item.status === "verified" ? "success" : "warning"}>{item.status === "verified" ? "Khớp với nội dung trong kho" : refStatusLabels[item.status]}</Badge>
      </div>
      <ul className="space-y-1.5">
        {item.checks.map((check) => (
          <li key={`${check.code ?? ""}-${check.title}`} className="flex flex-wrap items-center justify-between gap-2 text-ui">
            <span className="min-w-0 break-words">
              {check.code && <span className="mr-1 font-medium">{check.code}</span>}
              {check.title}
            </span>
            {check.unit && (
              <Button asChild variant="ghost" size="sm" className="h-8 shrink-0">
                <Link href={criteriaSetUnitPath(check.unit.id)}>Mở trong {check.unit.title}</Link>
              </Button>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}

export function LegalSourceUsage({ sourceId, status }: { sourceId: string; status?: string }) {
  const query = useLegalSourceUsage(sourceId);
  const usage = query.data;
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h2 className="text-ui-section font-semibold">Văn bản đang được dùng ở đâu</h2>
        <p className="mt-1 text-ui text-muted-foreground">
          Các điều mà bộ tiêu chí đang áp dụng dẫn chiếu, và số lần AI đã trích dẫn văn bản khi rà soát và chat. Chỉ hiện số lượng, không hiện hợp đồng của khách hàng.
        </p>
      </div>
      {query.isPending && <div role="status" aria-label="Đang tải" className="h-24 rounded-lg bg-muted motion-safe:animate-pulse" />}
      {query.isError && (
        <p role="alert" className="text-ui text-destructive">
          Chưa tải được thông tin sử dụng. {query.error.message}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => void query.refetch()}>Thử lại</Button>
        </p>
      )}
      {usage && (
        <>
          <UsageStats usage={usage} />
          {!isInForceStatus(status) && usage.criteriaSet.refs.length > 0 && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-ui text-amber-900">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Văn bản không còn hiệu lực nên không được tra cứu nữa, nhưng bộ tiêu chí vẫn dẫn chiếu. Hãy cập nhật các tiêu chí bên dưới sang văn bản thay thế.
            </p>
          )}
          {usage.criteriaSet.refs.length === 0 ? (
            <p className="text-ui text-muted-foreground">
              Bộ tiêu chí đang áp dụng không dẫn chiếu văn bản này. AI vẫn có thể tìm và trích dẫn văn bản khi rà soát và chat các loại hợp đồng mà văn bản áp dụng.
            </p>
          ) : (
            <details open={usage.criteriaSet.problemCount > 0} className="group">
              <summary className="cursor-pointer text-ui font-medium">
                Xem {usage.criteriaSet.refs.length} dẫn chiếu theo điều
              </summary>
              <ul className="mt-3 space-y-2">
                {usage.criteriaSet.refs.map((item) => (
                  <UsageRefItem key={`${item.article}-${item.clause ?? ""}-${item.verifyText}`} sourceId={sourceId} item={item} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
