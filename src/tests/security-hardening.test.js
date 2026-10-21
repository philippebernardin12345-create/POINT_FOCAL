const test = require("node:test");
const assert = require("node:assert/strict");

const { isValidPassword } = require("../utils/validators");
const { hashOtp } = require("../utils/otp");
const { isTokenVersionCurrent } = require("../utils/token-version");
const { buildDatabaseSslOptions } = require("../utils/database-ssl");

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



test("database TLS validates by default and accepts a configured CA", () => {
  assert.deepEqual(buildDatabaseSslOptions({}), { rejectUnauthorized: true });
  const caLines = [
    "-----BEGIN CERTIFICATE-----",
    "ca-data",
    "-----END CERTIFICATE-----"
  ];
  const escapedCa = caLines.join(String.fromCharCode(92) + "n");
  assert.deepEqual(
    buildDatabaseSslOptions({ DATABASE_SSL_CA: escapedCa }),
    { rejectUnauthorized: true, ca: caLines.join("\n") }
  );
});

test("database TLS exception is limited to non-production CI test databases", () => {
  const ciTestEnv = {
    CI_ALLOW_UNVERIFIED_TEST_DB_TLS: "true",
    TEST_DATABASE_URL: "postgres://test",
    NODE_ENV: "test"
  };
  assert.deepEqual(buildDatabaseSslOptions(ciTestEnv), { rejectUnauthorized: false });
  assert.deepEqual(
    buildDatabaseSslOptions({ ...ciTestEnv, NODE_ENV: "production" }),
    { rejectUnauthorized: true }
  );
  assert.deepEqual(
    buildDatabaseSslOptions({ CI_ALLOW_UNVERIFIED_TEST_DB_TLS: "true", NODE_ENV: "test" }),
    { rejectUnauthorized: true }
  );
});
