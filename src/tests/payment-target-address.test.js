const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.BSC_RPC_URL =
  process.env.BSC_RPC_URL || "https://bsc-dataseed.binance.org/";
process.env.USDT_BEP20_CONTRACT =
  process.env.USDT_BEP20_CONTRACT || "0x55d398326f99059ff775485246999027b3197955";

const { resolvePaymentTargetAddress } = require("../modules/payments/payments.service");

const officialAddress = "0x1111111111111111111111111111111111111111";
const otherAddress = "0x2222222222222222222222222222222222222222";

test("payment verification refuses to run without a server-configured recipient", () => {
  assert.throws(
    () => resolvePaymentTargetAddress(otherAddress, ""),
    (error) => error.statusCode === 503
  );
});

test("payment verification rejects a recipient supplied by the user if it differs from the official address", () => {
  assert.throws(
    () => resolvePaymentTargetAddress(otherAddress, officialAddress),
    /ne correspond pas/
  );
});

test("payment verification uses the server-configured recipient", () => {
  assert.equal(
    resolvePaymentTargetAddress(officialAddress, officialAddress),
    officialAddress
  );
});

test("payment verification uses the configured address when the client omits it", () => {
  assert.equal(
    resolvePaymentTargetAddress("", officialAddress),
    officialAddress
  );
});
