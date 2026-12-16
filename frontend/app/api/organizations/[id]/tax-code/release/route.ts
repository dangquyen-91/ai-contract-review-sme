import { NextRequest } from "next/server";
import { proxyOrganizationMutation } from "@/lib/api/organization-proxy";

/** A Manager takes a tax code back from an organization that does not own it. */
export async function POST(request: NextRequest, context: RouteContext<"/api/organizations/[id]/tax-code/release">) {
  return proxyOrganizationMutation(request, (await context.params).id, "/tax-code/release");
}
