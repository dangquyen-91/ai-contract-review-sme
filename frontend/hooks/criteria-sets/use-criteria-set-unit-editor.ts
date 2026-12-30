"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isApiClientError } from "@/lib/api/client";
import { criteriaSetsApi } from "@/lib/api/criteria-sets";
import { criteriaSetKeys } from "@/lib/query-keys/criteria-sets";
import { criteriaSetsPath } from "@/config/criteria-sets";
import type { CriteriaSetDefinition, CriteriaSetIssue, CriteriaSetUnit } from "@/types/criteria-sets";

export function useCriteriaSetUnitEditor(id: string) {
  const client = useQueryClient();
  const router = useRouter();
  const meta = useQuery({ queryKey: criteriaSetKeys.meta, queryFn: criteriaSetsApi.meta, staleTime: 5 * 60_000 });
  const unitQuery = useQuery({
    queryKey: criteriaSetKeys.unit(id),
    queryFn: () => criteriaSetsApi.unit(id),
    refetchOnWindowFocus: false,
  });
  const [saved, setSaved] = useState<CriteriaSetUnit | null>(null);
  const [edited, setEdited] = useState<CriteriaSetDefinition | null>(null);
  const [issues, setIssues] = useState<CriteriaSetIssue[]>([]);
  const lock = useRef(false);
  const mutation = useMutation({ mutationFn: (operation: () => Promise<unknown>) => operation() });
  const unit = saved ?? unitQuery.data ?? null;
  const draft = edited ?? unit?.draft ?? null;
  const setDraft = (next: CriteriaSetDefinition) => setEdited(next);
  const setUnit = (next: CriteriaSetUnit) => {
    setSaved(next);
    setEdited(null);
  };

  const dirty = Boolean(unit && draft && JSON.stringify(draft) !== JSON.stringify(unit.draft));

  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);

  async function refreshLists() {
    await Promise.all([
      client.invalidateQueries({ queryKey: criteriaSetKeys.units }),
      client.invalidateQueries({ queryKey: criteriaSetKeys.candidate }),
    ]);
  }

  async function run(operation: () => Promise<CriteriaSetUnit>, message: string) {
    if (lock.current) return false;
    lock.current = true;
    try {
      const result = (await mutation.mutateAsync(operation)) as CriteriaSetUnit;
      setUnit(result);
      setIssues([]);
      client.setQueryData(criteriaSetKeys.unit(id), result);
      await refreshLists();
      toast.success(message);
      return true;
    } catch (error) {
      if (isApiClientError(error) && error.serverCode === "CRITERIA_SET_DEFINITION_INVALID") {
        setIssues((error.meta?.issues as CriteriaSetIssue[] | undefined) ?? []);
      }
      return false;
    } finally {
      lock.current = false;
    }
  }

  return {
    meta,
    unitQuery,
    unit,
    draft,
    setDraft,
    dirty,
    issues,
    pending: mutation.isPending,
    error: mutation.error,
    save: () =>
      unit && draft
        ? run(() => criteriaSetsApi.saveUnit(unit.id, unit.revision, draft), "Đã lưu bản nháp; phiên bản đang áp dụng chưa thay đổi")
        : Promise.resolve(false),
    discard: () => {
      setEdited(null);
      setIssues([]);
      mutation.reset();
    },
    usePublished: () => {
      if (unit?.published) {
        setEdited(structuredClone(unit.published));
        setIssues([]);
      }
    },
    setStatus: (action: "retire" | "restore") =>
      unit
        ? run(
            () => criteriaSetsApi.setUnitStatus(unit.id, unit.revision, action),
            action === "retire" ? "Đã tạm ngừng; nhóm này sẽ bị bỏ ở phiên bản tiếp theo" : "Đã dùng lại nhóm tiêu chí",
          )
        : Promise.resolve(false),
    remove: async () => {
      if (!unit || lock.current) return false;
      lock.current = true;
      try {
        await mutation.mutateAsync(() => criteriaSetsApi.deleteUnit(unit.id, unit.revision));
        await refreshLists();
        toast.success("Đã xoá nhóm tiêu chí nháp");
        router.push(criteriaSetsPath);
        return true;
      } catch {
        return false;
      } finally {
        lock.current = false;
      }
    },
  };
}
