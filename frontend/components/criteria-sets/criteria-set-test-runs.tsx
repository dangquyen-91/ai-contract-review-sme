"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCriteriaSetTestRuns } from "@/hooks/criteria-sets/use-criteria-set-test-runs";
import { useIndustryOptions } from "@/hooks/organizations/use-industry-options";
import {
  criteriaSetsPath,
  criteriaSetTestRunPath,
  testRunStageLabels,
  testRunStatusLabels,
  testRunStatusVariant,
} from "@/config/criteria-sets";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { CriteriaSetTestRunSummary } from "@/types/criteria-sets";
import { FormRow, SelectInput } from "./editor/editor-controls";

const ACCEPTED = ".pdf,.docx,.png,.jpg,.jpeg";

function RunRow({ run, contractName, industryName }: { run: CriteriaSetTestRunSummary; contractName: string; industryName?: string }) {
  return (
    <Link
      href={criteriaSetTestRunPath(run.id)}
      className="grid gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 transition hover:border-blue-300 hover:bg-blue-50/40 md:grid-cols-[2fr_1fr_1.4fr_auto] md:items-center"
    >
      <div className="min-w-0">
        <p className="truncate font-medium">{run.fileName}</p>
        <p className="text-xs text-slate-500">
          {contractName}
          {industryName ? ` · ngành ${industryName}` : ""} · so với {run.baseVersion} · {formatVietnamDateTime(run.createdAt)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={testRunStatusVariant[run.status]}>{testRunStatusLabels[run.status]}</Badge>
        {run.stage && <span className="text-xs text-slate-500">{testRunStageLabels[run.stage]}</span>}
      </div>
      <p className="text-xs text-slate-600">
        {run.summary
          ? `${run.summary.draftChangeDifferences ?? run.summary.checkDifferences} khác biệt do bản nháp` +
            (run.summary.aiVarianceDifferences ? ` · ${run.summary.aiVarianceDifferences} do AI đọc lại` : "") +
            (run.summary.evidenceMode === "shared" ? " · đọc chung một lần" : "")
          : run.error ?? "Chưa có kết quả"}
      </p>
      <ArrowRight size={16} className="hidden text-slate-400 md:block" />
    </Link>
  );
}

export function CriteriaSetTestRuns() {
  const { meta, runs, start } = useCriteriaSetTestRuns();
  const [mode, setMode] = useState<"file" | "reuse">("file");
  const [file, setFile] = useState<File | null>(null);
  const [sourceRunId, setSourceRunId] = useState("");
  const [contractType, setContractType] = useState("");
  const [ourParty, setOurParty] = useState("");
  const [industry, setIndustry] = useState("");
  const industries = useIndustryOptions();
  const industryName = (code?: string | null) => (code ? industries.find((item) => item.code === code)?.name ?? code : undefined);
  const contractTypes = meta.data?.contractTypes ?? [];
  const parties = contractTypes.find((type) => type.code === contractType)?.parties ?? [];
  const reusable = (runs.data ?? []).filter((run) => run.status === "completed");
  const nameOf = (code: string) => contractTypes.find((type) => type.code === code)?.name ?? code;
  const ready = Boolean(contractType && (mode === "file" ? file : sourceRunId));

  return (
    <div className="space-y-6">
      <Button variant="ghost" asChild>
        <Link href={criteriaSetsPath}>
          <ArrowLeft size={16} /> Bộ tiêu chí rà soát
        </Link>
      </Button>
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">Chạy thử bản nháp</p>
        <h1 className="mt-2 text-3xl font-bold">Chạy thử trên hợp đồng mẫu</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
          Chấm cùng một hợp đồng bằng bản nháp và bằng phiên bản đang áp dụng để xem tiêu chí nào đổi kết quả. Không trừ
          lượt rà soát, không tạo hợp đồng; nội dung hợp đồng được mã hoá và tự xoá sau 7 ngày. Tối đa 20 lần mỗi ngày.
        </p>
      </header>

      <form
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          start.mutate({
            contractType,
            ourParty: ourParty || undefined,
            industry: industry || undefined,
            ...(mode === "file" ? { file: file ?? undefined } : { sourceRunId }),
          });
        }}
      >
        <div role="radiogroup" aria-label="Nguồn hợp đồng" className="flex flex-wrap gap-2">
          {[
            { value: "file" as const, label: "Tải hợp đồng mẫu" },
            { value: "reuse" as const, label: `Dùng lại văn bản lần chạy trước (${reusable.length})` },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={mode === option.value}
              disabled={option.value === "reuse" && !reusable.length}
              onClick={() => setMode(option.value)}
              className={`rounded-full border px-4 py-1.5 text-sm ${
                mode === option.value ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600"
              } disabled:opacity-50`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {mode === "file" ? (
          <FormRow label="Tệp hợp đồng" hint="PDF, DOCX, PNG hoặc JPG, tối đa 20 MB.">
            <input
              type="file"
              accept={ACCEPTED}
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-blue-700"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </FormRow>
        ) : (
          <FormRow label="Lần chạy thử" hint="Cùng loại hợp đồng thì dùng lại cả điều khoản đã tách, nên nhanh và ổn định hơn.">
            <SelectInput
              value={sourceRunId}
              placeholder="Chọn lần chạy thử"
              options={reusable.map((run) => ({ value: run.id, label: `${run.fileName} · ${nameOf(run.contractType)} · ${formatVietnamDateTime(run.createdAt)}` }))}
              onChange={(value) => {
                setSourceRunId(value);
                const source = reusable.find((run) => run.id === value);
                if (source) {
                  setContractType(source.contractType);
                  setOurParty(source.ourParty ?? "");
                  setIndustry(source.industry ?? "");
                }
              }}
            />
          </FormRow>
        )}

        <div className="grid gap-3 md:grid-cols-3">
          <FormRow label="Loại hợp đồng">
            <SelectInput
              value={contractType}
              placeholder="Chọn loại hợp đồng"
              options={contractTypes.map((type) => ({ value: type.code, label: type.name }))}
              onChange={(value) => {
                setContractType(value);
                setOurParty("");
              }}
            />
          </FormRow>
          <FormRow label="Người dùng là bên" hint="Không bắt buộc; một số tiêu chí chỉ chấm khi biết bên của người dùng.">
            <SelectInput
              value={ourParty}
              placeholder="Không chọn"
              disabled={!parties.length}
              options={parties.map((party) => ({ value: party.code, label: party.name }))}
              onChange={setOurParty}
            />
          </FormRow>
          <FormRow label="Ngành" hint="Không bắt buộc; chọn ngành để chấm cả các tiêu chí riêng của ngành đó.">
            <SelectInput
              value={industry}
              placeholder="Không chọn"
              options={industries.map((item) => ({ value: item.code, label: item.name }))}
              onChange={setIndustry}
            />
          </FormRow>
        </div>

        {start.error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {start.error.message}
          </p>
        )}
        <Button type="submit" disabled={!ready || start.isPending}>
          <FlaskConical size={16} /> {start.isPending ? "Đang gửi…" : "Bắt đầu chạy thử"}
        </Button>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Lần chạy thử gần đây</h2>
        {runs.error && <p className="text-sm text-red-700">{runs.error.message}</p>}
        {runs.isPending ? (
          <p className="py-8 text-center text-slate-500">Đang tải…</p>
        ) : runs.data?.length ? (
          <div className="space-y-2">
            {runs.data.map((run) => (
              <RunRow key={run.id} run={run} contractName={nameOf(run.contractType)} industryName={industryName(run.industry)} />
            ))}
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-slate-500">Chưa có lần chạy thử nào.</p>
        )}
      </section>
    </div>
  );
}
