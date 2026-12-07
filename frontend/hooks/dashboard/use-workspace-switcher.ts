"use client";

import { useQuery } from "@tanstack/react-query";
import { authApi } from "@/lib/api/auth";
import { authQueryKeys } from "@/lib/query-keys/auth";

/**
 * The verified session and the allowance of the account's only workspace. An account is
 * personal or organizational from sign-up, so there is nothing to switch between.
 */
export function useWorkspaceSwitcher() {
  const session = useQuery({
    queryKey: authQueryKeys.workspaceSession,
    queryFn: authApi.workspaceSession,
    staleTime: 30_000,
    retry: false,
  });
  const workspaces = useQuery({
    queryKey: authQueryKeys.workspaces,
    queryFn: authApi.workspaces,
    enabled: Boolean(session.data),
    staleTime: 30_000,
    retry: false,
  });

  return {
    user: session.data,
    workspaces: workspaces.data?.items ?? [],
  };
}
