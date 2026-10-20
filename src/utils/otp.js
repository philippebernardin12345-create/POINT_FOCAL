const crypto = require("crypto");

function hashOtp(otp, secret) {
  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
    throw new TypeError("OTP must contain exactly six digits.");
  }
  if (typeof secret !== "string" || secret.trim().length < 32) {
    throw new Error("A strong secret is required to hash OTP values.");
  }
  return crypto.createHmac("sha256", secret).update(otp).digest("hex");
}

module.exports = { hashOtp };
