import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const ID = 'a'.repeat(24);
class NextResponse extends Response {
  static json(body, init) { return new NextResponse(JSON.stringify(body), init); }
}
function load(file, deps = {}, globals = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, { exports, require: (name) => deps[name] ?? {}, URL, Response, Set, AbortSignal, encodeURIComponent, ...globals });
  return exports;
}
/** The document route over a fake backend whose storage link is `url`. */
function documentRoute(url, storage) {
  const calls = [];
  const route = load('../app/api/organizations/[id]/verification/document/route.ts', {
    'next/server': { NextResponse },
    '@/lib/auth/api-session': { getApiSession: async () => ({ accessToken: 'secret' }) },
    '@/lib/api/backend': { backendApiUrl: (path) => `http://backend${path}` },
  }, {
    fetch: async (target, options) => {
      calls.push({ url: String(target), headers: options.headers });
      if (String(target).startsWith('http://backend'))
        return Response.json({ success: true, data: { url, fileName: 'giấy phép.pdf', mimeType: 'application/pdf' } });
      return storage(String(target));
    },
  });
  return { calls, get: (id = ID) => route.GET({ signal: undefined }, { params: Promise.resolve({ id }) }) };
}

test('license files are checked for type and size before sending', () => {
  const { licenseFileError } = load('../lib/organizations/verification.ts');
  assert.equal(licenseFileError({ type: 'application/pdf', size: 10 * 1024 * 1024 }), null);
  assert.match(licenseFileError({ type: 'application/pdf', size: 10 * 1024 * 1024 + 1 }), /10 MB/);
  assert.match(licenseFileError({ type: 'text/plain', size: 5 }), /PDF, PNG hoặc JPG/);
  assert.match(licenseFileError({ type: 'image/png', size: 0 }), /không có nội dung/);
});

test('the license opens inline and the access token never reaches storage', async () => {
  const { calls, get } = documentRoute('https://api.cloudinary.com/v1_1/x/raw/download', () => new Response('%PDF-'));
  const response = await get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'application/pdf');
  assert.match(response.headers.get('Content-Disposition'), /^inline/);
  assert.equal(calls[1].headers, undefined);
});

test('links and redirects outside storage are refused, as are malformed ids', async () => {
  const outside = documentRoute('https://evil.test/file', () => assert.fail('must not fetch'));
  assert.equal((await outside.get()).status, 502);
  const redirected = documentRoute('https://res.cloudinary.com/x', () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }));
  assert.equal((await redirected.get()).status, 502);
  assert.equal(redirected.calls.length, 2);
  assert.equal((await outside.get('bad')).status, 400);
});
