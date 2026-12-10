"use client";

import { Button } from "@/components/ui/button";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { UserRoundPlus } from "lucide-react";
import { MemberTable } from "@/components/members/member-table";
import { RemoveMemberDialog } from "@/components/members/remove-member-dialog";
import { InvitationTable } from "@/components/invitations/invitation-table";
import { InvitationFormDialog } from "@/components/invitations/invitation-form-dialog";
import { ConfirmDialogProvider, useConfirm } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { MemberCapacityDialog } from "@/components/members/member-capacity-dialog";
import { InternalMemberDialog } from "@/components/members/internal-member-dialog";
import { ResetMemberPasswordDialog } from "@/components/members/reset-member-password-dialog";
import { useCreateInternalMemberMutation, useResetMemberPasswordMutation } from "@/hooks/organizations/use-invitations";
import { useCreateInvitationMutation, useMemberSubscription, useOrganizationInvitations, useOrganizationMembers, useRemoveMemberMutation, useRevokeInvitationMutation } from "@/hooks/organizations/use-invitations";
import { isApiClientError } from "@/lib/api/client";
import type { InternalMemberCredentials, OrganizationMember } from "@/types/invitations";

const errorMessage = (error: unknown) => isApiClientError(error) ? error.message : "Không thể xử lý yêu cầu. Vui lòng thử lại.";

type MembersWorkspaceProps = { orgId: string; organizationName: string };

export function MembersWorkspace(props: MembersWorkspaceProps) {
  return (
    <ConfirmDialogProvider>
      <MembersWorkspaceContent {...props} />
    </ConfirmDialogProvider>
  );
}

function MembersWorkspaceContent({ orgId, organizationName }: MembersWorkspaceProps) {
  const confirm = useConfirm();
  const createInvitation = useCreateInvitationMutation(orgId);
  const revokeInvitation = useRevokeInvitationMutation(orgId);
  const removeMember = useRemoveMemberMutation(orgId);
  const [memberToRemove, setMemberToRemove] = useState<OrganizationMember | null>(null);
  const [removeError, setRemoveError] = useState<string>();
  const [tab, setTab] = useState<"members" | "invitations">("members");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [showCapacity, setShowCapacity] = useState(false);
  const [email, setEmail] = useState("");
  const submitting = createInvitation.isPending;
  const revoking = revokeInvitation.isPending ? revokeInvitation.variables ?? null : null;
  const actionLocks = useRef({ send: false, revoke: false, remove: false, internal: false, reset: false });
  const createInternal = useCreateInternalMemberMutation(orgId);
  const resetPassword = useResetMemberPasswordMutation(orgId);
  const [showInternal, setShowInternal] = useState(false);
  const [internalError, setInternalError] = useState<string>();
  const [createdCredentials, setCreatedCredentials] = useState<InternalMemberCredentials | null>(null);
  const [memberToReset, setMemberToReset] = useState<OrganizationMember | null>(null);
  const [resetError, setResetError] = useState<string>();
  const [resetCredentials, setResetCredentials] = useState<InternalMemberCredentials | null>(null);

  const members = useOrganizationMembers(orgId, page);
  const invitations = useOrganizationInvitations(orgId, page);
  const subscription = useMemberSubscription(orgId);
  const current = tab === "members" ? members : invitations;
  const items = tab === "members" ? members.data?.items : invitations.data?.items;
  const filtered = items?.filter((item) => {
    const text = "name" in item ? `${item.name} ${item.email}` : item.email;
    return text.toLocaleLowerCase("vi-VN").includes(search.toLocaleLowerCase("vi-VN"));
  });
  const quota = subscription.data?.members;
  // Only members take a seat; pending invitations are checked when accepted.
  const usedSeats = quota?.count ?? 0;
  const isFull = Boolean(quota && quota.available <= 0);
  const planName = subscription.data?.plan?.name ?? subscription.data?.plan?.code ?? "Gói miễn phí";



  function changeTab(next: "members" | "invitations") {
    setTab(next);
    setPage(1);
    setSearch("");
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || actionLocks.current.send) return;
    if (isFull) {
      setShowInvite(false);
      setShowCapacity(true);
      return;
    }
    actionLocks.current.send = true;
    try {
      await createInvitation.mutateAsync({ email: email.trim().toLowerCase(), role: "staff" });
      setShowInvite(false);
      setEmail("");
      setPage(1);
      setTab("invitations");
      toast.success("Đã gửi lời mời", { description: "Người nhận sẽ thấy liên kết trong email của họ." });
    } catch (error) {
      if (isApiClientError(error) && error.status === 403 && (error.serverCode === 'MEMBER_LIMIT_REACHED' || /^Member limit reached\b|^Đã đạt giới hạn thành viên/i.test(error.message))) {
        setShowInvite(false);
        setShowCapacity(true);
      } else toast.error(errorMessage(error));
    }
    finally { actionLocks.current.send = false; }
  }

  async function revoke(id: string) {
    if (revokeInvitation.isPending || actionLocks.current.revoke) return;
    actionLocks.current.revoke = true;
    const accepted = await confirm({
      title: "Thu hồi lời mời này?",
      description: "Người nhận sẽ không thể dùng liên kết trong email nữa.",
      confirmLabel: "Thu hồi",
      cancelLabel: "Giữ lời mời",
      destructive: true,
    });
    if (!accepted) {
      actionLocks.current.revoke = false;
      return;
    }
    try {
      await revokeInvitation.mutateAsync(id);
      toast.success("Đã thu hồi lời mời");
    } catch (error) { toast.error(errorMessage(error)); }
    finally { actionLocks.current.revoke = false; }
  }

  function openInternal() {
    if (isFull) { setShowCapacity(true); return; }
    setInternalError(undefined);
    setCreatedCredentials(null);
    setShowInternal(true);
  }

  function closeInternal() {
    if (createInternal.isPending) return;
    setShowInternal(false);
    // Drop the temporary password from memory as soon as the dialog closes.
    setCreatedCredentials(null);
  }

  async function submitInternal(input: { name: string; username: string }) {
    if (createInternal.isPending || actionLocks.current.internal) return;
    actionLocks.current.internal = true;
    setInternalError(undefined);
    try {
      const result = await createInternal.mutateAsync(input);
      setCreatedCredentials({ name: result.member.name, loginEmail: result.loginEmail, temporaryPassword: result.temporaryPassword });
      setTab("members");
      setPage(1);
    } catch (error) {
      if (isApiClientError(error) && error.serverCode === "MEMBER_LIMIT_REACHED") {
        setShowInternal(false);
        setShowCapacity(true);
      } else setInternalError(errorMessage(error));
    } finally { actionLocks.current.internal = false; }
  }

  function requestReset(member: OrganizationMember) {
    if (!member.managed || resetPassword.isPending) return;
    setResetError(undefined);
    setResetCredentials(null);
    setMemberToReset(member);
  }

  function closeReset() {
    if (resetPassword.isPending) return;
    setMemberToReset(null);
    setResetCredentials(null);
  }

  async function confirmReset() {
    if (!memberToReset || resetPassword.isPending || actionLocks.current.reset) return;
    actionLocks.current.reset = true;
    setResetError(undefined);
    try {
      const result = await resetPassword.mutateAsync(memberToReset.id);
      setResetCredentials({ name: memberToReset.name, loginEmail: result.loginEmail, temporaryPassword: result.temporaryPassword });
    } catch (error) { setResetError(errorMessage(error)); }
    finally { actionLocks.current.reset = false; }
  }

  function requestRemoval(member: OrganizationMember) {
    if (member.role === "owner" || removeMember.isPending || actionLocks.current.remove) return;
    setRemoveError(undefined);
    setMemberToRemove(member);
  }

  function closeRemoval() {
    if (removeMember.isPending || actionLocks.current.remove) return;
    setMemberToRemove(null);
    setRemoveError(undefined);
  }

  async function confirmRemoval() {
    if (!memberToRemove || memberToRemove.role === "owner" || removeMember.isPending || actionLocks.current.remove) return;
    actionLocks.current.remove = true;
    setRemoveError(undefined);
    try {
      await removeMember.mutateAsync(memberToRemove.id);
      setMemberToRemove(null);
      if (members.data?.items.length === 1 && page > 1) setPage(page - 1);
      toast.success("Đã xóa thành viên khỏi tổ chức");
    } catch (error) {
      setRemoveError(errorMessage(error));
    } finally { actionLocks.current.remove = false; }
  }

  return <div className="space-y-6 text-[#14213d]">
    <section className="flex flex-wrap items-end justify-between gap-5">
      <div><p className="mb-2 text-[12px] font-bold uppercase tracking-[.1em] text-[#2864dc]">Quản lý tổ chức</p><h1 className="m-0 text-[clamp(28px,3vw,40px)] font-bold tracking-[-.04em]">Thành viên & lời mời</h1><p className="mt-2 max-w-[670px] text-[14px] leading-6 text-[#6b778c]">Quản lý quyền truy cập của đội ngũ trong {organizationName}.</p></div>
      <div className="flex flex-col items-start gap-2 sm:items-end">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="default" type="button" onClick={openInternal}><UserRoundPlus className="h-4 w-4" aria-hidden="true" />Tạo tài khoản nội bộ</Button>
          <Button variant="outline" size="default" type="button" onClick={() => isFull ? setShowCapacity(true) : setShowInvite(true)} ><Icon name="mail" className="h-4 w-4" />Mời qua email</Button>
        </div>
        {quota && <span className={`text-[12px] ${isFull ? "font-semibold text-[#91621c]" : "text-[#6b778c]"}`}>{usedSeats}/{quota.limit} chỗ đã sử dụng · {planName}</span>}
      </div>
    </section>

    <section className="grid gap-3 md:grid-cols-3" aria-label="Tổng quan thành viên">
      <div className="rounded-2xl border border-[#dfe7f2] bg-white p-5 shadow-[0_16px_38px_-32px_#213b6d]"><span className="text-[13px] text-[#64748b]">Thành viên</span><strong className="mt-2 block text-[30px] leading-none">{members.data?.total ?? "—"}</strong><p className="mb-0 mt-2 text-[12px] text-[#8190a4]">Đang thuộc tổ chức</p></div>
      <div className="rounded-2xl border border-[#f1e5ca] bg-[#fffbf3] p-5"><span className="text-[13px] text-[#876936]">Lời mời</span><strong className="mt-2 block text-[30px] leading-none">{invitations.data?.total ?? "—"}</strong><p className="mb-0 mt-2 text-[12px] text-[#947b53]">Tổng lời mời đã tạo</p></div>
      <div className="rounded-2xl border border-[#dce7f9] bg-[#f5f9ff] p-5"><span className="text-[13px] text-[#51709e]">Chỗ trong gói</span><strong className="mt-2 block text-[30px] leading-none">{quota ? `${usedSeats}/${quota.limit}` : "—"}</strong><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#dce8f8]"><div className={`h-full rounded-full ${isFull ? "bg-[#d99a2b]" : "bg-[#2864dc]"}`} style={{ width: quota ? `${Math.min(100, usedSeats / Math.max(1, quota.limit) * 100)}%` : "0%" }} /></div>{quota && <p className="mb-0 mt-2 text-[12px] text-[#64748b]">{quota.count} thành viên (gồm chủ tổ chức) · {quota.pending ?? 0} lời mời đang chờ, chỉ tính chỗ khi được chấp nhận</p>}</div>
    </section>
    {isFull && <p className="rounded-xl border border-[#f1dfb5] bg-[#fff9e9] px-4 py-3 text-[13px] text-[#765b28]">Tổ chức đã hết chỗ. {(quota?.pending ?? 0) > 0 ? "Các lời mời đang chờ chỉ nhận được khi có chỗ trống. Xóa bớt thành viên hoặc " : "Bạn có thể "}<Link href="/pricing" className="font-semibold underline">xem các gói dịch vụ</Link> để tăng hạn mức.</p>}
    {showCapacity && <MemberCapacityDialog subscription={subscription.data} onClose={() => setShowCapacity(false)} onManage={(next) => { setShowCapacity(false); changeTab(next); }} />}

    <section className="overflow-hidden rounded-2xl border border-[#e1e7f0] bg-white shadow-[0_24px_55px_-48px_#17335f]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e9edf3] px-5 pt-4 sm:px-6">
        <div className="flex gap-6" role="tablist" aria-label="Danh sách tổ chức">
          <button type="button" role="tab" aria-selected={tab === "members"} onClick={() => changeTab("members")} className={`border-b-2 pb-4 text-[14px] font-semibold ${tab === "members" ? "border-[#2864dc] text-[#1d53b9]" : "border-transparent text-[#748197]"}`}>Thành viên</button>
          <button type="button" role="tab" aria-selected={tab === "invitations"} onClick={() => changeTab("invitations")} className={`border-b-2 pb-4 text-[14px] font-semibold ${tab === "invitations" ? "border-[#2864dc] text-[#1d53b9]" : "border-transparent text-[#748197]"}`}>Lời mời</button>
        </div>
        <label className="mb-3 flex min-h-10 items-center gap-2 rounded-lg border border-[#dde5ef] bg-[#fbfcfe] px-3 text-[#8b99aa]"><Icon name="search" className="h-4 w-4" /><span className="sr-only">Tìm theo tên hoặc email</span><input className="w-[min(220px,44vw)] bg-transparent text-[13px] text-[#14213d] outline-none" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm trên trang này..." /></label>
      </div>
      {current.isLoading ? <div className="p-12 text-center text-[14px] text-[#6b778c]" aria-busy="true">Đang tải dữ liệu...</div> : current.error ? <div className="p-9 text-center"><p className="text-[14px] text-[#a23a4d]">{errorMessage(current.error)}</p><Button variant="outline" size="sm"  type="button" onClick={() => current.refetch()}>Thử lại</Button></div> : !filtered?.length ? <div className="px-6 py-16 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-[#edf3ff] text-[#2864dc]"><Icon name={tab === "members" ? "team" : "mail"} className="h-6 w-6" /></span><h2 className="mb-0 mt-4 text-[17px]">{search ? "Không tìm thấy kết quả" : tab === "members" ? "Chưa có thành viên" : "Chưa có lời mời"}</h2><p className="mt-2 text-[13px] text-[#718096]">{search ? "Thử từ khóa khác hoặc xóa bộ lọc." : tab === "members" ? "Thành viên được mời sẽ hiển thị tại đây sau khi chấp nhận." : "Mời đồng đội tham gia tổ chức để bắt đầu cộng tác."}</p></div> : tab === "members" ? <MemberTable members={(members.data?.items ?? []).filter((item) => filtered.includes(item))} removing={removeMember.isPending ? removeMember.variables ?? null : null} onRemove={requestRemoval} onResetPassword={requestReset} /> : <InvitationTable invitations={(invitations.data?.items ?? []).filter((item) => filtered.includes(item))} revoking={revoking} onRevoke={revoke} />}
      {current.data && current.data.pages > 1 && <div className="flex items-center justify-between border-t border-[#e9edf3] px-6 py-4 text-[13px] text-[#738198]"><span>Trang {page} / {current.data.pages}</span><div className="flex gap-2"><Button variant="outline" size="sm" type="button"  disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Button><Button variant="outline" size="sm" type="button"  disabled={page >= current.data.pages} onClick={() => setPage(page + 1)}>Sau</Button></div></div>}
    </section>

    {showInvite && <InvitationFormDialog organizationName={organizationName} email={email} submitting={submitting} onEmailChange={setEmail} onSubmit={sendInvitation} onClose={() => setShowInvite(false)} />}
    {showInternal && <InternalMemberDialog organizationName={organizationName} accountDomain={members.data?.accountDomain} submitting={createInternal.isPending} error={internalError} credentials={createdCredentials} onSubmit={submitInternal} onClose={closeInternal} />}
    {memberToReset && <ResetMemberPasswordDialog member={memberToReset} busy={resetPassword.isPending} error={resetError} credentials={resetCredentials} onConfirm={confirmReset} onClose={closeReset} />}
    {memberToRemove && <RemoveMemberDialog member={memberToRemove} organizationName={organizationName} busy={removeMember.isPending} error={removeError} onConfirm={confirmRemoval} onClose={closeRemoval} />}
  </div>;
}
