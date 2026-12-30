"use client";
import { Badge } from "@/components/ui/badge";
import { readableIssuePath } from "@/lib/criteria-sets/editor";
import type { CriteriaSetChanges } from "@/types/criteria-sets";

type Entry = { key: string; title: string; detail?: string };

function Group({ title, tone, entries }: { title: string; tone: "success" | "danger" | "info"; entries: Entry[] }) {
  if (!entries.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Badge variant={tone}>{entries.length}</Badge>
        <span className="text-sm font-medium text-slate-700">{title}</span>
      </div>
      <ul className="space-y-1 pl-1 text-sm">
        {entries.map((entry) => (
          <li key={entry.key} className="flex flex-wrap gap-x-2">
            <code className="font-mono text-xs font-semibold text-slate-800">{entry.key}</code>
            <span className="text-slate-700">{entry.title}</span>
            {entry.detail && <span className="text-xs text-slate-500">· sửa {entry.detail}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const describeParts = (parts?: string[]) => (parts?.length ? parts.map((part) => readableIssuePath(part).toLocaleLowerCase("vi")).join(", ") : undefined);

export function ChangesSummary({ changes, emptyText }: { changes: CriteriaSetChanges; emptyText: string }) {
  if (changes.empty) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return (
    <div className="grid gap-5 md:grid-cols-3">
      <div className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tiêu chí</p>
        <Group title="Thêm mới" tone="success" entries={changes.checks.added.map((item) => ({ key: item.code, title: item.title }))} />
        <Group
          title="Sửa"
          tone="info"
          entries={changes.checks.changed.map((item) => ({ key: item.code, title: item.title, detail: describeParts(item.parts) }))}
        />
        <Group title="Bỏ" tone="danger" entries={changes.checks.removed.map((item) => ({ key: item.code, title: item.title }))} />
        {!changes.checks.added.length && !changes.checks.changed.length && !changes.checks.removed.length && (
          <p className="text-sm text-slate-500">Không đổi.</p>
        )}
      </div>
      <div className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Nhóm tiêu chí</p>
        <Group title="Thêm mới" tone="success" entries={changes.criteriaSets.added.map((item) => ({ key: item.key, title: item.title }))} />
        <Group title="Có thay đổi" tone="info" entries={changes.criteriaSets.changed.map((item) => ({ key: item.key, title: item.title }))} />
        <Group title="Bỏ" tone="danger" entries={changes.criteriaSets.removed.map((item) => ({ key: item.key, title: item.title }))} />
        {!changes.criteriaSets.added.length && !changes.criteriaSets.changed.length && !changes.criteriaSets.removed.length && (
          <p className="text-sm text-slate-500">Không đổi.</p>
        )}
      </div>
      <div className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Điều kiện áp dụng</p>
        <Group title="Thêm mới" tone="success" entries={changes.facts.added.map((item) => ({ key: item.code, title: item.label }))} />
        <Group
          title="Sửa"
          tone="info"
          entries={changes.facts.changed.map((item) => ({ key: item.code, title: item.label, detail: describeParts(item.parts) }))}
        />
        <Group title="Bỏ" tone="danger" entries={changes.facts.removed.map((item) => ({ key: item.code, title: item.label }))} />
        {!changes.facts.added.length && !changes.facts.changed.length && !changes.facts.removed.length && (
          <p className="text-sm text-slate-500">Không đổi.</p>
        )}
      </div>
    </div>
  );
}
