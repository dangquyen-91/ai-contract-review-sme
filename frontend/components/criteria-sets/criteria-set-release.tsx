"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCriteriaSetRelease } from "@/hooks/criteria-sets/use-criteria-set-releases";
import { isApiClientError } from "@/lib/api/client";
import { criteriaSetCatalogUrl, criteriaSetsApi } from "@/lib/api/criteria-sets";
import { criteriaSetKeys } from "@/lib/query-keys/criteria-sets";
import { criteriaSetReleasesPath, verificationTriggerLabels } from "@/config/criteria-sets";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { CriteriaSetMeta, UnverifiedRef } from "@/types/criteria-sets";
import { ChangesSummary } from "./changes-summary";
import { ReleaseStatusBadge } from "./criteria-set-releases";
import { UnverifiedRefsTable } from "./unverified-refs";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

function ActivateError({ error, meta }: { error: Error; meta?: CriteriaSetMeta }) {
  const errorMeta = isApiClientError(error) ? error.meta : undefined;
  const problems = (errorMeta?.problems as string[] | undefined) ?? [];
  const refs = (errorMeta?.unverifiedRefs as UnverifiedRef[] | undefined) ?? [];
  return (
    <div role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <p>{error.message}</p>
      {problems.length > 0 && (
        <ul className="list-disc space-y-1 pl-5">
          {problems.map((problem, index) => (
            <li key={index}>{problem}</li>
          ))}
        </ul>
      )}
      {refs.length > 0 && <UnverifiedRefsTable refs={refs} meta={meta} />}
    </div>
  );
}

export function CriteriaSetReleaseDetail({ id }: { id: string }) {
  const { release, activate } = useCriteriaSetRelease(id);
  const meta = useQuery({ queryKey: criteriaSetKeys.meta, queryFn: criteriaSetsApi.meta, staleTime: 5 * 60_000 });
  const [confirming, setConfirming] = useState(false);
  const data = release.data;

  return (
    <div className="space-y-5">
      <Button variant="ghost" asChild>
        <Link href={criteriaSetReleasesPath}>
          <ArrowLeft size={16} /> Phiên bản bộ tiêu chí
        </Link>
      </Button>
      {release.error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {release.error.message}
        </p>
      )}
      {!data ? (
        <p className="py-12 text-center text-slate-500">{release.isPending ? "Đang tải…" : ""}</p>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">Phiên bản bộ tiêu chí</p>
              <h1 className="mt-2 flex flex-wrap items-center gap-3 text-2xl font-bold">
                {data.version} <ReleaseStatusBadge release={data} />
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Áp dụng {formatVietnamDateTime(data.publishedAt)}
                {data.publishedBy ? "" : " · khởi tạo từ dữ liệu có sẵn của hệ thống"}
              </p>
              {data.notes && <p className="mt-2 max-w-2xl text-sm text-slate-700">{data.notes}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <a href={criteriaSetCatalogUrl(data.id)} download={`criteria-set-catalog-${data.version}.md`}>
                  <Download size={16} /> Tải danh mục tiêu chí
                </a>
              </Button>
              {data.status !== "active" && (
                <Button disabled={activate.isPending} onClick={() => setConfirming(true)}>
                  <History size={16} /> Áp dụng lại phiên bản này
                </Button>
              )}
            </div>
          </header>

          {activate.error && <ActivateError error={activate.error} meta={meta.data} />}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Tiêu chí đang dùng" value={`${data.stats.approvedChecks}/${data.stats.checks}`} />
            <Stat label="Nhóm theo loại hợp đồng" value={data.stats.contractCriteriaSets} />
            <Stat label="Nhóm theo loại điều khoản" value={data.stats.clauseCriteriaSets} />
            <Stat label="Điều kiện áp dụng" value={data.stats.facts} />
          </div>

          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold">Điều luật trích dẫn</h2>
            {data.verification ? (
              <p className={`text-sm ${data.verification.unverifiedRefs ? "text-amber-800" : "text-slate-600"}`}>
                {data.verification.verifiedLegalRefs}/{data.verification.legalRefs} điều luật xác minh được trong kho pháp lý
                {data.verification.unverifiedRefs ? `; ${data.verification.unverifiedRefs} cần xem lại` : ""}. Kiểm tra lúc{" "}
                {formatVietnamDateTime(data.verification.checkedAt)} ·{" "}
                {verificationTriggerLabels[data.verification.trigger] ?? data.verification.trigger}.
              </p>
            ) : (
              <p className="text-sm text-slate-500">Chưa có kết quả xác minh.</p>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold">
              {data.previousVersion ? `Thay đổi so với phiên bản ${data.previousVersion}` : "Nội dung phiên bản đầu tiên"}
            </h2>
            <ChangesSummary
              changes={data.changes}
              emptyText={data.previousVersion ? "Không khác phiên bản trước." : "Phiên bản đầu tiên."}
            />
          </section>
        </>
      )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Áp dụng lại phiên bản {data?.version}?</DialogTitle>
            <DialogDescription>
              Hệ thống kiểm tra lại phiên bản này với kho pháp lý hiện tại rồi áp dụng. Lượt rà soát tạo từ bây giờ dùng phiên bản{" "}
              {data?.version}. Bản nháp không thay đổi: các nhóm đã sửa sau phiên bản này sẽ hiện là có thay đổi chưa áp dụng.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Huỷ
            </Button>
            <Button
              disabled={activate.isPending}
              onClick={() => {
                setConfirming(false);
                activate.mutate();
              }}
            >
              {activate.isPending ? "Đang áp dụng…" : "Áp dụng lại"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
