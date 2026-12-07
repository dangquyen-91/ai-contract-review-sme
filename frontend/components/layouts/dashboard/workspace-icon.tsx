"use client";

import { Building2, LoaderCircle, UserRound } from "lucide-react";
import type { Workspace } from "@/types/auth";

const theme = {
  personal: { icon: "bg-teal-600" },
  organization: { icon: "bg-blue-600" },
} as const;

export function WorkspaceIcon({ workspace, spinning = false, className = "" }: { workspace: Workspace; spinning?: boolean; className?: string }) {
  const Icon = spinning ? LoaderCircle : workspace === "personal" ? UserRound : Building2;
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-lg text-white shadow-sm ${theme[workspace].icon} ${className}`}>
      <Icon className={`size-4 ${spinning ? "animate-spin motion-reduce:animate-none" : ""}`} />
    </span>
  );
}
