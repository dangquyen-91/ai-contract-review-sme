import type { NextRequest } from "next/server";
import { proxyOwnSchedule } from "@/lib/api/expert-consultation-proxy";

export function GET(request: NextRequest) {
  return proxyOwnSchedule(request, "GET");
}

export function PUT(request: NextRequest) {
  return proxyOwnSchedule(request, "PUT");
}
