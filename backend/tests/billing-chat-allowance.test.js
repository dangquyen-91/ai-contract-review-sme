// Unit test cases for SUB-12 reviewChatLeft (UTCID01–UTCID06 in the test-case sheet).
// The chat questions a paid review includes are stored on the contract (allowance, used, reserved).
const { reviewChatLeft } = require('../dist/services/billing/contractCharge');

const NONE = { allowance: 0, used: 0, reserved: 0, available: 0 };

test('UTCID01: a contract without a paid review has no included chat', () => {
  expect(reviewChatLeft(undefined)).toEqual(NONE);
  expect(reviewChatLeft(null)).toEqual(NONE);
});

test('UTCID02: used and reserved questions are subtracted', () => {
  expect(reviewChatLeft({ allowance: 20, used: 5, reserved: 1 })).toEqual({ allowance: 20, used: 5, reserved: 1, available: 14 });
});

test('UTCID03: missing counters count as zero', () => {
  expect(reviewChatLeft({ allowance: 40 })).toEqual({ allowance: 40, used: 0, reserved: 0, available: 40 });
});

test('UTCID04: one question is left after 19 of 20', () => {
  expect(reviewChatLeft({ allowance: 20, used: 18, reserved: 1 }).available).toBe(1);
});

test('UTCID05: no question is left after 20 of 20', () => {
  expect(reviewChatLeft({ allowance: 20, used: 20, reserved: 0 }).available).toBe(0);
});

test('UTCID06: more questions than allowed never gives a negative number', () => {
  expect(reviewChatLeft({ allowance: 20, used: 19, reserved: 3 }).available).toBe(0);
});
