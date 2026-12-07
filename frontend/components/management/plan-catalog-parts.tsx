import type { LucideIcon } from "lucide-react";

export function SectionTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-3">
      <h3 className="text-[15px] font-semibold tracking-[-0.2px] text-slate-900">{title}</h3>
      <p className="mt-0.5 text-xs text-slate-500">{description}</p>
    </div>
  );
}

export function Limit({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="flex items-center gap-2 text-slate-500"><Icon className="size-4 text-slate-400" aria-hidden="true" />{label}</span>
      <span className="font-medium tabular-nums text-slate-900">{value}</span>
    </li>
  );
}
