const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "ci-only-test-secret-not-for-production";

const notificationRoutes = require("../modules/notifications/notifications.routes");

test("test notification route requires the dedicated admin middleware", () => {
  const route = notificationRoutes.stack
    .find((layer) => layer.route?.path === "/test")
    ?.route;

  assert.ok(route, "POST /test must remain registered");
  assert.equal(route.methods.post, true);
  assert.equal(route.stack[0].handle.name, "authenticateAdmin");
});
