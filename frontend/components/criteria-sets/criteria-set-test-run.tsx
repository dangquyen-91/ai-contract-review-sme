"use client";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, CircleAlert, Loader2, RotateCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCriteriaSetTestRun } from "@/hooks/criteria-sets/use-criteria-set-test-runs";
import { useIndustryOptions } from "@/hooks/organizations/use-industry-options";
import {
  outcomeLabels,
  outcomeTones,
  criteriaSetPublishPath,
  criteriaSetTestRunsPath,
  testRunStageLabels,
  testRunStatusLabels,
  testRunStatusVariant,
} from "@/config/criteria-sets";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { CheckOutcome, CriteriaSetTestRun, TestRunCoverage, TestRunStage } from "@/types/criteria-sets";

type Result = NonNullable<CriteriaSetTestRun["result"]>;
type CheckDifference = Result["differences"]["checks"][number];
type FactDifference = Result["differences"]["facts"][number];

const STAGES: TestRunStage[] = ["extracting", "segmenting", "collecting_evidence", "evaluating_candidate", "evaluating_active"];

const factValueLabel = (value: boolean | "unknown" | null) =>
  value === null ? "Không hỏi" : value === "unknown" ? "Chưa rõ" : value ? "Đúng" : "Sai";

function Outcome({ value }: { value: CheckOutcome | null }) {
  if (!value) return <span className="text-xs text-slate-400">Không có</span>;
  return <span className={`rounded-full px-2 py-0.5 text-xs ${outcomeTones[value]}`}>{outcomeLabels[value]}</span>;
}

function Progress({ run }: { run: CriteriaSetTestRun }) {
  const current = run.stage ? STAGES.indexOf(run.stage) : -1;
  return (
    <section className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-5">
      <p className="flex items-center gap-2 text-sm font-medium text-blue-800">
        <Loader2 size={16} className="animate-spin" />
        {run.stage ? testRunStageLabels[run.stage] : "Đang chờ đến lượt"}… Trang tự cập nhật.
      </p>
      {run.error && <p className="text-sm text-amber-800">{run.error}</p>}
      <ol className="flex flex-wrap gap-2 text-xs">
        {STAGES.map((stage, index) => (
          <li
            key={stage}
            className={`rounded-full px-3 py-1 ${
              index === current ? "bg-blue-600 text-white" : index < current ? "bg-blue-100 text-blue-800" : "bg-white text-slate-500"
            }`}
          >
            {testRunStageLabels[stage]}
          </li>
        ))}
      </ol>
    </section>
  );
}

function CoverageTable({ candidate, active, version }: { candidate: TestRunCoverage; active: TestRunCoverage; version: string }) {
  const rows: { key: keyof TestRunCoverage; label: string }[] = [
    { key: "checks", label: "Tiêu chí được chấm" },
    { key: "passed", label: outcomeLabels.passed },
    { key: "failed", label: outcomeLabels.failed },
    { key: "unverified", label: outcomeLabels.unverified },
    { key: "notChecked", label: outcomeLabels.not_checked },
    { key: "notApplicable", label: outcomeLabels.not_applicable },
  ];
  return (
    <table className="w-full max-w-xl text-sm">
      <thead className="text-xs uppercase tracking-wide text-slate-500">
        <tr>
          <th className="py-2 text-left"></th>
          <th className="py-2 text-right">Bản nháp</th>
          <th className="py-2 text-right">Phiên bản {version}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const next = candidate[row.key] as number;
          const current = active[row.key] as number;
          return (
            <tr key={row.key} className="border-t border-slate-100">
              <td className="py-1.5">{row.label}</td>
              <td className={`py-1.5 text-right font-medium ${next !== current ? "text-blue-700" : ""}`}>{next}</td>
              <td className="py-1.5 text-right">{current}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CheckDifferences({ items, version }: { items: CheckDifference[]; version: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="py-2 text-left">Tiêu chí</th>
            <th className="py-2 text-left">Phiên bản {version}</th>
            <th className="py-2 text-left">Bản nháp</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.code} className="border-t border-slate-100 align-top">
              <td className="py-2 pr-3">
                <code className="mr-2 font-mono text-xs font-semibold">{item.code}</code>
                {item.title}
              </td>
              <td className="py-2 pr-3">
                <Outcome value={item.active} />
              </td>
              <td className="py-2">
                <Outcome value={item.candidate} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FactDifferences({ items }: { items: FactDifference[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {items.map((item) => (
        <li key={item.code}>
          {item.label}: {factValueLabel(item.active)} → <strong>{factValueLabel(item.candidate)}</strong>
        </li>
      ))}
    </ul>
  );
}

function Differences({ result, version }: { result: Result; version: string }) {
  const draftChecks = result.differences.checks.filter((item) => item.cause === "draft_change");
  const noiseChecks = result.differences.checks.filter((item) => item.cause === "ai_variance");
  const draftFacts = result.differences.facts.filter((item) => item.cause === "draft_change");
  const noiseFacts = result.differences.facts.filter((item) => item.cause === "ai_variance");
  const shared = result.evidenceMode === "shared";
  return (
    <>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold">Khác biệt do bản nháp ({draftChecks.length + draftFacts.length})</h2>
        <p className="text-sm text-slate-500">
          {shared
            ? "Bản nháp chỉ đổi tiêu chí nên AI đọc hợp đồng một lần và hai bên được chấm trên cùng thông tin; mọi khác biệt dưới đây đều do thay đổi của bạn."
            : "Bản nháp đổi câu lệnh AI nên mỗi bên tự đọc hợp đồng. Các tiêu chí dùng trường hoặc điều kiện đã sửa được xếp vào đây."}
        </p>
        {draftChecks.length ? (
          <CheckDifferences items={draftChecks} version={version} />
        ) : (
          <p className="text-sm text-slate-500">Không có tiêu chí nào đổi kết quả do bản nháp.</p>
        )}
        {draftFacts.length > 0 && <FactDifferences items={draftFacts} />}
      </section>
      {noiseChecks.length + noiseFacts.length > 0 && (
        <details className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
          <summary className="cursor-pointer text-sm font-semibold text-amber-900">
            Khác biệt do AI đọc lại hợp đồng ({noiseChecks.length + noiseFacts.length}) – không do thay đổi của bạn
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-sm text-amber-900">
              Hai lần đọc độc lập của AI có thể cho kết quả hơi khác nhau dù tiêu chí không đổi. Nếu một khác biệt lặp lại qua nhiều
              lần chạy, hãy xem lại câu lệnh của trường liên quan.
            </p>
            {noiseChecks.length > 0 && <CheckDifferences items={noiseChecks} version={version} />}
            {noiseFacts.length > 0 && <FactDifferences items={noiseFacts} />}
          </div>
        </details>
      )}
    </>
  );
}

function AllResults({ result }: { result: Result }) {
  const activeByCode = new Map(result.active.results.map((item) => [item.code, item]));
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <summary className="cursor-pointer text-sm font-semibold">Kết quả từng tiêu chí của bản nháp ({result.candidate.results.length})</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2 text-left">Tiêu chí</th>
              <th className="py-2 text-left">Bản nháp</th>
              <th className="py-2 text-left">Đang áp dụng</th>
              <th className="py-2 text-left">AI đọc được</th>
            </tr>
          </thead>
          <tbody>
            {result.candidate.results.map((item) => (
              <tr key={item.code} className="border-t border-slate-100 align-top">
                <td className="py-2 pr-3">
                  <code className="mr-2 font-mono text-xs font-semibold">{item.code}</code>
                  {item.title}
                  {item.reason && <p className="mt-1 text-xs text-slate-500">{item.reason}</p>}
                </td>
                <td className="py-2 pr-3">
                  <Outcome value={item.outcome} />
                </td>
                <td className="py-2 pr-3">
                  <Outcome value={activeByCode.get(item.code)?.outcome ?? null} />
                </td>
                <td className="py-2 text-xs text-slate-600">
                  {item.evidence.length
                    ? item.evidence.map((evidence) => (
                        <p key={evidence.key}>
                          <span className="font-medium">{evidence.label}:</span>{" "}
                          {evidence.state === "absent" ? "không có" : evidence.quote ? `“${evidence.quote}”` : String(evidence.value ?? "")}
                        </p>
                      ))
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Freshness({ run }: { run: CriteriaSetTestRun }) {
  const notes = [
    run.matchesCurrentPrompts
      ? { ok: true, text: "Dùng đúng câu lệnh AI của bản nháp hiện tại; đủ điều kiện để áp dụng." }
      : { ok: false, text: "Câu lệnh AI trong bản nháp đã đổi sau lần chạy này; cần chạy thử lại trước khi áp dụng." },
    ...(run.matchesCurrentDraft ? [] : [{ ok: false, text: "Bản nháp đã thay đổi sau lần chạy này." }]),
    ...(run.baseIsActive ? [] : [{ ok: false, text: `Phiên bản ${run.baseVersion} không còn là phiên bản đang áp dụng.` }]),
  ];
  return (
    <ul className="space-y-1 text-sm">
      {notes.map((note) => (
        <li key={note.text} className={`flex items-center gap-2 ${note.ok ? "text-emerald-700" : "text-amber-800"}`}>
          {note.ok ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
          {note.text}
        </li>
      ))}
    </ul>
  );
}

export function CriteriaSetTestRunDetail({ id }: { id: string }) {
  const { meta, run, rerun } = useCriteriaSetTestRun(id);
  const data = run.data;
  const contractName = meta.data?.contractTypes.find((type) => type.code === data?.contractType);
  const partyName = contractName?.parties.find((party) => party.code === data?.ourParty)?.name;
  const industries = useIndustryOptions();
  const industryName = data?.industry ? industries.find((item) => item.code === data.industry)?.name ?? data.industry : null;

  return (
    <div className="space-y-5">
      <Button variant="ghost" asChild>
        <Link href={criteriaSetTestRunsPath}>
          <ArrowLeft size={16} /> Lần chạy thử
        </Link>
      </Button>
      {run.error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {run.error.message}
        </p>
      )}
      {!data ? (
        <p className="py-12 text-center text-slate-500">{run.isPending ? "Đang tải…" : ""}</p>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">Lần chạy thử</p>
              <h1 className="mt-2 break-words text-2xl font-bold">{data.fileName}</h1>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                <Badge variant={testRunStatusVariant[data.status]}>{testRunStatusLabels[data.status]}</Badge>
                {contractName?.name ?? data.contractType}
                {partyName ? ` · người dùng là ${partyName}` : ""}
                {industryName ? ` · ngành ${industryName}` : ""} · so với phiên bản {data.baseVersion} ·{" "}
                {formatVietnamDateTime(data.createdAt)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(data.status === "completed" || (data.status === "failed" && data.canReuseText)) && (
                <Button variant="outline" disabled={rerun.isPending} onClick={() => rerun.mutate()}>
                  <RotateCw size={16} /> Chạy lại với văn bản này
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link href={criteriaSetPublishPath}>Kiểm tra &amp; áp dụng</Link>
              </Button>
            </div>
          </header>
          {rerun.error && <p className="text-sm text-red-700">{rerun.error.message}</p>}

          {(data.status === "queued" || data.status === "running") && <Progress run={data} />}
          {data.status === "failed" && (
            <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
              Chạy thử thất bại: {data.error}
            </p>
          )}
          {data.status === "completed" && data.result && (
            <>
              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <Freshness run={data} />
                <p className="text-sm text-slate-500">
                  {data.result.clauses.length} điều khoản ·{" "}
                  {data.result.evidenceMode === "shared" ? "AI đọc hợp đồng một lần cho cả hai bên" : "AI đọc hợp đồng riêng cho từng bên"}
                </p>
                <CoverageTable candidate={data.result.candidate.coverage} active={data.result.active.coverage} version={data.baseVersion} />
              </section>
              <Differences result={data.result} version={data.baseVersion} />
              <AllResults result={data.result} />
            </>
          )}
        </>
      )}
    </div>
  );
}
