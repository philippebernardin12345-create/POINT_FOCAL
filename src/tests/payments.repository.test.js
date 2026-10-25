const test = require("node:test");
const assert = require("node:assert/strict");

const dbPath = require.resolve("../config/db");
const previousDbModule = require.cache[dbPath];

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query() {
      throw new Error("savePayment should use the transaction client");
    }
  }
};

const repository = require("../modules/payments/payments.repository");

test("savePayment records a verified Victory payment as validated", async () => {
  let queryCall;
  const client = {
    async query(sql, values) {
      queryCall = { sql, values };
      return {
        rows: [{
          tx_status: "validated",
          validated_at: "2026-10-25T12:00:00.000Z",
          amount_required: "2.03",
          amount_paid: "2.5",
          opportunity_id: "va-opportunity"
        }]
      };
    }
  };

  const payment = await repository.savePayment(
    "user-1",
    "campaign-1",
    "va-opportunity",
    "0x" + "a".repeat(64),
    "0x" + "b".repeat(40),
    2.5,
    2.03,
    { client }
  );

  assert.equal(payment.tx_status, "validated");
  assert.ok(payment.validated_at);
  assert.equal(payment.amount_required, "2.03");
  assert.equal(payment.amount_paid, "2.5");
  assert.equal(payment.opportunity_id, "va-opportunity");
  assert.match(queryCall.sql, /tx_status/i);
  assert.match(queryCall.sql, /validated_at/i);
  assert.match(queryCall.sql, /'validated'/i);
  assert.match(queryCall.sql, /NOW\(\)/i);
  assert.deepEqual(queryCall.values, [
    "user-1",
    "campaign-1",
    "va-opportunity",
    "0x" + "a".repeat(64),
    "0x" + "b".repeat(40),
    2.5,
    2.03
  ]);
});

test.after(() => {
  delete require.cache[require.resolve("../modules/payments/payments.repository")];
  if (previousDbModule) require.cache[dbPath] = previousDbModule;
  else delete require.cache[dbPath];
});
