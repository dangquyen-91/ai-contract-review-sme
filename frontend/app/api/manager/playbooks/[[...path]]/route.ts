import { NextRequest } from "next/server";
import { proxyPlaybook } from "@/lib/api/playbook-proxy";

type Context = { params: Promise<{ path?: string[] }> };

async function handle(request: NextRequest, context: Context) {
  return proxyPlaybook(request, (await context.params).path ?? []);
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
