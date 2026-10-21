const assert = require("node:assert/strict");
const express = require("express");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");

const {
  confirmOtpLimiter,
  resendOtpLimiter,
  forgotPasswordEmailLimiter,
  forgotPasswordIpLimiter,
  resetPasswordLimiter
} = require("../middlewares/auth-rate-limit.middleware");

async function startServer(app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

async function post(server, path, email) {
  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  });
  return response;
}

test("OTP confirmation is limited after five failed attempts per email", async (t) => {
  const app = express();
  app.use(express.json());
  app.post("/confirm-otp", confirmOtpLimiter, (_req, res) =>
    res.status(400).json({ success: false })
  );
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const email = `confirm-${randomUUID()}@example.test`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await post(server, "/confirm-otp", email);
    assert.equal(response.status, 400);
  }

  const limited = await post(server, "/confirm-otp", email);
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, "OTP_ATTEMPTS_LIMIT");
});

test("OTP resend is limited to three requests per email per hour", async (t) => {
  const app = express();
  app.use(express.json());
  app.post("/resend-otp", resendOtpLimiter, (_req, res) =>
    res.status(200).json({ success: true })
  );
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const email = `resend-${randomUUID()}@example.test`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await post(server, "/resend-otp", email);
    assert.equal(response.status, 200);
  }

  const limited = await post(server, "/resend-otp", email);
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, "OTP_RESEND_LIMIT");
});

test("password reset request is limited to three requests per email per hour", async (t) => {
  const app = express();
  app.use(express.json());
  app.post("/forgot-password", forgotPasswordEmailLimiter, (_req, res) =>
    res.status(200).json({ success: true })
  );
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const email = `reset-${randomUUID()}@example.test`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.equal((await post(server, "/forgot-password", email)).status, 200);
  }

  const limited = await post(server, "/forgot-password", email);
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, "PASSWORD_RESET_LIMIT");
});

test("password reset submission has a per-IP attempt limit", async (t) => {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json());
  app.post("/reset-password", resetPasswordLimiter, (_req, res) =>
    res.status(400).json({ success: false })
  );
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const forwardedIp = `192.0.2.${Math.floor(Math.random() * 200) + 1}`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/reset-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": forwardedIp
      },
      body: JSON.stringify({ token: `invalid-${attempt}`, password: "password" })
    });
    assert.equal(response.status, 400);
  }

  const address = server.address();
  const limited = await fetch(`http://127.0.0.1:${address.port}/reset-password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": forwardedIp
    },
    body: JSON.stringify({ token: "invalid", password: "password" })
  });
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, "PASSWORD_RESET_ATTEMPTS_LIMIT");
});

test("password reset email requests also have an IP limit", async (t) => {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json());
  app.post("/forgot-password-ip", forgotPasswordIpLimiter, (_req, res) =>
    res.status(200).json({ success: true })
  );
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const forwardedIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/forgot-password-ip`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": forwardedIp
      },
      body: JSON.stringify({ email: `person-${attempt}@example.test` })
    });
    assert.equal(response.status, 200);
  }

  const address = server.address();
  const limited = await fetch(`http://127.0.0.1:${address.port}/forgot-password-ip`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": forwardedIp
    },
    body: JSON.stringify({ email: "person-extra@example.test" })
  });
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, "PASSWORD_RESET_LIMIT");
});
