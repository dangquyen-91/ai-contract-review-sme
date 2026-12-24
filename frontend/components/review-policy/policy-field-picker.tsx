"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PolicyField } from "@/types/review-policy";

export const CLAUSE_SUBJECT = "__clause__";

const CLAUSE_LABEL = "Hợp đồng có điều khoản về một chủ đề";

const searchable = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export function fieldKindText(field: PolicyField) {
  if (field.numeric) return field.unit.trim() ? `số, ${field.unit.trim()}` : "số";
  if (field.boolean) return "có/không";
  return "chữ";
}

function groupedFields(fields: PolicyField[]) {
  const groups = new Map<string, PolicyField[]>();
  for (const field of fields) groups.set(field.topic, [...(groups.get(field.topic) ?? []), field]);
  return [...groups];
}

function SelectedSubject({ field, busy, onChange }: { field?: PolicyField; busy: boolean; onChange: () => void }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-primary bg-accent px-3 py-2.5">
      <div className="grid min-w-0 gap-0.5">
        <span className="text-ui font-semibold [overflow-wrap:anywhere]">{field ? field.label : CLAUSE_LABEL}</span>
        <span className="text-ui-meta text-muted-foreground">
          {field ? `${field.topic} · Kiểu thông tin: ${fieldKindText(field)}` : "Kiểm tra hợp đồng có hẳn một điều khoản về chủ đề đã chọn"}
        </span>
      </div>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onChange}>Đổi</Button>
    </div>
  );
}

function SubjectOption({ selected, label, meta, onPick }: { selected: boolean; label: string; meta: string; onPick: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onPick}
        className={`flex w-full min-w-0 items-baseline justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none ${selected ? "bg-accent font-semibold text-primary" : ""}`}
      >
        <span className="min-w-0 text-ui [overflow-wrap:anywhere]">{label}</span>
        <span className="shrink-0 text-ui-caption text-muted-foreground">{meta}</span>
      </button>
    </li>
  );
}

/** A searchable list of clause topics; once one is picked it shows as the choice with a button to change it. */
export function ClauseTypePicker({ id, clauseTypes, value, busy, onChange }: {
  id: string;
  clauseTypes: { code: string; name: string }[];
  value: string;
  busy: boolean;
  onChange: (value: string) => void;
}) {
  const [browsing, setBrowsing] = useState(!value);
  const [search, setSearch] = useState("");
  const chosen = clauseTypes.find((item) => item.code === value);

  if (!browsing && chosen) {
    return (
      <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-primary bg-accent px-3 py-2">
        <span className="min-w-0 text-ui font-semibold [overflow-wrap:anywhere]">{chosen.name}</span>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setSearch(""); setBrowsing(true); }}>Đổi</Button>
      </div>
    );
  }

  const query = searchable(search.trim());
  const matches = query ? clauseTypes.filter((item) => searchable(item.name).includes(query)) : clauseTypes;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          type="search"
          value={search}
          disabled={busy}
          placeholder="Tìm chủ đề, ví dụ: bảo mật, phạt vi phạm"
          aria-controls={`${id}-list`}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-9"
        />
      </div>
      <ul id={`${id}-list`} className="m-0 max-h-48 min-w-0 list-none overflow-y-auto rounded-lg border border-border bg-card p-1.5">
        {matches.length === 0 ? (
          <li className="px-2.5 py-3 text-ui-meta text-muted-foreground">Không có chủ đề nào khớp “{search.trim()}”.</li>
        ) : matches.map((item) => (
          <SubjectOption key={item.code} selected={item.code === value} label={item.name} meta="" onPick={() => { onChange(item.code); setBrowsing(false); }} />
        ))}
      </ul>
    </div>
  );
}

export function PolicyFieldPicker({ id, fields, value, busy, onChange }: {
  id: string;
  fields: PolicyField[];
  value: string;
  busy: boolean;
  onChange: (value: string) => void;
}) {
  const [browsing, setBrowsing] = useState(!value);
  const [search, setSearch] = useState("");
  const field = fields.find((item) => item.key === value);

  if (!browsing && (field || value === CLAUSE_SUBJECT)) {
    return <SelectedSubject field={field} busy={busy} onChange={() => { setSearch(""); setBrowsing(true); }} />;
  }

  const query = searchable(search.trim());
  const matches = query
    ? fields.filter((item) => searchable(`${item.label} ${item.topic}`).includes(query))
    : fields;
  const showClause = !query || searchable(`${CLAUSE_LABEL} điều khoản`).includes(query);

  function pick(next: string) {
    onChange(next);
    setBrowsing(false);
  }

  return (
    <div className="grid min-w-0 gap-2">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          type="search"
          autoFocus
          value={search}
          disabled={busy}
          placeholder="Tìm thông tin, ví dụ: thanh toán, bảo hành, đặt cọc"
          aria-controls={`${id}-list`}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-9"
        />
      </div>
      <div id={`${id}-list`} className="max-h-64 min-w-0 overflow-y-auto rounded-lg border border-border bg-card p-1.5">
        {matches.length === 0 && !showClause ? (
          <p className="m-0 px-2.5 py-3 text-ui-meta text-muted-foreground">Không có thông tin nào khớp “{search.trim()}”.</p>
        ) : (
          <>
            {groupedFields(matches).map(([topic, items]) => (
              <section key={topic} aria-label={topic} className="min-w-0">
                <p className="sticky top-0 m-0 bg-card px-2.5 pt-2 pb-1 text-ui-caption font-semibold tracking-wide text-slate-500 uppercase">{topic}</p>
                <ul className="m-0 list-none p-0">
                  {items.map((item) => (
                    <SubjectOption key={item.key} selected={item.key === value} label={item.label} meta={fieldKindText(item)} onPick={() => pick(item.key)} />
                  ))}
                </ul>
              </section>
            ))}
            {showClause && (
              <section aria-label="Điều khoản" className="min-w-0">
                <p className="sticky top-0 m-0 bg-card px-2.5 pt-2 pb-1 text-ui-caption font-semibold tracking-wide text-slate-500 uppercase">Điều khoản</p>
                <ul className="m-0 list-none p-0">
                  <SubjectOption selected={value === CLAUSE_SUBJECT} label={CLAUSE_LABEL} meta="chọn chủ đề" onPick={() => pick(CLAUSE_SUBJECT)} />
                </ul>
              </section>
            )}
          </>
        )}
      </div>
      {(field || value === CLAUSE_SUBJECT) && (
        <div>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setBrowsing(false)}>Giữ lựa chọn cũ</Button>
        </div>
      )}
    </div>
  );
}
