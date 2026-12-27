import { proxyAdminOperation } from "@/lib/api/admin-operations-proxy";

export const POST = (request: Request) => proxyAdminOperation(request, "/ai-usage/key-check");
