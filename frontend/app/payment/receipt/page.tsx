import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PaymentReceiptView } from "@/components/subscription/payment-receipt";
import { getSession } from "@/lib/auth/session";
import { billingAccountId } from "@/lib/subscription/billing-account";

export const metadata = { title: "Biên nhận thanh toán | LawScan", robots: { index: false, follow: false } };

/** The receipt of a paid order, for the Owner or personal user who paid it. */
export default async function PaymentReceiptPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orderCode: raw } = await searchParams;
  const orderCode =
    typeof raw === "string" && /^[1-9]\d{0,15}$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
  const user = (await getSession())?.user ?? null;
  const accountId = user && billingAccountId(user);
  if (!orderCode || !user || !accountId)
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-[#dce4ef] bg-white p-7">
        <h1 className="text-2xl font-semibold">{orderCode ? "Đăng nhập để xem biên nhận" : "Liên kết biên nhận chưa hợp lệ"}</h1>
        <p className="mt-3 text-sm">
          {orderCode ? `Dùng đúng tài khoản đã thanh toán đơn #${orderCode}.` : "Hãy mở biên nhận từ lịch sử thanh toán."}
        </p>
        <Button asChild className="mt-5">
          <Link
            href={
              orderCode && !user
                ? `/login?returnTo=${encodeURIComponent(`/payment/receipt?orderCode=${orderCode}`)}`
                : "/pricing"
            }
          >
            {orderCode && !user ? "Đăng nhập" : "Xem gói dịch vụ"}
          </Link>
        </Button>
      </section>
    );
  return <PaymentReceiptView key={`${accountId}:${orderCode}`} email={user.email ?? ""} orgId={accountId} orderCode={orderCode} />;
}
