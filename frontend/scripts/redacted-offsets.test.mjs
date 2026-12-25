import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../lib/review/redacted-offsets.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { mappableSpans, toDisplayOffset, toDisplayRange } = exports;

// Source: 'STK: 0071000123456\nCCCD: 079203001234\nĐiều 1. Thanh toán'
// Shown:  'STK: •••• •••• 3456\nCCCD: •••• •••• ••••\nĐiều 1. Thanh toán'
const source = 'STK: 0071000123456\nCCCD: 079203001234\nĐiều 1. Thanh toán';
const shown = 'STK: •••• •••• 3456\nCCCD: •••• •••• ••••\nĐiều 1. Thanh toán';
const spans = mappableSpans([
  { type: 'national_id', start: 26, end: 40, sourceStart: 25, sourceEnd: 37 },
  { type: 'bank_account', start: 5, end: 19, sourceStart: 5, sourceEnd: 18 },
]);

test('Offsets after hidden values shift by the length difference of each replacement', () => {
  const clauseStart = source.indexOf('Điều 1');
  const { start, end } = toDisplayRange(clauseStart, source.length, spans);
  assert.equal(shown.slice(start, end), 'Điều 1. Thanh toán');
  assert.equal(toDisplayOffset(0, spans, 'start'), 0);
  assert.equal(toDisplayOffset(5, spans, 'start'), 5);
  assert.equal(toDisplayOffset(18, spans, 'end'), 19);
});

test('A range that starts or ends inside a hidden value covers the whole replacement', () => {
  const { start, end } = toDisplayRange(source.indexOf('079'), source.lastIndexOf('1234') + 2, spans);
  assert.equal(shown.slice(start, end), '•••• •••• ••••');
  const line = toDisplayRange(source.indexOf('CCCD'), source.indexOf('\nĐiều'), spans);
  assert.equal(shown.slice(line.start, line.end), 'CCCD: •••• •••• ••••');
});

test('Spans without source offsets cannot be mapped; no spans map offsets unchanged', () => {
  assert.equal(mappableSpans([{ type: 'phone', start: 0, end: 4 }]), null);
  assert.deepEqual({ ...toDisplayRange(3, 9, mappableSpans(undefined)) }, { start: 3, end: 9 });
});
