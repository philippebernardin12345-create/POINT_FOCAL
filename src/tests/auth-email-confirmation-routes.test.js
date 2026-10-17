const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.JWT_SECRET = process.env.JWT_SECRET || "ci-only-test-secret-not-for-production";

const authRoutes = require("../modules/auth/auth.routes");

function routeFor(path) {
  return authRoutes.stack.find((layer) => layer.route?.path === path)?.route;
}

test("email confirmation by user ID is not exposed", () => {
  assert.equal(routeFor("/confirm-email/:userId"), undefined);
});

test("OTP confirmation remains available", () => {
  const route = routeFor("/confirm-otp");
  assert.ok(route);
  assert.equal(route.methods.post, true);
});
