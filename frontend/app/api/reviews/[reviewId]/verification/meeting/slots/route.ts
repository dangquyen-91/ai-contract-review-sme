import type { NextRequest } from "next/server";
import { proxyExpertConsultation } from "@/lib/api/expert-consultation-proxy";

export async function GET(request: NextRequest, context: { params: Promise<{ reviewId: string }> }) {
  const { reviewId } = await context.params;
  return proxyExpertConsultation(request, reviewId, "GET", "meeting/slots");
}
