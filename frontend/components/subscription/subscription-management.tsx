"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/shared/confirm-action-dialog";
import { useSubscriptionManagement } from "@/hooks/subscription/use-subscription-management";
import { useSubscriptionPlans } from "@/hooks/subscription/use-subscription-plans";
import type { SubscriptionPlan, UsageCounter } from "@/types/subscription";
import { PaymentHistory } from "./payment-history";
import { TopUpPacks } from "./top-up-packs";
import { RenewalAction } from "./renewal-action";
import { subscriptionPlansHref } from "@/lib/subscription/plans-link";

const bonusNote = (counter?: UsageCounter) =>
  counter?.bonus ? ` (gồm ${counter.bonus} lượt mua thêm)` : "";

const date = (value: string) =>
  new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

/**
 * One quota with the number that matters in bold. Remaining quotas turn amber
 * at 20% or less; `usage` tiles (members) count up and turn amber when full.
 */
function QuotaTile({
  label,
  remaining,
  limit,
  note,
  suffix = "còn lại",
  usage = false,
}: {
  label: string;
  remaining: number;
  limit: number;
  note?: string;
  suffix?: string;
  usage?: boolean;
}) {
  const low = limit > 0 && (usage ? remaining >= limit : remaining / limit <= 0.2);
  return (
    <div className={`rounded-lg border p-3 ${low ? "border-amber-300 bg-amber-50" : "border-border bg-muted/30"}`}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="m-0 mt-1">
        <span className={`text-xl font-semibold tabular-nums ${low ? "text-amber-800" : "text-foreground"}`}>
          {remaining.toLocaleString("vi-VN")}
        </span>
        <span className="text-muted-foreground"> / {limit.toLocaleString("vi-VN")} {suffix}</span>
        {note && <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

/** `readOnly`: an organization member who is not the Owner sees the plan and quota only. */
export function SubscriptionManagement({ orgId, readOnly = false }: { orgId: string; readOnly?: boolean }) {
  const { subscription, schedule, cancel } = useSubscriptionManagement(orgId);
  const plans = useSubscriptionPlans();
  const [action, setAction] = useState<SubscriptionPlan | "cancel" | null>(
    null,
  );
  const lock = useRef(false);
  const pending = schedule.isPending || cancel.isPending;
  const current = subscription.data;
  const targets =
    plans.data?.filter(
      (plan) =>
        current?.plan &&
        plan.audience === current.plan.audience &&
        plan.price < current.plan.price,
    ) ?? [];
  return (
    <>
      <section className="mt-6 rounded-xl border border-border bg-card p-5 text-card-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Gói dịch vụ hiện tại</h2>
          <Button variant="outline" size="sm" asChild>
            <Link href={subscriptionPlansHref}>Xem các gói</Link>
          </Button>
        </div>
        {subscription.isPending ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Đang tải gói dịch vụ…
          </p>
        ) : subscription.error ? (
          <div role="alert" className="mt-3 text-sm text-destructive">
            {subscription.error.message}{" "}
            <Button variant="link" onClick={() => subscription.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : (
          current && (
            <div className="mt-3 space-y-4 text-sm">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="m-0 text-lg font-semibold text-foreground">
                  {current.plan?.name ?? "Chưa có gói đang hoạt động"}
                </p>
                {current.endsAt && (
                  <p className="m-0 text-muted-foreground">
                    Kết thúc kỳ:{" "}
                    <strong className="font-semibold text-foreground">{date(current.endsAt)}</strong>
                  </p>
                )}
                {current.plan && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {current.plan.audience === "personal" ? "Hạn mức cá nhân" : "Dùng chung trong tổ chức"}
                  </span>
                )}
              </div>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <QuotaTile
                  label="Rà soát"
                  remaining={current.analysis.available}
                  limit={current.analysis.limit}
                  note={`1 lượt/${current.reviewPagesPerUnit || 5} trang${bonusNote(current.analysis)}`}
                />
                <QuotaTile
                  label="Chat"
                  remaining={current.chat.available}
                  limit={current.chat.limit}
                  note={bonusNote(current.chat).trim() || undefined}
                />
                {current.plan && (
                  <QuotaTile
                    label="Soạn AI / kiểm tra điều khoản"
                    remaining={current.drafting?.available ?? 0}
                    limit={current.drafting?.limit ?? 0}
                    note={bonusNote(current.drafting).trim() || undefined}
                  />
                )}
                {current.plan?.audience === "business" && (
                  <QuotaTile
                    label="Thành viên"
                    remaining={current.members.count}
                    limit={current.members.limit}
                    suffix="đang dùng"
                    usage
                  />
                )}
              </dl>
              {current.trial && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
                  <p>
                    Tổ chức đang dùng thử đến <strong>{date(current.trial.endsAt)}</strong>. Sau đó cần
                    gói trả phí để tiếp tục dùng AI.
                  </p>
                  {!readOnly && (
                    <Button asChild size="sm">
                      <Link href={subscriptionPlansHref}>Chọn gói</Link>
                    </Button>
                  )}
                </div>
              )}
              {!readOnly && (
                <RenewalAction
                  renewal={current.renewal}
                  planName={(code) => plans.data?.find((plan) => plan.code === code)?.name ?? code}
                />
              )}
              {current.scheduledDowngrade && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3">
                  <p>
                    Đã lên lịch chuyển sang{" "}
                    <strong>
                      {plans.data?.find(
                        (plan) =>
                          plan.code === current.scheduledDowngrade?.planCode,
                      )?.name ?? current.scheduledDowngrade.planCode}
                    </strong>{" "}
                    từ {date(current.scheduledDowngrade.effectiveAt)}.
                  </p>
                  {!readOnly && (
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() => {
                        cancel.reset();
                        setAction("cancel");
                      }}
                    >
                      Hủy lịch hạ gói
                    </Button>
                  )}
                </div>
              )}
              {plans.error && (
                <p role="alert">
                  Không tải được các gói.{" "}
                  <Button variant="link" onClick={() => plans.refetch()}>
                    Thử lại
                  </Button>
                </p>
              )}
              {readOnly && (
                <p className="rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">
                  Chỉ chủ tổ chức được đổi gói, mua thêm lượt và xem lịch sử thanh toán.
                  Hãy liên hệ chủ tổ chức nếu cần thêm hạn mức.
                </p>
              )}
              {!readOnly && current.status === "active" && targets.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {targets.map((plan) => (
                    <Button
                      key={plan.code}
                      variant="outline"
                      disabled={
                        pending || current.members.count > plan.memberLimit
                      }
                      onClick={() => {
                        schedule.reset();
                        setAction(plan);
                      }}
                    >
                      Hạ xuống {plan.name}
                      {current.members.count > plan.memberLimit
                        ? ` (tối đa ${plan.memberLimit} thành viên)`
                        : ""}
                    </Button>
                  ))}
                </div>
              )}
              {!readOnly && current.plan && current.plan.price > 0 && (
                <p className="text-xs leading-5 text-muted-foreground">
                  Hạ gói chỉ chọn gói cho kỳ tới và có hiệu lực khi kỳ hiện tại kết
                  thúc; bạn thanh toán gói đó khi gia hạn và có thể hủy lịch trước đó.
                </p>
              )}
            </div>
          )
        )}
        {action && (
          <ConfirmActionDialog
            title={
              action === "cancel" ? "Hủy lịch hạ gói?" : "Đặt lịch hạ gói?"
            }
            description={
              action === "cancel"
                ? "Lịch hạ gói hiện tại sẽ được gỡ bỏ. Gói đang sử dụng giữ nguyên đến hết kỳ."
                : `Chuyển sang ${action.name} sau các kỳ đã thanh toán. Hạn mức hiện tại không thay đổi ngay.`
            }
            confirmLabel={
              action === "cancel" ? "Hủy lịch hạ gói" : "Đặt lịch hạ gói"
            }
            pending={pending}
            error={
              (action === "cancel" ? cancel.error : schedule.error)?.message
            }
            onCancel={() => setAction(null)}
            onConfirm={async () => {
              if (lock.current) return;
              lock.current = true;
              try {
                if (action === "cancel") await cancel.mutateAsync();
                else await schedule.mutateAsync(action.code);
                setAction(null);
                toast.success("Đã cập nhật lịch hạ gói.");
              } catch {
                /* Keep error visible for retry. */
              } finally {
                lock.current = false;
              }
            }}
          />
        )}
      </section>
      {!readOnly && current && <TopUpPacks orgId={orgId} current={current} />}
      {!readOnly && (
        <div className="mt-6">
          <PaymentHistory orgId={orgId} />
        </div>
      )}
    </>
  );
}
