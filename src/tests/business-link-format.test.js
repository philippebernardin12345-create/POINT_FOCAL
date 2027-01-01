const assert = require("node:assert/strict");
const test = require("node:test");
const { compileBusinessLinkFormat, parseBusinessReferralLink } = require("../modules/payments/business-link-format");

test("extracts a referral from configured query and path formats", () => {
  assert.equal(parseBusinessReferralLink("https://a.example/join?ref={code}", "https://a.example/join?ref=alice-1").code, "alice-1");
  assert.equal(parseBusinessReferralLink("https://b.example/{code}/join", "https://b.example/alice-1/join").code, "alice-1");
});

test("rejects a different business and unexpected query parameters", () => {
  const format = "https://a.example/join?ref={code}";
  assert.throws(() => parseBusinessReferralLink(format, "https://b.example/join?ref=alice"));
  assert.throws(() => parseBusinessReferralLink(format, "https://a.example/join?ref=alice&ref=bob"));
});

test("rejects templates that place the code in the hostname or repeat it", () => {
  assert.throws(() => compileBusinessLinkFormat("https://{code}.example/join"));
  assert.throws(() => compileBusinessLinkFormat("https://a.example/{code}?ref={code}"));
});
