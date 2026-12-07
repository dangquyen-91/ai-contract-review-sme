import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';

const PLAN_CODE_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;
function load() {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(new URL('../schemas/plan-catalog.schema.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modules = { zod: { z }, '@/types/subscription': { PLAN_CODE_PATTERN } };
  vm.runInNewContext(code, { exports, require: (name) => modules[name] ?? {} });
  return exports;
}

const { createPlanFormSchema, toNewPlan, createPlanErrorField, groupDigits, trialFormSchema, trialChanges } = load();
const plans = [
  { code: 'personal_free', name: 'Cá nhân Miễn phí', audience: 'personal', price: 0 },
  { code: 'personal_pro', name: 'Cá nhân Pro', audience: 'personal', price: 99000 },
  { code: 'business_pro', name: 'Business Pro', audience: 'business', price: 999000 },
];
const valid = {
  code: 'business_enterprise', name: 'Doanh nghiệp Lớn', audience: 'business', price: '2499000',
  analysisLimit: '1200', draftingLimit: '600', chatLimit: '5000', memberLimit: '40', expertSupport: true,
};
const schema = createPlanFormSchema(plans);
/** The first message of each field, the one the form shows, when the form is invalid. */
function errorsOf(values) {
  const result = schema.safeParse({ ...valid, ...values });
  const errors = {};
  for (const issue of result.success ? [] : result.error.issues) errors[issue.path.join('.')] ??= issue.message;
  return errors;
}

test('a complete new plan is valid and becomes the request body with numbers', () => {
  assert.deepEqual(errorsOf({}), {});
  assert.deepEqual(JSON.parse(JSON.stringify(toNewPlan(schema.parse(valid)))), {
    code: 'business_enterprise', name: 'Doanh nghiệp Lớn', audience: 'business', price: 2499000,
    analysisLimit: 1200, draftingLimit: 600, chatLimit: 5000, memberLimit: 40, expertSupport: true,
  });
});

test('every empty field says what is missing', () => {
  const errors = errorsOf({ code: '', name: '', price: '', analysisLimit: '', draftingLimit: '', chatLimit: '', memberLimit: '' });
  assert.equal(errors.code, 'Vui lòng nhập mã gói.');
  assert.equal(errors.name, 'Vui lòng nhập tên gói.');
  assert.equal(errors.price, 'Vui lòng nhập giá gói.');
  assert.equal(errors.analysisLimit, 'Vui lòng nhập lượt rà soát.');
  assert.equal(errors.draftingLimit, 'Vui lòng nhập lượt soạn AI.');
  assert.equal(errors.chatLimit, 'Vui lòng nhập lượt chat.');
  assert.equal(errors.memberLimit, 'Vui lòng nhập số thành viên.');
});

test('the code format and the business trial code are rejected', () => {
  for (const code of ['Business_VIP', 'goi vip', 'gói_vip', '1business', 'ab']) {
    assert.match(errorsOf({ code }).code, /^Mã gói dài 3–40 ký tự/, code);
  }
  assert.equal(errorsOf({ code: 'business_trial' }).code, 'Gói dùng thử được hệ thống cấp, không dùng mã này.');
  assert.equal(errorsOf({ code: 'abc' }).code, undefined);
});

test('prices and limits must be whole numbers within range', () => {
  assert.equal(errorsOf({ price: '1999' }).price, 'Giá gói tối thiểu 2.000 đ.');
  assert.equal(errorsOf({ price: '2000' }).price, undefined);
  assert.equal(errorsOf({ price: '100000001' }).price, 'Giá gói tối đa 100.000.000 đ.');
  assert.equal(errorsOf({ price: '12.5' }).price, 'Giá gói phải là số nguyên, không âm.');
  assert.equal(errorsOf({ analysisLimit: '-1' }).analysisLimit, 'Lượt rà soát phải là số nguyên, không âm.');
  assert.equal(errorsOf({ memberLimit: '0' }).memberLimit, 'Số thành viên tối thiểu 1.');
  assert.equal(errorsOf({ memberLimit: '1001' }).memberLimit, 'Số thành viên tối đa 1.000.');
});

test('a code, a name in any letter case or a price of the same audience already used is rejected', () => {
  assert.equal(errorsOf({ code: 'business_pro' }).code, 'Mã gói này đã tồn tại. Vui lòng chọn mã khác.');
  assert.equal(errorsOf({ name: '  business PRO ' }).name, 'Tên gói này đã được dùng. Vui lòng chọn tên khác.');
  assert.match(errorsOf({ price: '999000' }).price, /^Business Pro cùng loại tài khoản đã có giá này/);
  assert.equal(errorsOf({ price: '99000' }).price, undefined);
});

test('a personal plan keeps one member and at least one drafting unit', () => {
  const personal = { audience: 'personal', price: '59000', memberLimit: '1', draftingLimit: '1' };
  assert.deepEqual(errorsOf(personal), {});
  assert.equal(errorsOf({ ...personal, memberLimit: '2' }).memberLimit, 'Gói cá nhân chỉ có 1 thành viên.');
  assert.equal(errorsOf({ ...personal, draftingLimit: '0' }).draftingLimit, 'Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng.');
});

test('server errors are shown under the field they concern', () => {
  assert.equal(createPlanErrorField('PLAN_CODE_TAKEN', 'Mã gói này đã tồn tại.'), 'code');
  assert.equal(createPlanErrorField('PLAN_NAME_TAKEN', 'Tên gói này đã được dùng.'), 'name');
  assert.equal(createPlanErrorField(undefined, 'Mỗi gói cùng loại tài khoản phải có giá khác nhau, vì hệ thống dựa vào giá để xác định nâng hay hạ gói.'), 'price');
  assert.equal(createPlanErrorField(undefined, 'Giá gói trả phí tối thiểu 2.000 đồng.'), 'price');
  assert.equal(createPlanErrorField(undefined, 'Gói cá nhân chỉ có 1 thành viên.'), 'memberLimit');
  assert.equal(createPlanErrorField(undefined, 'Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng.'), 'draftingLimit');
  assert.equal(createPlanErrorField('PLAN_PAYMENT_IN_PROGRESS', 'Đang có đơn thanh toán chưa hoàn tất.'), null);
});

test('amounts are shown grouped by thousands while typing', () => {
  assert.equal(groupDigits('100000'), '100.000');
  assert.equal(groupDigits('1.000.000.000'), '1.000.000.000');
  assert.equal(groupDigits('0099a000'), '99.000');
  assert.equal(groupDigits('0'), '0');
  assert.equal(groupDigits(''), '');
});

const trial = { durationDays: '7', analysisLimit: '5', draftingLimit: '5', chatLimit: '30', memberLimit: '3' };
function trialErrorsOf(values) {
  const result = trialFormSchema.safeParse({ ...trial, ...values });
  const errors = {};
  for (const issue of result.success ? [] : result.error.issues) errors[issue.path.join('.')] ??= issue.message;
  return errors;
}

test('the trial lasts 1 to 30 days and keeps its seats between 1 and 1.000', () => {
  assert.deepEqual(trialErrorsOf({}), {});
  assert.equal(trialErrorsOf({ durationDays: '1' }).durationDays, undefined);
  assert.equal(trialErrorsOf({ durationDays: '30' }).durationDays, undefined);
  assert.equal(trialErrorsOf({ durationDays: '0' }).durationDays, 'Số ngày dùng thử tối thiểu 1 ngày.');
  assert.equal(trialErrorsOf({ durationDays: '31' }).durationDays, 'Số ngày dùng thử tối đa 30 ngày.');
  assert.equal(trialErrorsOf({ durationDays: '' }).durationDays, 'Vui lòng nhập số ngày dùng thử.');
  assert.equal(trialErrorsOf({ memberLimit: '0' }).memberLimit, 'Số thành viên tối thiểu 1.');
});

test('the trial needs at least one review, drafting or chat unit', () => {
  assert.equal(trialErrorsOf({ analysisLimit: '0', draftingLimit: '0', chatLimit: '0' }).analysisLimit, 'Gói dùng thử cần ít nhất 1 lượt rà soát, soạn hoặc chat.');
  assert.deepEqual(trialErrorsOf({ analysisLimit: '0', draftingLimit: '0', chatLimit: '1' }), {});
});

test('only the trial fields the Manager changed are sent, as numbers', () => {
  const current = { durationDays: 7, analysisLimit: 5, draftingLimit: 5, chatLimit: 30, memberLimit: 3 };
  assert.deepEqual(JSON.parse(JSON.stringify(trialChanges({ ...trial, durationDays: '14', memberLimit: '5' }, current))), { durationDays: 14, memberLimit: 5 });
  assert.deepEqual(JSON.parse(JSON.stringify(trialChanges(trial, current))), {});
});
