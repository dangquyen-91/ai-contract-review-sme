import { PaymentReturnPage } from "@/components/subscription/payment-return-page";

export const metadata = { title: "Thanh toán thất bại | LawScan", robots: { index: false, follow: false } };

export default function FailedPaymentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <PaymentReturnPage searchParams={searchParams} failed />;
}
