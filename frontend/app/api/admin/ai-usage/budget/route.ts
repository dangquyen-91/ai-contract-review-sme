import { proxyAdminOperation } from "@/lib/api/admin-operations-proxy";

export const PUT = (request: Request) => proxyAdminOperation(request, "/ai-usage/budget");
