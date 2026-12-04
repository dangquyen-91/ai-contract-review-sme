"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { paymentMessage } from "@/lib/subscription/payment-state";
import type { PaymentOrder } from "@/types/payment";
import type { PaymentOrderView } from "./payment-order-card";
import { PaymentOrderDetails } from "./payment-order-details";
import { PaymentReceiptView } from "./payment-receipt";

export type OpenPaymentOrder = { order: PaymentOrder; view: PaymentOrderView };

/** The detail or the receipt of one order, shown over the payment history. */
export function PaymentOrderDialog({
  opened,
  orgId,
  email,
  onClose,
}: {
  opened: OpenPaymentOrder | null;
  orgId: string;
  email: string;
  onClose: () => void;
}) {
  const order = opened?.order;
  const receipt = opened?.view === "receipt";
  const message = order && paymentMessage(order);

  return (
    <Dialog open={Boolean(opened)} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        {order && (
          <>
            <DialogHeader className={receipt ? "sr-only" : undefined}>
              <DialogTitle>
                {receipt ? `Biên nhận đơn #${order.orderCode}` : `Đơn #${order.orderCode}`}
              </DialogTitle>
              {!receipt && message && (
                <DialogDescription>{message.title}</DialogDescription>
              )}
            </DialogHeader>
            {receipt ? (
              <PaymentReceiptView
                email={email}
                orgId={orgId}
                orderCode={order.orderCode}
                embedded
              />
            ) : (
              <>
                {message && (
                  <p className="text-sm leading-6 text-[#61708b]">{message.detail}</p>
                )}
                <PaymentOrderDetails order={order} email={email} />
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
