"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, CircleAlert, FlaskConical, RefreshCw, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCriteriaSetPublish } from "@/hooks/criteria-sets/use-criteria-set-publish";
import { criteriaSetsApi } from "@/lib/api/criteria-sets";
import { criteriaSetKeys } from "@/lib/query-keys/criteria-sets";
import {
  criteriaSetInputClass,
  criteriaSetReleasePath,
  criteriaSetsPath,
  criteriaSetTestRunPath,
  criteriaSetTestRunsPath,
  criteriaSetUnitPath,
} from "@/config/criteria-sets";
import type { CriteriaSetCandidate } from "@/types/criteria-sets";
import { ChangesSummary } from "./changes-summary";
import { UnverifiedRefsTable } from "./unverified-refs";

function Panel({ title, tone = "default", children }: { title: string; tone?: "default" | "warning" | "danger" | "success"; children: React.ReactNode }) {
  const tones = {
    default: "border-slate-200 bg-white",
    warning: "border-amber-200 bg-amber-50/60",
    danger: "border-red-200 bg-red-50/60",
    success: "border-emerald-200 bg-emerald-50/60",
  };
  return (
    <section className={`space-y-3 rounded-2xl border p-5 shadow-sm ${tones[tone]}`}>
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Verdict({ data }: { data: CriteriaSetCandidate }) {
  if (data.nothingToPublish) {
    return (
      <Panel title="Không có gì để áp dụng" tone="success">
        <p className="text-sm text-slate-600">Bản nháp trùng với phiên bản {data.baseVersion} đang áp dụng.</p>
      </Panel>
    );
  }
  const blockers = [
    data.problems.length ? `${data.problems.length} lỗi trong bộ tiêu chí` : "",
    data.unverifiedRefs.length ? `${data.unverifiedRefs.length} điều luật chưa xác minh được` : "",
    data.testRun.required && !data.testRun.satisfied ? "chưa chạy thử câu lệnh AI đã sửa" : "",
  ].filter(Boolean);
  if (!blockers.length) {
    return (
      <Panel title="Sẵn sàng áp dụng" tone="success">
        <p className="flex items-center gap-2 text-sm text-emerald-800">
          <CheckCircle2 size={16} /> Bản nháp hợp lệ, mọi điều luật trích dẫn đều xác minh được
          {data.testRun.required ? " và đã chạy thử." : "."}
        </p>
      </Panel>
    );
  }
  return (
    <Panel title="Chưa thể áp dụng" tone="danger">
      <p className="flex items-center gap-2 text-sm text-red-800">
        <CircleAlert size={16} /> Cần xử lý: {blockers.join("; ")}.
      </p>
    </Panel>
  );
}

function promptFieldLabel(key: string) {
  const split = key.lastIndexOf(".");
  if (split < 0) return `trường ${key}`;
  const group = key.slice(0, split).replace(/^(clause|contract):/, "");
  return `trường ${key.slice(split + 1)} (nhóm ${group})`;
}

function problemUnit(problem: string, data: CriteriaSetCandidate) {
  return data.pendingUnits.find((unit) => problem.toLocaleLowerCase("vi").includes(unit.title.toLocaleLowerCase("vi")));
}

export function CriteriaSetPublish() {
  const { candidate, publish, published, canPublish } = useCriteriaSetPublish();
  const meta = useQuery({ queryKey: criteriaSetKeys.meta, queryFn: criteriaSetsApi.meta, staleTime: 5 * 60_000 });
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const data = candidate.data;

  return (
    <div className="space-y-5">
      <Button variant="ghost" asChild>
        <Link href={criteriaSetsPath}>
          <ArrowLeft size={16} /> Bộ tiêu chí rà soát
        </Link>
      </Button>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">Áp dụng phiên bản mới</p>
          <h1 className="mt-2 text-3xl font-bold">Kiểm tra bản nháp</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
            Hệ thống ghép bản nháp của mọi nhóm đang dùng thành phiên bản tiếp theo, kiểm tra quy tắc, xác minh từng điều
            luật trong kho pháp lý và so với phiên bản {data?.baseVersion ?? "đang áp dụng"}.
          </p>
        </div>
        <Button variant="outline" disabled={candidate.isFetching} onClick={() => void candidate.refetch()}>
          <RefreshCw size={16} className={candidate.isFetching ? "animate-spin" : ""} /> Kiểm tra lại
        </Button>
      </header>

      {published && (
        <Panel title={`Đã áp dụng phiên bản ${published.version}`} tone="success">
          <p className="text-sm text-slate-600">
            Lượt rà soát tạo từ bây giờ dùng phiên bản mới; các lượt đang chạy vẫn giữ phiên bản cũ.
          </p>
          <Button variant="outline" asChild>
            <Link href={criteriaSetReleasePath(published.id)}>Xem phiên bản {published.version}</Link>
          </Button>
        </Panel>
      )}

      {candidate.error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {candidate.error.message}
        </p>
      )}
      {!data ? (
        <p className="py-12 text-center text-slate-500">{candidate.isPending ? "Đang kiểm tra bản nháp và xác minh điều luật…" : ""}</p>
      ) : (
        <>
          <Verdict data={data} />

          <Panel title={`Thay đổi so với phiên bản ${data.baseVersion}`}>
            <ChangesSummary changes={data.changes} emptyText="Không có thay đổi." />
            {data.pendingUnits.length > 0 && (
              <p className="text-sm text-slate-500">
                Nhóm có thay đổi:{" "}
                {data.pendingUnits.map((unit, index) => (
                  <span key={unit.id}>
                    {index > 0 && ", "}
                    <Link className="text-blue-700 hover:underline" href={criteriaSetUnitPath(unit.id)}>
                      {unit.title}
                    </Link>
                  </span>
                ))}
              </p>
            )}
          </Panel>

          {data.problems.length > 0 && (
            <Panel title={`Lỗi cần sửa (${data.problems.length})`} tone="danger">
              <ul className="space-y-1.5 text-sm text-red-800">
                {data.problems.map((problem, index) => {
                  const unit = problemUnit(problem, data);
                  return (
                    <li key={index}>
                      {problem}
                      {unit && (
                        <Link className="ml-2 text-blue-700 hover:underline" href={criteriaSetUnitPath(unit.id)}>
                          Mở {unit.title}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          {data.unverifiedRefs.length > 0 && (
            <Panel title={`Điều luật chưa xác minh được (${data.unverifiedRefs.length})`} tone="warning">
              <p className="text-sm text-slate-600">
                Sửa văn bản, số điều hoặc câu neo trong bản nháp, hoặc nạp văn bản còn thiếu vào kho pháp lý.
              </p>
              <UnverifiedRefsTable refs={data.unverifiedRefs} meta={meta.data} />
            </Panel>
          )}

          <Panel
            title="Chạy thử"
            tone={data.testRun.required ? (data.testRun.satisfied ? "success" : "warning") : "default"}
          >
            {data.testRun.required ? (
              <>
                <p className="text-sm text-slate-600">
                  Bản nháp sửa câu lệnh AI của:{" "}
                  {[
                    ...data.testRun.promptChanges.fields.map(promptFieldLabel),
                    ...data.testRun.promptChanges.facts.map((fact) => `điều kiện ${fact}`),
                  ].join(", ")}
                  .{" "}
                  {data.testRun.satisfied
                    ? "Đã có lần chạy thử với đúng các câu lệnh này."
                    : "Cần chạy thử trên một hợp đồng mẫu trước khi áp dụng."}
                </p>
                <Button variant="outline" asChild>
                  <Link href={data.testRun.testRunId ? criteriaSetTestRunPath(data.testRun.testRunId) : criteriaSetTestRunsPath}>
                    <FlaskConical size={16} /> {data.testRun.testRunId ? "Xem lần chạy thử" : "Chạy thử ngay"}
                  </Link>
                </Button>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                Không bắt buộc vì câu lệnh AI không đổi. Vẫn có thể{" "}
                <Link className="text-blue-700 hover:underline" href={criteriaSetTestRunsPath}>
                  chạy thử
                </Link>{" "}
                để xem tác động của tiêu chí mới.
              </p>
            )}
          </Panel>

          <Panel title="Áp dụng">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Ghi chú phiên bản</span>
              <textarea
                rows={2}
                maxLength={1000}
                className={criteriaSetInputClass}
                placeholder="vd. Thêm tiêu chí thử việc tối đa 30 ngày"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>
            {publish.error && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {publish.error.message}
              </p>
            )}
            <Button disabled={!canPublish || publish.isPending} onClick={() => setConfirming(true)}>
              <Rocket size={16} /> Áp dụng phiên bản mới
            </Button>
          </Panel>
        </>
      )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Áp dụng phiên bản mới?</DialogTitle>
            <DialogDescription>
              Phiên bản {data?.baseVersion} sẽ được thay. Lượt rà soát tạo từ bây giờ dùng phiên bản mới; có thể quay lại
              phiên bản cũ trong lịch sử phiên bản.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Huỷ
            </Button>
            <Button
              disabled={publish.isPending}
              onClick={() => {
                setConfirming(false);
                publish.mutate(notes, { onSuccess: () => setNotes("") });
              }}
            >
              {publish.isPending ? "Đang áp dụng…" : "Áp dụng"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
