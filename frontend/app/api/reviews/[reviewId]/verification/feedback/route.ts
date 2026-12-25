import type { NextRequest } from "next/server";
import { proxyRequestFeedback } from "@/lib/api/expert-feedback-proxy";

type Context = { params: Promise<{ reviewId: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { reviewId } = await context.params;
  return proxyRequestFeedback(request, reviewId, "GET");
}

export async function PUT(request: NextRequest, context: Context) {
  const { reviewId } = await context.params;
  return proxyRequestFeedback(request, reviewId, "PUT");
}
