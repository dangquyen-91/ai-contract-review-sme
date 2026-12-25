import type { NextRequest } from "next/server";
import { proxyManagedFeedback } from "@/lib/api/expert-feedback-proxy";

export function GET(request: NextRequest) {
  return proxyManagedFeedback(request);
}
