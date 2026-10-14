const crypto = require("crypto");
const repository = require("./antifraud.repository");

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}
function normalizeWhatsapp(value) {
  return String(value || "").replace(/[^0-9]/g, "");
}
function hashSignal(value, secret) {
  if (!value) return null;
  return crypto.createHmac("sha256", secret).update(String(value)).digest("hex");
}
function buildSignalHashes({ email, whatsapp, ip, installationId, userAgent }, secret) {
  return {
    emailHash: hashSignal(normalizeEmail(email), secret),
    whatsappHash: hashSignal(normalizeWhatsapp(whatsapp), secret),
    ipHash: hashSignal(ip, secret),
    installationHash: hashSignal(installationId, secret),
    userAgentHash: hashSignal(String(userAgent || "").slice(0, 512), secret)
  };
}
function assessRisk(counts = {}) {
  const emailAttempts = Number(counts.email_attempts || 0);
  const phoneAttempts = Number(counts.whatsapp_attempts || 0);
  const ipAttempts = Number(counts.ip_attempts || 0);
  const installAttempts = Number(counts.installation_attempts || 0);
  const browserAttempts = Number(counts.browser_attempts || 0);
  const reasons = [];
  let score = 0;
  if (emailAttempts >= 3) { score += 2; reasons.push("email_burst"); }
  if (phoneAttempts >= 3) { score += 2; reasons.push("whatsapp_burst"); }
  if (installAttempts >= 3) { score += 2; reasons.push("installation_burst"); }
  if (ipAttempts >= 10) { score += 1; reasons.push("ip_burst"); }
  if (browserAttempts >= 15) { score += 1; reasons.push("browser_burst"); }
  const blocked = emailAttempts >= 5 || phoneAttempts >= 5 ||
    installAttempts >= 6 || ipAttempts >= 30 || score >= 5;
  return { allowed: !blocked, blocked, score, reasons };
}
async function inspectRegistrationAttempt(input) {
  const secret = process.env.ANTIFRAUD_HASH_SECRET || process.env.JWT_SECRET;
  if (!secret || String(secret).length < 16) {
    const error = new Error("ANTIFRAUD_HASH_SECRET or a sufficiently long JWT_SECRET is required.");
    error.code = "ANTIFRAUD_SECRET_MISSING";
    throw error;
  }
  return repository.evaluateAndRecordRegistration(buildSignalHashes(input, String(secret)), assessRisk);
}
module.exports = { normalizeEmail, normalizeWhatsapp, buildSignalHashes, assessRisk, inspectRegistrationAttempt };
