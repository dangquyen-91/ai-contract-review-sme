import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("../lib/organizations/industry.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { industryLabel, industryValue } = exports;
const options = [{ code: "fnb", name: "Ăn uống (F&B)" }, { code: "retail", name: "Bán lẻ" }];

test("a catalog industry is saved as its code, whatever the spacing or case", () => {
  assert.equal(industryValue("Bán lẻ", options), "retail");
  assert.equal(industryValue("  bán   LẺ ", options), "retail");
  assert.equal(industryValue("retail", options), "retail");
});

test("an industry typed by hand is saved as written, with spacing tidied", () => {
  assert.equal(industryValue("  Xây   dựng dân dụng ", options), "Xây dựng dân dụng");
  assert.equal(industryValue("Bán lẻ thời trang", options), "Bán lẻ thời trang");
});

test("a stored code is shown by name; typed text and empty values as they are", () => {
  assert.equal(industryLabel("fnb", options), "Ăn uống (F&B)");
  assert.equal(industryLabel("Xây dựng dân dụng", options), "Xây dựng dân dụng");
  assert.equal(industryLabel(null, options), "");
  assert.equal(industryLabel("retail", []), "retail");
});
