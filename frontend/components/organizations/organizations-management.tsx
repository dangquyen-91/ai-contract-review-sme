"use client";

import { useEffect, useState } from "react";
import { Briefcase, Building2, CalendarDays, Check, Clock, Copy, Hash, MapPin, RefreshCw, Search, ShieldCheck, ShieldQuestion, X, type LucideIcon } from "lucide-react";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { useOrganizationsList } from "@/hooks/organizations/use-organizations";
import { usePaginationPage } from "@/hooks/shared/use-pagination-page";
import type { Organization, OrganizationVerificationStatus } from "@/types/organization";
import { verificationStatuses } from "@/lib/organizations/verification";
import { VerificationBadge } from "./verification-badge";
import { ReleaseTaxCode } from "./release-tax-code";
import { OrganizationVerificationReview } from "./organization-verification-review";
import { useIndustryOptions } from "@/hooks/organizations/use-industry-options";
import { NativeSelect } from "@/components/ui/native-select";
import { ListPagination } from "@/components/management/list-pagination";
import styles from "@/styles/user_management/user-management.module.css";

const countOf = (query: { data?: { total: number }; isError: boolean }) =>
  query.data ? query.data.total.toLocaleString("vi-VN") : query.isError ? "—" : "";

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

/** Up to two initials, e.g. "Công ty TNHH Tài Coca" → "TC" (legal prefixes skipped). */
function initials(name: string) {
  const words = name.replace(/^(công ty|cty|tnhh|cổ phần|cp)\s+/gi, "").replace(/\b(tnhh|cổ phần|cp)\b/gi, "").trim().split(/\s+/).filter(Boolean);
  const picked = [words[0], words[words.length - 1]];
  return (words.length > 1 ? picked.map((word) => word[0]).join("") : (words[0] ?? "").slice(0, 2)).toUpperCase() || "?";
}

function OrganizationAvatar({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-xl bg-[#eef4ff] font-semibold text-[#2864dc] ring-1 ring-inset ring-[#dce7fa] ${large ? "size-12 text-base" : "size-9 text-xs"}`}
    >
      {initials(name)}
    </span>
  );
}

function IndustryBadge({ label }: { label: string | null }) {
  if (!label) return <span className="text-slate-400">—</span>;
  return <span className="inline-flex max-w-full truncate rounded-md bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">{label}</span>;
}

function Detail({ icon: Icon, label, children, wide = false }: { icon: LucideIcon; label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`flex gap-3 rounded-xl border border-[#eef2f7] bg-[#fafbfd] p-3.5 ${wide ? "sm:col-span-2" : ""}`}>
      <Icon className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-xs text-slate-500">{label}</dt>
        <dd className="mt-1 break-words text-sm font-medium text-slate-900">{children}</dd>
      </div>
    </div>
  );
}

function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <span className="flex items-center gap-1.5">
      <span className="truncate font-mono text-xs">{id}</span>
      <Button type="button" variant="ghost" size="icon-xs" aria-label={copied ? "Đã sao chép mã tổ chức" : "Sao chép mã tổ chức"} title="Sao chép" onClick={() => void copy()}>
        {copied ? <Check className="text-emerald-600" aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </Button>
    </span>
  );
}

export function OrganizationsManagement() {
  const [page, setPage] = usePaginationPage();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [industry, setIndustry] = useState("");
  const [verification, setVerification] = useState<OrganizationVerificationStatus | "">("");
  const list = useOrganizationsList(page, 20, { search, industry, ...(verification ? { verification } : {}) });
  const pending = useOrganizationsList(1, 1, { verification: "pending" });
  const allOrganizations = useOrganizationsList(1);
  const verified = useOrganizationsList(1, 1, { verification: "verified" });
  const unverified = useOrganizationsList(1, 1, { verification: "unverified" });
  const industries = useIndustryOptions();
  const [selected, setSelected] = useState<Organization | null>(null);
  const hasFilters = Boolean(search || industry || verification);
  const clearFilters = () => { setSearchInput(""); setSearch(""); setIndustry(""); setVerification(""); void setPage(1); };
  const industryLabel = (code: string) => industries.find((option) => option.code === code)?.name ?? code;
  /** A summary card shows its organizations in the table, replacing any other filter. */
  const showVerification = (status: OrganizationVerificationStatus | "") => {
    setSearchInput("");
    setSearch("");
    setIndustry("");
    setVerification(status);
    void setPage(1);
  };

  useEffect(() => {
    if (list.data && page > list.data.totalPages) void setPage(list.data.totalPages);
  }, [list.data, page, setPage]);

  return (
    <section className={styles.workspace} aria-label="Danh sách tổ chức">
      <StatGrid label="Tổng quan tổ chức" className="mb-6">
        <StatCard
          label="Tổng tổ chức"
          value={countOf(allOrganizations)}
          pending={allOrganizations.isPending}
          hint="Đang sử dụng LawScan"
          icon={Building2}
          tone="blue"
          onClick={() => showVerification("")}
        />
        <StatCard
          label="Đã xác thực"
          value={countOf(verified)}
          pending={verified.isPending}
          hint="Giấy phép kinh doanh đã được duyệt"
          icon={ShieldCheck}
          tone="emerald"
          onClick={() => showVerification("verified")}
        />
        <StatCard
          label="Chờ duyệt"
          value={countOf(pending)}
          pending={pending.isPending}
          hint="Giấy phép đang chờ bạn xem xét"
          icon={Clock}
          tone="amber"
          alert={(pending.data?.total ?? 0) > 0}
          onClick={() => showVerification("pending")}
        />
        <StatCard
          label="Chưa xác thực"
          value={countOf(unverified)}
          pending={unverified.isPending}
          hint="Chưa gửi giấy phép kinh doanh"
          icon={ShieldQuestion}
          tone="slate"
          onClick={() => showVerification("unverified")}
        />
      </StatGrid>
      <header className={styles.heading}>
        <div className={styles.headingCopy}>
          <span className={styles.headingIcon}><Building2 size={20} aria-hidden="true" /></span>
          <div>
            <h2>Danh sách tổ chức <span className={styles.count}>{allOrganizations.data ? allOrganizations.data.total.toLocaleString("vi-VN") : "—"}</span></h2>
            <p>Quản lý thông tin và duyệt giấy phép kinh doanh của tổ chức.</p>
          </div>
        </div>
      </header>
      <div className={styles.panel}>
        <form className={styles.toolbar} onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); void setPage(1); }}>
          <div className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <Input aria-label="Tìm theo tên hoặc mã số thuế" placeholder="Tìm theo tên hoặc mã số thuế…" maxLength={100} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
            <Button type="submit" size="sm" variant="ghost" className={styles.searchButton}>Tìm kiếm</Button>
          </div>
          <div className={styles.filters}>
            <NativeSelect aria-label="Lọc ngành nghề" value={industry} onChange={(event) => { setIndustry(event.target.value); void setPage(1); }}>
              <option value="">Tất cả ngành nghề</option>
              {industries.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
            </NativeSelect>
            <NativeSelect aria-label="Lọc trạng thái xác thực" value={verification} onChange={(event) => { setVerification(event.target.value as OrganizationVerificationStatus | ""); void setPage(1); }}>
              <option value="">Tất cả xác thực</option>
              {Object.entries(verificationStatuses).map(([status, { label }]) => <option key={status} value={status}>{label}{status === "pending" && pending.data ? ` (${pending.data.total})` : ""}</option>)}
            </NativeSelect>
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Tải lại danh sách" title="Tải lại danh sách" className={styles.refresh} disabled={list.isFetching || allOrganizations.isFetching} onClick={() => { void list.refetch(); void allOrganizations.refetch(); void pending.refetch(); void verified.refetch(); void unverified.refetch(); }}><RefreshCw className={list.isFetching || allOrganizations.isFetching ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden="true" /></Button>
          </div>
        </form>
        {hasFilters && <div className={styles.filterSummary}><span>Đang lọc{search ? `: “${search}”` : ""}{industry ? ` · ${industryLabel(industry)}` : ""}{verification ? ` · ${verificationStatuses[verification].label}` : ""}</span><Button size="xs" variant="ghost" onClick={clearFilters}><X aria-hidden="true" />Xóa bộ lọc</Button></div>}
        {list.isPending ? (
          <p role="status" className="px-6 py-12 text-center text-sm text-slate-500">Đang tải danh sách tổ chức…</p>
        ) : list.isError ? (
          <div role="alert" className="grid justify-items-center gap-3 px-6 py-12 text-center text-sm">
            <p>{list.error.message}</p>
            <Button variant="outline" size="sm" onClick={() => void list.refetch()}>Thử lại</Button>
            {page > 1 && <Button variant="ghost" size="sm" onClick={() => void setPage(1)}>Về trang đầu</Button>}
          </div>
        ) : (
          <div aria-busy={list.isFetching}>
            <Table className="min-w-[960px]">
              <caption className="sr-only">Tên, mã số thuế, địa chỉ, ngành nghề, trạng thái xác thực và ngày tạo tổ chức</caption>
              <TableHeader>
                <TableRow>{["Tổ chức", "Mã số thuế", "Địa chỉ", "Ngành nghề", "Xác thực", "Ngày tạo", "Thao tác"].map((label) => <TableHead scope="col" key={label}>{label}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((organization) => (
                  <TableRow key={organization.id}>
                    <TableCell className="max-w-[240px]">
                      <span className="flex items-center gap-3">
                        <OrganizationAvatar name={organization.name} />
                        <span className="min-w-0 truncate font-medium text-slate-900" title={organization.name}>{organization.name}</span>
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">{organization.taxCode ?? <span className="font-sans text-slate-400">—</span>}</TableCell>
                    <TableCell className="max-w-[280px] whitespace-normal">
                      {organization.address ? <span className="line-clamp-2 text-slate-600" title={organization.address}>{organization.address}</span> : <span className="text-slate-400">—</span>}
                    </TableCell>
                    <TableCell className="max-w-[200px]"><IndustryBadge label={organization.industry ? industryLabel(organization.industry) : null} /></TableCell>
                    <TableCell><VerificationBadge status={organization.verification.status} /></TableCell>
                    <TableCell className="whitespace-nowrap text-slate-600">{formatDate(organization.createdAt)}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="sm" className="text-[#2864dc] hover:bg-[#f0f5ff]" aria-label={`Xem chi tiết ${organization.name}`} onClick={() => setSelected(organization)}>{organization.verification.status === "pending" ? "Xem và duyệt" : "Xem chi tiết"}</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {list.data.items.length === 0 && <div role="status" className={styles.empty}><h3>{hasFilters ? "Không tìm thấy tổ chức" : "Chưa có tổ chức nào."}</h3>{hasFilters && <><p>Thử từ khóa khác hoặc xóa bộ lọc để xem toàn bộ danh sách.</p><Button size="sm" variant="outline" onClick={clearFilters}>Xóa bộ lọc</Button></>}</div>}
            <ListPagination
              page={page}
              total={list.data.total}
              limit={list.data.limit}
              totalPages={list.data.totalPages}
              busy={list.isFetching}
              unit="tổ chức"
              label="Phân trang tổ chức"
              onPageChange={(next) => void setPage(next)}
            />
          </div>
        )}
      </div>
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <div className="flex items-center gap-3.5 pr-8">
            {selected && <OrganizationAvatar name={selected.name} large />}
            <div className="min-w-0">
              <DialogTitle className="truncate">{selected?.name ?? "Thông tin tổ chức"}</DialogTitle>
              <DialogDescription className="mt-1">
                {selected?.industry ? industryLabel(selected.industry) : "Chưa chọn ngành nghề"} · tạo ngày {selected ? formatDate(selected.createdAt) : "—"}
              </DialogDescription>
            </div>
          </div>
          {selected && (
            <dl className="mt-2 grid gap-3 sm:grid-cols-2">
              <Detail icon={Hash} label="Mã số thuế">
                {selected.taxCode ? <span className="font-mono tabular-nums">{selected.taxCode}</span> : <span className="font-normal text-slate-400">Chưa cập nhật</span>}
              </Detail>
              <Detail icon={Briefcase} label="Ngành nghề">
                {selected.industry ? industryLabel(selected.industry) : <span className="font-normal text-slate-400">Chưa chọn</span>}
              </Detail>
              <Detail icon={MapPin} label="Địa chỉ" wide>
                {selected.address ?? <span className="font-normal text-slate-400">Chưa cập nhật</span>}
              </Detail>
              <Detail icon={CalendarDays} label="Ngày tạo">{formatDate(selected.createdAt)}</Detail>
              <Detail icon={CalendarDays} label="Cập nhật lần cuối">{formatDate(selected.updatedAt)}</Detail>
              <Detail icon={Building2} label="Mã tổ chức" wide><CopyId id={selected.id} /></Detail>
            </dl>
          )}
          {selected && <OrganizationVerificationReview key={selected.id} organization={selected} onReviewed={setSelected} />}
          {selected && <ReleaseTaxCode key={`tax-${selected.id}`} organization={selected} onReleased={setSelected} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
