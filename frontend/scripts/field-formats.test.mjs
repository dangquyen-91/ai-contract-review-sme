import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load() {
  const exports = {};
  const source = ts.transpileModule(
    fs.readFileSync(new URL('../lib/contract-drafts/field-formats.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  vm.runInNewContext(source, { exports, require: () => ({}) });
  return exports;
}

const { fieldFormatError, fieldInputHint } = load();
const check = (key, value, kind = 'text') => fieldFormatError({ key, label: 'Mục', kind }, value);

test('the field dialog accepts well-formed values', () => {
  for (const [key, value] of [
    ['companyTaxCode', '0312345678'], ['partnerIdentifier', '079195001234'], ['phone', '0901 234 567'],
    ['companyEmail', 'lienhe@congty.vn'], ['representative', 'Nguyễn Văn A'], ['reference', '01/2026/HĐLĐ'],
    ['companyAddress', 'số 25 Lý Tự Trọng, phường Sài Gòn'], ['partnerGender', 'Nam'], ['scope', 'Bàn giao mã nguồn'],
  ]) assert.equal(check(key, value), null, `${key} = ${value}`);
});

test('the field dialog rejects numbers in text fields and text in number fields', () => {
  for (const [key, value, message] of [
    ['companyTaxCode', 'abc', 'chỉ gồm chữ số'], ['phone', '09abc', 'số điện thoại'],
    ['representative', 'Nguyen 123', 'không chứa chữ số'], ['priceInWords', '10 triệu', 'không chứa chữ số'],
    ['reference', 'abc', 'cần có chữ số'], ['companyAddress', 'jjjj, Phường Phú Thượng', 'ký tự thử'],
    ['companyEmail', 'abc@', 'email'],
  ]) assert.match(check(key, value) ?? '', new RegExp(message), `${key} = ${value}`);
  assert.equal(check('companyTaxCode', ''), null);
  assert.equal(check('price', 'abc', 'number'), null);
});

test('formatted fields get a matching keypad and example', () => {
  assert.equal(fieldInputHint('phone').inputMode, 'tel');
  assert.equal(fieldInputHint('companyEmail').inputMode, 'email');
  assert.match(fieldInputHint('reference').placeholder, /01\/2026/);
  assert.equal(Object.keys(fieldInputHint('scope')).length, 0);
});
