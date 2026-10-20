const test = require("node:test");
const assert = require("node:assert/strict");

const { isValidPassword } = require("../utils/validators");
const { hashOtp } = require("../utils/otp");
const { isTokenVersionCurrent } = require("../utils/token-version");

test("password validation requires at least 12 characters by default", () => {
  assert.equal(isValidPassword("short-pass"), false);
  assert.equal(isValidPassword("long-enough-password"), true);
});

test("OTP storage value is a keyed digest, not the six digit code", () => {
  const otp = "123456";
  const digest = hashOtp(otp, "a-secure-test-secret-that-is-at-least-32-bytes");
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.notEqual(digest, otp);
  assert.equal(hashOtp(otp, "a-secure-test-secret-that-is-at-least-32-bytes"), digest);
  assert.throws(() => hashOtp("12345", "a-secure-test-secret-that-is-at-least-32-bytes"));
});

test("password change revokes prior user tokens while legacy version zero tokens remain valid", () => {
  assert.equal(isTokenVersionCurrent(undefined, 0), true);
  assert.equal(isTokenVersionCurrent(0, 0), true);
  assert.equal(isTokenVersionCurrent(0, 1), false);
  assert.equal(isTokenVersionCurrent("invalid", 0), false);
});
