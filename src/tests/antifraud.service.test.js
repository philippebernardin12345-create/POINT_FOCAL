const test = require("node:test");
const assert = require("node:assert/strict");
const service = require("../modules/antifraud/antifraud.service");

test("normalizes and HMAC-hashes registration signals", () => {
  assert.equal(service.normalizeEmail("  User@Example.COM "), "user@example.com");
  assert.equal(service.normalizeWhatsapp("+243 812-345-678"), "243812345678");
  const signals = service.buildSignalHashes({
    email: "User@Example.COM", whatsapp: "+243 812-345-678",
    ip: "203.0.113.4", installationId: "install-1", userAgent: "Browser/1"
  }, "a-secret-key-that-is-at-least-16");
  assert.match(signals.emailHash, /^[a-f0-9]{64}$/);
  assert.notEqual(signals.emailHash, "user@example.com");
  assert.equal(signals.emailHash, service.buildSignalHashes({
    email: "user@example.com", whatsapp: "243812345678",
    ip: "203.0.113.4", installationId: "install-1", userAgent: "Browser/1"
  }, "a-secret-key-that-is-at-least-16").emailHash);
});

test("does not block on a shared IP signal alone at ordinary volumes", () => {
  const result = service.assessRisk({ ip_attempts: 15 });
  assert.equal(result.allowed, true);
});

test("blocks high single-signal bursts and combined multi-signal bursts", () => {
  assert.equal(service.assessRisk({ email_attempts: 5 }).blocked, true);
  assert.equal(service.assessRisk({ whatsapp_attempts: 5 }).blocked, true);
  assert.equal(service.assessRisk({ installation_attempts: 6 }).blocked, true);
  assert.equal(service.assessRisk({ email_attempts: 3, whatsapp_attempts: 3, ip_attempts: 10 }).blocked, true);
});

test("allows a normal first attempt", () => {
  assert.deepEqual(service.assessRisk({}), { allowed: true, blocked: false, score: 0, reasons: [] });
});
