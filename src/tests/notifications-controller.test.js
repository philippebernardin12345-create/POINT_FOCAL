const assert = require("node:assert/strict");
const { test } = require("node:test");

const notificationsService = require("../modules/notifications/notifications.service");
const notificationsController = require("../modules/notifications/notifications.controller");

function responseRecorder() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test("GET notifications returns the notification array with a valid HTTP status", async () => {
  const original = notificationsService.getNotifications;
  const notification = { id: "notification-1", title: "Bienvenue", read: false };
  notificationsService.getNotifications = async () => ({ notifications: [notification], total: 1 });

  try {
    const res = responseRecorder();
    await notificationsController.getNotifications(
      { user: { id: "user-1" }, query: { page: "1", limit: "30" } },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data, [notification]);
    assert.deepEqual(res.body.meta, { page: 1, limit: 30, total: 1, pages: 1 });
  } finally {
    notificationsService.getNotifications = original;
  }
});

test("GET notifications returns a 500 response when loading fails", async () => {
  const original = notificationsService.getNotifications;
  notificationsService.getNotifications = async () => { throw new Error("database unavailable"); };

  try {
    const res = responseRecorder();
    await notificationsController.getNotifications({ user: { id: "user-1" }, query: {} }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, "database unavailable");
  } finally {
    notificationsService.getNotifications = original;
  }
});
