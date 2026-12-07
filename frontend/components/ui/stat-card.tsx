import Link from "next/link";
import {
  Children,
  cloneElement,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";

export type StatTone = "blue" | "emerald" | "amber" | "violet" | "red" | "slate";

const toneClasses: Record<StatTone, string> = {
  blue: "bg-blue-50 text-blue-700",
  emerald: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-800",
  violet: "bg-violet-50 text-violet-700",
  red: "bg-red-50 text-red-700",
  slate: "bg-slate-100 text-slate-600",
};

// Desktop uses a 12-column grid; spans are picked so every row is filled.
const lgSpan: Record<number, string> = {
  3: "lg:col-span-3",
  4: "lg:col-span-4",
  6: "lg:col-span-6",
  12: "lg:col-span-12",
};

function perRow(count: number) {
  if (count <= 4) return count;
  return count % 4 === 0 || count % 4 === 3 ? 4 : 3;
}

function layoutClass(index: number, count: number) {
  const columns = perRow(count);
  const lastRowStart = count - (count % columns || columns);
  const inLastRow = index >= lastRowStart;
  const span = 12 / (inLastRow ? count - lastRowStart : columns);
  const mobileFull = count % 2 === 1 && index === count - 1;
  return `${mobileFull ? "col-span-2" : ""} ${lgSpan[span]}`;
}

type LayoutProps = { layoutClassName?: string };

export function StatGrid({
  label,
  busy,
  className = "",
  children,
}: {
  label: string;
  busy?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <section
      aria-label={label}
      aria-busy={busy}
      className={`grid grid-cols-2 gap-3 lg:grid-cols-12 lg:gap-4 ${className}`}
    >
      {items.map((child, index) =>
        cloneElement(child as ReactElement<LayoutProps>, {
          layoutClassName: layoutClass(index, items.length),
        }),
      )}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "blue",
  alert = false,
  pending = false,
  href,
  onClick,
  dataAttributes,
  children,
  layoutClassName = "",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  tone?: StatTone;
  alert?: boolean;
  pending?: boolean;
  href?: string;
  onClick?: () => void;
  /** Extra `data-*` attributes, e.g. for browser checks. */
  dataAttributes?: Record<`data-${string}`, string>;
  /** Extra content under the hint, such as a period comparison or a formula. */
  children?: ReactNode;
} & LayoutProps) {
  const interactive = Boolean(href || onClick);
  const frame = [
    "flex min-w-0 flex-col rounded-xl border bg-card p-4 text-left sm:p-5",
    alert ? "border-amber-300" : "border-border",
    interactive
      ? "outline-none transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      : "",
    layoutClassName,
  ].join(" ");

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="m-0 min-w-0 break-words text-ui-meta font-medium leading-5 text-muted-foreground">
          {label}
        </p>
        {Icon && (
          <span
            className={`grid size-9 shrink-0 place-items-center rounded-lg ${toneClasses[alert ? "amber" : tone]}`}
          >
            <Icon className="size-[18px]" aria-hidden />
          </span>
        )}
      </div>
      {pending ? (
        <span
          role="status"
          aria-label="Đang tải"
          className="mt-3 block h-8 w-16 animate-pulse rounded bg-muted motion-reduce:animate-none"
        />
      ) : (
        <p className="m-0 mt-3 break-words text-2xl font-semibold leading-tight tracking-tight tabular-nums text-foreground sm:text-[28px]">
          {value}
        </p>
      )}
      {hint && (
        <p className="m-0 mt-1.5 text-ui-caption leading-5 text-muted-foreground">
          {hint}
        </p>
      )}
      {children && (
        <div className="mt-auto text-ui-caption text-muted-foreground">
          {children}
        </div>
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={frame} {...dataAttributes}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={frame}
        {...dataAttributes}
      >
        {body}
      </button>
    );
  }
  return (
    <div className={frame} {...dataAttributes}>
      {body}
    </div>
  );
}
