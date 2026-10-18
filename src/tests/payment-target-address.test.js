const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.BSC_RPC_URL =
  process.env.BSC_RPC_URL || "https://bsc-dataseed.binance.org/";
process.env.USDT_BEP20_CONTRACT =
  process.env.USDT_BEP20_CONTRACT || "0x55d398326f99059ff775485246999027b3197955";

const { resolvePaymentTargetAddress } = require("../modules/payments/payments.service");

const addressA = "0x1111111111111111111111111111111111111111";
const addressB = "0x2222222222222222222222222222222222222222";

test("payment target is validated from the address supplied for this Victory account", () => {
  assert.equal(resolvePaymentTargetAddress(addressA), addressA);
  assert.equal(resolvePaymentTargetAddress(addressB), addressB);
});

test("payment target rejects a missing address", () => {
  assert.throws(
    () => resolvePaymentTargetAddress(""),
    /adresse cible/i
  );
});

test("payment target rejects malformed addresses", () => {
  assert.throws(
    () => resolvePaymentTargetAddress("0x1234"),
    /adresse cible/i
  );
});
