const test = require("node:test");
const assert = require("node:assert/strict");

const {
  getSponsorWhatsappContact
} = require("../utils/sponsor-contact");

test("does not expose WhatsApp when direct-referral sharing is not enabled", () => {
  assert.equal(
    getSponsorWhatsappContact({
      whatsapp: "+243 800 000 000",
      whatsapp_visible_to_direct_referrals: false
    }),
    null
  );
});

test("exposes a trimmed WhatsApp number only after explicit consent", () => {
  assert.equal(
    getSponsorWhatsappContact({
      whatsapp: "  +243 800 000 000  ",
      whatsapp_visible_to_direct_referrals: true
    }),
    "+243 800 000 000"
  );
});

test("does not expose an empty WhatsApp number even when sharing is enabled", () => {
  assert.equal(
    getSponsorWhatsappContact({
      whatsapp: "   ",
      whatsapp_visible_to_direct_referrals: true
    }),
    null
  );
});
