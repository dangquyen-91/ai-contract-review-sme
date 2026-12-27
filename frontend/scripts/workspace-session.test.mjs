import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { withBackendHelper } from './fixtures/inline-backend.mjs';

function load(file, dependencies, globals = {}) {
  const exports = {};
  const source = withBackendHelper(ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText);
  vm.runInNewContext(source, { exports, Buffer, process: { env: {} },
    require: name => { if (!(name in dependencies)) throw new Error(`Unexpected module ${name}`); return dependencies[name]; }, ...globals });
  return exports;
}

function routeHarness() {
  const calls = [];
  const user = { id: "a".repeat(24), role: "staff", orgId: "b".repeat(24), organizationMembership: { orgId: "b".repeat(24), role: "staff" } };
  const route = load("../app/api/auth/[action]/route.ts", {
    "next/server": { NextRequest, NextResponse }, "node:crypto": {},
    "@/lib/auth/auth-session": { userSessionCookie: "lawscan_user", encodeSessionUser: value => Buffer.from(JSON.stringify(value)).toString("base64url") },
    "@/lib/auth/token-expiry": { tokenMaxAge: () => 900, rememberedCookieAge: () => ({ maxAge: 3600 }) },
    "@/lib/api/request-origin": { isSameOriginRequest: request => request.headers.get("origin") === "http://localhost" },
    "@/lib/auth/email-verification-session": {},
    "@/lib/auth/api-session": { getApiSession: async () => ({ user, accessToken: "verified" }) },
  }, { fetch: async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return { ok: true, status: 200, json: async () => ({ success: true, data: { user, accessToken: "access", refreshToken: "refresh" } }) };
  } });
  const context = action => ({ params: Promise.resolve({ action }) });
  return { calls,
    get: () => route.GET(new NextRequest("http://localhost/api/auth/workspace"), context("workspace")),
    post: (action, body) => route.POST(new NextRequest(`http://localhost/api/auth/${action}`, {
      method: "POST", headers: { origin: "http://localhost", cookie: "lawscan_refresh=old; lawscan_remember=1" }, body: JSON.stringify(body),
    }), context(action)),
  };
}

test("only Owner and Staff use organization dashboards; Manager navigation remains at system scope", () => {
  const organization = load("../lib/routing/organization-dashboard-route.ts", { "@/config/routes": { routes: {} } });
  for (const role of ["owner", "staff"]) assert.equal(organization.isOrganizationDashboardRole(role), true);
  for (const role of ["administrator", "manager", "expert", "user"]) assert.equal(organization.isOrganizationDashboardRole(role), false);
  const { permissions } = load("../config/permissions.ts", {});
  assert.equal(permissions.management("manager"), true);
  assert.equal(permissions.members("manager"), false);
  assert.equal(permissions.contracts("manager"), false);
  assert.equal(permissions.members("owner"), true);
  assert.equal(permissions.members("staff"), false);
});

test("workspace metadata comes from the verified backend session", async () => {
  const ctx = routeHarness();
  const response = await ctx.get();
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).data.organizationMembership.role, "staff");
});

test("there is no workspace switch: the action is unknown and refresh never forwards a workspace", async () => {
  const ctx = routeHarness();
  assert.equal((await ctx.post("workspace", { workspace: "personal" })).status, 404);
  assert.equal(ctx.calls.length, 0);
  const response = await ctx.post("refresh", { workspace: "personal" });
  assert.equal(response.status, 200);
  assert.deepEqual(ctx.calls[0].body, { refreshToken: "old" });
  assert.deepEqual((await response.json()).data, { refreshed: true });
});

const quotaLabel = load("../lib/workspace/quota-label.ts", {});

test("the quota panel shows the allowance of the account's only workspace", () => {
  let user = { organizationMembership: { orgId: "b", role: "staff" } };
  const workspaces = [
    { key: "organization", id: "b", name: "Công ty Minh Tâm", role: "staff", status: "active", plan: { code: "business_starter", name: "Starter" }, analysis: { available: 18, limit: 30 }, drafting: { available: 9, limit: 10 } },
    { key: "personal", id: "a", name: "Lê Thu Hà", role: null, status: "active", plan: { code: "personal_free", name: "Miễn phí" }, analysis: { available: 2, limit: 3 }, drafting: { available: 1, limit: 1 } },
  ];
  const { QuotaScopePicker } = load("../components/workspace/quota-scope-picker.tsx", {
    "react/jsx-runtime": jsxRuntime,
    "next/link": { default: ({ href, children }) => jsxRuntime.jsx("a", { href, children }) },
    "@/config/routes": { routes: { settings: "/settings", subscription: "/subscription" } },
    "@/components/layouts/dashboard/workspace-icon": { WorkspaceIcon: () => null },
    "@/hooks/dashboard/use-workspace-allowance": { useWorkspaceAllowance: () => ({ user, workspaces }) },
    "@/lib/workspace/quota-label": quotaLabel,
  });
  const render = kind => renderToStaticMarkup(jsxRuntime.jsx(QuotaScopePicker, { kind }));
  let html = render("analysis");
  assert.match(html, /Công ty Minh Tâm/);
  assert.match(html, /lượt rà soát còn lại của tổ chức/);
  assert.doesNotMatch(html, /Lê Thu Hà/);
  assert.match(render("drafting"), /aria-label="Còn 9\/10 lượt soạn thảo"/);
  Object.assign(workspaces[0], { status: "unsubscribed", plan: null });
  assert.match(render("drafting"), /Liên hệ chủ tổ chức/);
  workspaces[0].role = "owner";
  html = render("drafting");
  assert.doesNotMatch(html, /Liên hệ chủ tổ chức/);
  assert.match(html, /href="\/settings"/);
  assert.match(html, /href="\/subscription"/);
  workspaces[0].status = "expired";
  html = render("drafting");
  assert.match(html, /Gia hạn gói/);
  assert.doesNotMatch(html, /href="\/settings"/);
  user = { organizationMembership: null };
  html = render("analysis");
  assert.match(html, /Lê Thu Hà/);
  assert.match(html, /lượt rà soát còn lại của bạn/);
  user = undefined;
  assert.equal(render("analysis"), "");
});
