import { NextRequest } from "next/server";
import { proxyCriteriaSet } from "@/lib/api/criteria-set-proxy";

type Context = { params: Promise<{ path?: string[] }> };

async function handle(request: NextRequest, context: Context) {
  return proxyCriteriaSet(request, (await context.params).path ?? []);
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
