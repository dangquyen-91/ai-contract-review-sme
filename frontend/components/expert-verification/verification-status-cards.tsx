import { cn } from "@/lib/utils";

type StatusOption<T extends string> = {
  value: T;
  label: string;
  description: string;
};

/** Segmented status filter shared by the request queue and "my work". */
export function VerificationStatusCards<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  items: readonly StatusOption<T>[];
  label: string;
}) {
  const active = items.find((item) => item.value === value);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <div
        role="group"
        aria-label={label}
        className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted p-[3px]"
      >
        {items.map((item) => {
          const selected = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={selected}
              title={item.description}
              onClick={() => onChange(item.value)}
              className={cn(
                "min-h-8 shrink-0 whitespace-nowrap rounded-md px-3 text-ui-meta font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none",
                selected
                  ? "bg-card text-primary shadow-[0_1px_3px_rgba(20,33,61,0.1)]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {active && (
        <p className="m-0 text-ui-caption text-muted-foreground">
          {active.description}
        </p>
      )}
    </div>
  );
}
