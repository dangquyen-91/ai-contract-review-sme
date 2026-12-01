"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isApiClientError } from "@/lib/api/client";
import { playbooksApi } from "@/lib/api/playbooks";
import { playbookKeys } from "@/lib/query-keys/playbooks";
import { playbooksPath } from "@/config/playbooks";
import type { PlaybookDefinition, PlaybookIssue, PlaybookUnit } from "@/types/playbooks";

export function usePlaybookUnitEditor(id: string) {
  const client = useQueryClient();
  const router = useRouter();
  const meta = useQuery({ queryKey: playbookKeys.meta, queryFn: playbooksApi.meta, staleTime: 5 * 60_000 });
  const unitQuery = useQuery({
    queryKey: playbookKeys.unit(id),
    queryFn: () => playbooksApi.unit(id),
    refetchOnWindowFocus: false,
  });
  const [saved, setSaved] = useState<PlaybookUnit | null>(null);
  const [edited, setEdited] = useState<PlaybookDefinition | null>(null);
  const [issues, setIssues] = useState<PlaybookIssue[]>([]);
  const lock = useRef(false);
  const mutation = useMutation({ mutationFn: (operation: () => Promise<unknown>) => operation() });
  const unit = saved ?? unitQuery.data ?? null;
  const draft = edited ?? unit?.draft ?? null;
  const setDraft = (next: PlaybookDefinition) => setEdited(next);
  const setUnit = (next: PlaybookUnit) => {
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
      client.invalidateQueries({ queryKey: playbookKeys.units }),
      client.invalidateQueries({ queryKey: playbookKeys.candidate }),
    ]);
  }

  async function run(operation: () => Promise<PlaybookUnit>, message: string) {
    if (lock.current) return false;
    lock.current = true;
    try {
      const result = (await mutation.mutateAsync(operation)) as PlaybookUnit;
      setUnit(result);
      setIssues([]);
      client.setQueryData(playbookKeys.unit(id), result);
      await refreshLists();
      toast.success(message);
      return true;
    } catch (error) {
      if (isApiClientError(error) && error.serverCode === "PLAYBOOK_DEFINITION_INVALID") {
        setIssues((error.meta?.issues as PlaybookIssue[] | undefined) ?? []);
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
        ? run(() => playbooksApi.saveUnit(unit.id, unit.revision, draft), "Đã lưu bản nháp; phiên bản đang áp dụng chưa thay đổi")
        : Promise.resolve(false),
    discard: () => {
      if (unit && window.confirm("Bỏ mọi thay đổi chưa lưu?")) {
        setEdited(null);
        setIssues([]);
        mutation.reset();
      }
    },
    usePublished: () => {
      if (unit?.published && window.confirm("Thay bản nháp bằng nội dung đang áp dụng? Bạn vẫn cần bấm Lưu.")) {
        setEdited(structuredClone(unit.published));
        setIssues([]);
      }
    },
    setStatus: (action: "retire" | "restore") =>
      unit
        ? run(
            () => playbooksApi.setUnitStatus(unit.id, unit.revision, action),
            action === "retire" ? "Đã tạm ngừng; nhóm này sẽ bị bỏ ở phiên bản tiếp theo" : "Đã dùng lại nhóm tiêu chí",
          )
        : Promise.resolve(false),
    remove: async () => {
      if (!unit || lock.current) return false;
      lock.current = true;
      try {
        await mutation.mutateAsync(() => playbooksApi.deleteUnit(unit.id, unit.revision));
        await refreshLists();
        toast.success("Đã xoá nhóm tiêu chí nháp");
        router.push(playbooksPath);
        return true;
      } catch {
        return false;
      } finally {
        lock.current = false;
      }
    },
  };
}
