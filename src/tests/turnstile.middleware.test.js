const assert = require("node:assert/strict");
const express = require("express");
const { once } = require("node:events");
const { test } = require("node:test");

const { turnstileMiddleware } = require("../middlewares/turnstile.middleware");

async function startServer(app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

async function post(server) {
  const address = server.address();
  return fetch(`http://127.0.0.1:${address.port}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({})
  });
}

function restoreEnv(name, originalValue) {
  if (originalValue === undefined) delete process.env[name];
  else process.env[name] = originalValue;
}

test("Turnstile blocks protected auth when the secret is missing in production", async (t) => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalBypass = process.env.TURNSTILE_ALLOW_LOCAL_BYPASS;
  process.env.NODE_ENV = "production";
  delete process.env.TURNSTILE_SECRET_KEY;
  process.env.TURNSTILE_ALLOW_LOCAL_BYPASS = "true";
  t.after(() => {
    restoreEnv("NODE_ENV", originalNodeEnv);
    restoreEnv("TURNSTILE_SECRET_KEY", originalSecret);
    restoreEnv("TURNSTILE_ALLOW_LOCAL_BYPASS", originalBypass);
  });

  const app = express();
  app.use(express.json());
  app.post("/register", turnstileMiddleware("auth"), (_req, res) => res.sendStatus(204));
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const response = await post(server);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "TURNSTILE_NOT_CONFIGURED");
});

test("Turnstile only allows an explicit non-production local bypass", async (t) => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalBypass = process.env.TURNSTILE_ALLOW_LOCAL_BYPASS;
  process.env.NODE_ENV = "development";
  delete process.env.TURNSTILE_SECRET_KEY;
  process.env.TURNSTILE_ALLOW_LOCAL_BYPASS = "true";
  t.after(() => {
    restoreEnv("NODE_ENV", originalNodeEnv);
    restoreEnv("TURNSTILE_SECRET_KEY", originalSecret);
    restoreEnv("TURNSTILE_ALLOW_LOCAL_BYPASS", originalBypass);
  });

  const app = express();
  app.use(express.json());
  app.post("/register", turnstileMiddleware("auth"), (_req, res) => res.sendStatus(204));
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const response = await post(server);
  assert.equal(response.status, 204);
});

test("Turnstile still requires a token when the secret is configured", async (t) => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalBypass = process.env.TURNSTILE_ALLOW_LOCAL_BYPASS;
  process.env.NODE_ENV = "production";
  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  delete process.env.TURNSTILE_ALLOW_LOCAL_BYPASS;
  t.after(() => {
    restoreEnv("NODE_ENV", originalNodeEnv);
    restoreEnv("TURNSTILE_SECRET_KEY", originalSecret);
    restoreEnv("TURNSTILE_ALLOW_LOCAL_BYPASS", originalBypass);
  });

  const app = express();
  app.use(express.json());
  app.post("/register", turnstileMiddleware("auth"), (_req, res) => res.sendStatus(204));
  const server = await startServer(app);
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const response = await post(server);
  assert.equal(response.status, 400);
});
