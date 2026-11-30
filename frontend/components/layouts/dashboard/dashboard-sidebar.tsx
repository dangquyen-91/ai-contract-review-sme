"use client";

import Link from "next/link";
import { Brand } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icon";
import { CreateOrganizationTrigger } from "@/components/organizations/create-organization-dialog";
import { useOrganizationMembership } from "@/hooks/dashboard/use-organization-membership";
import type { NavigationItem } from "@/config/dashboard-navigation";

type NavigationProps = {
  items: NavigationItem[];
  activeKey: string;
  onNavigate?: (key: string) => void;
  contractCount?: number;
  mobile?: boolean;
};

export function DashboardNavigation({
  items,
  activeKey,
  onNavigate,
  contractCount,
  mobile = false,
}: NavigationProps) {
  // An account belongs to one organization at most; a member cannot create another one.
  const member = Boolean(useOrganizationMembership());
  const visible = items.reduce<NavigationItem[]>((shown, item, index) => {
    if (member && item.dialog === "create-organization") return shown;
    const previous = items[index - 1];
    // Keep a group heading when the item that carried it is hidden.
    const group = item.group ?? (member && previous?.dialog === "create-organization" ? previous.group : undefined);
    return [...shown, group ? { ...item, group } : item];
  }, []);
  return (
    <nav
      aria-label={
        mobile ? "Điều hướng dashboard trên điện thoại" : "Điều hướng dashboard"
      }
      className={
        mobile
          ? "flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-[18px] py-2 min-[821px]:hidden"
          : "mt-6 grid content-start gap-1"
      }
    >
      {visible
        .filter((item) => !mobile || item.mobile)
        .map((item) => {
          const active = item.key === activeKey;
          const className = mobile
            ? `inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg px-3 font-sans text-ui font-medium ${active ? "bg-accent font-semibold text-primary" : "text-sidebar-foreground hover:bg-sidebar-hover"}`
            : `relative flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left font-sans text-ui font-medium transition-colors ${active ? "bg-accent font-semibold text-primary before:absolute before:left-0 before:h-6 before:w-[3px] before:rounded-r before:bg-primary" : "text-sidebar-foreground hover:bg-sidebar-hover hover:text-accent-foreground"}`;
          const content = (
            <>
              <Icon
                name={item.icon}
                className={mobile ? "size-4 shrink-0" : "size-[18px] shrink-0"}
              />
              <span className="text-[#171717]">{item.label}</span>
              {item.count && !mobile && (contractCount ?? 0) > 0 && (
                <small className="ml-auto rounded-full bg-accent px-1.5 py-0.5 text-ui-caption text-primary">
                  {contractCount}
                </small>
              )}
            </>
          );
          return (
            <div key={item.key} className={mobile ? "shrink-0" : item.group ? "[&:not(:first-child)]:mt-5" : undefined}>
              {!mobile && item.group && (
                <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {item.group}
                </p>
              )}
              {item.dialog === "create-organization" ? (
                <CreateOrganizationTrigger className={className}>
                  {content}
                </CreateOrganizationTrigger>
              ) : item.href ? (
                <Link
                  href={item.href}
                  onNavigate={
                    item.workspaceTab && onNavigate
                      ? (event) => {
                          event.preventDefault();
                          onNavigate(item.key);
                        }
                      : undefined
                  }
                  aria-current={active ? "page" : undefined}
                  className={className}
                >
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate?.(item.key)}
                  aria-current={active ? "page" : undefined}
                  className={className}
                >
                  {content}
                </button>
              )}
            </div>
          );
        })}
    </nav>
  );
}

type SidebarProps = NavigationProps & {
  homeHref: string;
  workspaceName?: string;
  workspaceLabel: string;
};

export function DashboardSidebar({
  homeHref,
  workspaceName,
  workspaceLabel,
  ...navigation
}: SidebarProps) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-[252px] shrink-0 flex-col border-r border-slate-200 bg-white px-4 pb-[18px] pt-[22px] min-[821px]:flex max-[1100px]:w-[218px]">
      <Link
        href="/"
        aria-label="LawScan — về trang chủ"
        className="w-fit pl-2 [&_.brand-image]:h-[52px] [&_.brand-image]:w-[150px] [&_.brand-image_img]:top-[-18px] [&_.brand-image_img]:h-[84px] [&_.brand-image_img]:w-[154px]"
      >
        <Brand />
      </Link>
      {workspaceName && (
        <Link
          href={homeHref}
          aria-label={`Mở ${workspaceLabel}`}
          className="mt-[22px] grid grid-cols-[38px_minmax(0,1fr)] items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-[11px] hover:bg-blue-50"
        >
          <span className="grid size-[38px] place-items-center rounded-lg bg-blue-50 text-blue-700">
            <Icon
              name={
                workspaceLabel === "Không gian cá nhân" ? "user" : "building"
              }
              className="size-[18px]"
            />
          </span>
          <div className="min-w-0">
            <strong className="block truncate text-xs">{workspaceName}</strong>
            <small className="block truncate text-[10px] text-slate-500">
              {workspaceLabel}
            </small>
          </div>
        </Link>
      )}
      <DashboardNavigation {...navigation} />
    </aside>
  );
}
