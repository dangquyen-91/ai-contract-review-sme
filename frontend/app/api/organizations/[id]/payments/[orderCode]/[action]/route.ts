import { NextRequest, NextResponse } from "next/server";
import { proxyPayment } from "@/lib/api/payment-proxy";

type Context = RouteContext<"/api/organizations/[id]/payments/[orderCode]/[action]">;

export async function POST(request: NextRequest, context: Context) {
  const { id, orderCode, action } = await context.params;
  if (action !== "sync" && action !== "cancel" && action !== "invoice-request") return NextResponse.json({ success: false }, { status: 404 });
  return proxyPayment(request, id, orderCode, action);
}

/** The receipt of a paid order. */
export async function GET(request: NextRequest, context: Context) {
  const { id, orderCode, action } = await context.params;
  if (action !== "receipt") return NextResponse.json({ success: false }, { status: 404 });
  return proxyPayment(request, id, orderCode, action);
}
