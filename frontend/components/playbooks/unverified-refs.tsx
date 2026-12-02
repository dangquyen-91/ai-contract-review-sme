"use client";
import { refStatusLabels } from "@/config/playbooks";
import { articleLabel } from "@/lib/playbooks/editor";
import type { PlaybookMeta, UnverifiedRef } from "@/types/playbooks";

export function UnverifiedRefsTable({ refs, meta }: { refs: UnverifiedRef[]; meta?: PlaybookMeta }) {
  const sources = meta?.legalSources ?? [];
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Tiêu chí</th>
            <th className="px-3 py-2">Điều luật</th>
            <th className="px-3 py-2">Câu neo</th>
            <th className="px-3 py-2">Vì sao chưa xác minh</th>
          </tr>
        </thead>
        <tbody>
          {refs.map((ref, index) => (
            <tr key={`${ref.checkCode}-${index}`} className="border-t border-slate-100 align-top">
              <td className="px-3 py-2 font-mono text-xs font-semibold">{ref.checkCode}</td>
              <td className="px-3 py-2">{articleLabel({ ...ref, clause: ref.clause ?? undefined }, sources)}</td>
              <td className="px-3 py-2 text-slate-600">“{ref.verifyText}”</td>
              <td className="px-3 py-2 text-amber-700">{refStatusLabels[ref.status] ?? ref.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
