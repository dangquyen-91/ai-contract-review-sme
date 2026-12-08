import type { ComponentProps, ComponentType, ReactNode } from "react";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// Shared frame for every legal source modal: fixed header and footer, scrolling body.
export const legalSourceDialogClass = "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0";
export const legalSourceTallDialogClass = "h-[calc(100dvh-2rem)] sm:h-auto";

export function LegalSourceDialogHeader({ icon: Icon, tone = "default", eyebrow, title, description, divider = true, children }: {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  tone?: "default" | "danger";
  eyebrow?: string;
  title: ReactNode;
  description: ReactNode;
  divider?: boolean;
  children?: ReactNode;
}) {
  return (
    <DialogHeader className={cn("shrink-0 gap-0 px-5 py-4 pr-12 text-left sm:px-6 sm:py-5 sm:pr-14", divider && "border-b border-border")}>
      <div className="flex min-w-0 items-start gap-3 sm:gap-4">
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl",
            tone === "danger" ? "bg-destructive/10 text-destructive" : "bg-accent text-primary",
          )}
        >
          <Icon aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          {eyebrow && <p className="text-ui-meta text-muted-foreground">{eyebrow}</p>}
          <DialogTitle className="break-words text-ui-card leading-6 sm:text-ui-dialog">{title}</DialogTitle>
          <DialogDescription className="break-words text-ui-meta leading-5">{description}</DialogDescription>
        </div>
      </div>
      {children && <div className="mt-4 sm:pl-14">{children}</div>}
    </DialogHeader>
  );
}

export function LegalSourceDialogBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6", className)} {...props} />;
}

export function LegalSourceDialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col-reverse gap-3 border-t border-border bg-muted/30 px-5 py-4 sm:flex-row sm:justify-end sm:px-6",
        className,
      )}
      {...props}
    />
  );
}

// One titled block of fields; blocks are separated by a divider inside LegalSourceFieldGroups.
export function LegalSourceFieldGroup({ title, description, children }: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="py-5 first:pt-0 last:pb-0">
      <fieldset className="min-w-0">
        <legend className="mb-4 w-full">
          <span className="block text-ui font-semibold">{title}</span>
          {description && <span className="mt-1 block text-ui-meta text-muted-foreground">{description}</span>}
        </legend>
        {/* items-start: a field with a hint below must not stretch the input beside it. */}
        <div className="grid items-start gap-4 sm:grid-cols-2">{children}</div>
      </fieldset>
    </section>
  );
}

export function LegalSourceFieldGroups({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("divide-y divide-border", className)} {...props} />;
}
