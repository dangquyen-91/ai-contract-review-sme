"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Archive, ArchiveRestore, RotateCcw, Save, Trash2, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialogProvider, useConfirm } from "@/components/ui/confirm-dialog";
import { useCriteriaSetUnitEditor } from "@/hooks/criteria-sets/use-criteria-set-unit-editor";
import { criteriaSetsPath, unitKindLabels } from "@/config/criteria-sets";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import { isClauseCriteriaSet, isContractCriteriaSet, isFactList, issuesUnder, publishedCodes } from "@/lib/criteria-sets/editor";
import type {
  ClauseCriteriaSetDefinition,
  ContractCriteriaSetDefinition,
  CriteriaSetIssue,
  CriteriaSetMeta,
  CriteriaSetUnit,
} from "@/types/criteria-sets";
import { ChecksEditor } from "./checks-editor";
import { IssueList } from "./editor-controls";
import { FactsEditor } from "./facts-editor";
import { FieldsEditor } from "./fields-editor";
import { GeneralEditor } from "./general-editor";
import { RequiredContentEditor } from "./required-content-editor";

type Tab = "general" | "fields" | "checks" | "requiredContent";

function countIssues(issues: CriteriaSetIssue[], prefix: string) {
  return issues.filter((issue) => issue.path.startsWith(`${prefix}.`)).length;
}

function CriteriaSetTabs({
  definition,
  unit,
  meta,
  issues,
  onChange,
}: {
  definition: ClauseCriteriaSetDefinition | ContractCriteriaSetDefinition;
  unit: CriteriaSetUnit;
  meta: CriteriaSetMeta;
  issues: CriteriaSetIssue[];
  onChange: (definition: ClauseCriteriaSetDefinition | ContractCriteriaSetDefinition) => void;
}) {
  const [tab, setTab] = useState<Tab>("checks");
  const contract = isContractCriteriaSet(definition);
  const tabs: { key: Tab; label: string; issues: number }[] = [
    { key: "general", label: "Thông tin chung", issues: issues.filter((issue) => !/^(checks|fields|requiredContent)\./.test(issue.path)).length },
    { key: "fields", label: `Trường trích xuất (${definition.fields.length})`, issues: countIssues(issues, "fields") },
    { key: "checks", label: `Tiêu chí (${definition.checks.length})`, issues: countIssues(issues, "checks") },
    ...(contract
      ? [{ key: "requiredContent" as const, label: `Nội dung bắt buộc (${definition.requiredContent.length})`, issues: countIssues(issues, "requiredContent") }]
      : []),
  ];
  const unitClauseTypes = isClauseCriteriaSet(definition) ? definition.clauseTypes : [];
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex flex-wrap gap-2 border-b border-slate-200">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm ${
              tab === item.key ? "border-blue-600 font-semibold text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            {item.label}
            {item.issues > 0 && <Badge variant="danger">{item.issues}</Badge>}
          </button>
        ))}
      </div>
      {tab === "general" && (
        <GeneralEditor definition={definition} onChange={onChange} meta={meta} unitKey={unit.key} issues={issues} />
      )}
      {tab === "fields" && (
        <FieldsEditor
          fields={definition.fields}
          checks={definition.checks}
          meta={meta}
          issues={issuesUnder(issues, "fields")}
          onChange={(fields) => onChange({ ...definition, fields })}
        />
      )}
      {tab === "checks" && (
        <ChecksEditor
          checks={definition.checks}
          fields={definition.fields}
          meta={meta}
          contractType={contract ? definition.contractType : undefined}
          unitClauseTypes={unitClauseTypes}
          publishedCodes={publishedCodes(unit.published)}
          issues={issues}
          onChange={(checks) => onChange({ ...definition, checks })}
        />
      )}
      {tab === "requiredContent" && contract && (
        <RequiredContentEditor
          items={definition.requiredContent}
          meta={meta}
          issues={issues}
          onChange={(requiredContent) => onChange({ ...definition, requiredContent })}
        />
      )}
    </div>
  );
}

export function CriteriaSetUnitEditor({ id }: { id: string }) {
  return (
    <ConfirmDialogProvider>
      <UnitEditor id={id} />
    </ConfirmDialogProvider>
  );
}

function UnitEditor({ id }: { id: string }) {
  const editor = useCriteriaSetUnitEditor(id);
  const confirm = useConfirm();
  const { unit, draft, meta } = editor;
  const loadError = editor.unitQuery.error ?? meta.error;

  if (loadError) {
    return (
      <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
        {loadError.message}
      </p>
    );
  }
  if (!unit || !draft || !meta.data) return <p className="py-12 text-center text-slate-500">Đang tải nhóm tiêu chí…</p>;

  const differsFromPublished = Boolean(unit.published && JSON.stringify(draft) !== JSON.stringify(unit.published));
  const actionError = editor.error && !editor.issues.length ? editor.error.message : null;

  return (
    <div className="space-y-5">
      <Button variant="ghost" asChild>
        <Link href={criteriaSetsPath}>
          <ArrowLeft size={16} /> Bộ tiêu chí rà soát
        </Link>
      </Button>

      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">{unitKindLabels[unit.kind]}</p>
          <h1 className="mt-2 text-2xl font-bold">{unit.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span>Sửa lần cuối {formatVietnamDateTime(unit.updatedAt)}</span>
            {unit.status === "retired" && <Badge variant="neutral">Tạm ngừng</Badge>}
            {!unit.published && <Badge variant="info">Chưa từng áp dụng</Badge>}
            {editor.dirty ? (
              <Badge variant="warning">Có thay đổi chưa lưu</Badge>
            ) : (
              unit.hasUnpublishedChanges && <Badge variant="warning">Đã lưu, chưa áp dụng</Badge>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {editor.dirty && (
            <Button variant="outline" disabled={editor.pending} onClick={async () => {
                if (await confirm({ title: "Bỏ mọi thay đổi chưa lưu?", description: "Nội dung sẽ quay về bản nháp đã lưu gần nhất.", confirmLabel: "Bỏ thay đổi", destructive: true })) editor.discard();
              }}
            >
              <Undo2 size={16} /> Bỏ thay đổi
            </Button>
          )}
          {differsFromPublished && (
            <Button variant="outline" disabled={editor.pending} onClick={async () => {
                if (
                  await confirm({
                    title: "Lấy lại bản đang áp dụng?",
                    description: "Bản nháp trên màn hình được thay bằng nội dung của phiên bản đang áp dụng. Thay đổi chỉ được ghi khi bạn bấm Lưu bản nháp.",
                    confirmLabel: "Lấy lại",
                  })
                )
                  editor.usePublished();
              }}
            >
              <RotateCcw size={16} /> Lấy lại bản đang áp dụng
            </Button>
          )}
          {unit.kind !== "facts" &&
            (unit.status === "active" ? (
              <Button
                variant="outline"
                disabled={editor.pending || editor.dirty}
                title={editor.dirty ? "Lưu hoặc bỏ thay đổi trước" : undefined}
                onClick={async () => {
                  if (
                    await confirm({
                      title: "Tạm ngừng nhóm này?",
                      description: "Nhóm sẽ bị bỏ khỏi phiên bản tiếp theo khi áp dụng. Phiên bản đang dùng không đổi.",
                      confirmLabel: "Tạm ngừng",
                    })
                  )
                    void editor.setStatus("retire");
                }}
              >
                <Archive size={16} /> Tạm ngừng
              </Button>
            ) : (
              <Button variant="outline" disabled={editor.pending || editor.dirty} onClick={() => void editor.setStatus("restore")}>
                <ArchiveRestore size={16} /> Dùng lại
              </Button>
            ))}
          {unit.kind !== "facts" && !unit.published && (
            <Button
              variant="outline"
              disabled={editor.pending}
              onClick={async () => {
                if (await confirm({ title: "Xoá nhóm tiêu chí nháp này?", description: "Nhóm chưa từng được áp dụng nên sẽ bị xoá hẳn.", confirmLabel: "Xoá", destructive: true }))
                  void editor.remove();
              }}
            >
              <Trash2 size={16} /> Xoá
            </Button>
          )}
          <Button disabled={!editor.dirty || editor.pending} onClick={() => void editor.save()}>
            <Save size={16} /> {editor.pending ? "Đang lưu…" : "Lưu bản nháp"}
          </Button>
        </div>
      </header>

      {actionError && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {actionError}
        </p>
      )}
      {editor.issues.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-red-700">
            Chưa lưu được: {editor.issues.length} chỗ chưa hợp lệ. Các tab có lỗi được đánh dấu.
          </p>
          <IssueList issues={editor.issues} />
        </div>
      )}

      {isFactList(draft) ? (
        <FactsEditor facts={draft} issues={editor.issues} onChange={editor.setDraft} />
      ) : (
        <CriteriaSetTabs definition={draft} unit={unit} meta={meta.data} issues={editor.issues} onChange={editor.setDraft} />
      )}
    </div>
  );
}
