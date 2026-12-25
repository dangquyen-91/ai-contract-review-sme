import type { NextRequest } from "next/server";
import { proxyExpertRatings } from "@/lib/api/expert-feedback-proxy";

export function GET(request: NextRequest) {
  return proxyExpertRatings(request);
}
