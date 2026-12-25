import type { NextRequest } from "next/server";
import { proxyExpertChatTicket } from "@/lib/api/expert-consultation-proxy";

type Context = { params: Promise<{ reviewId: string }> };

export async function POST(request: NextRequest, context: Context) {
  const { reviewId } = await context.params;
  return proxyExpertChatTicket(request, reviewId);
}
