const test = require("node:test");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = process.env.JWT_SECRET || "ci-only-test-secret";

const { requirePointFocalLink } = require("../middlewares/auth.middleware");
const followMeRoutes = require("../modules/followme/followme.routes");
const opportunityRoutes = require("../modules/opportunities/opportunities.routes");
const notificationRoutes = require("../modules/notifications/notifications.routes");
const authRoutes = require("../modules/auth/auth.routes");

function invokeGuard(user) {
  let nextCalled = false;
  const response = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };

  requirePointFocalLink({ user }, response, () => {
    nextCalled = true;
  });

  return { nextCalled, response };
}

function routeFor(router, path, method) {
  return router.stack.find((layer) =>
    layer.route?.path === path && layer.route.methods[method]
  )?.route;
}

function middlewareNames(route) {
  return route.stack.map((layer) => layer.handle.name);
}

test("un membre sans lien personnel actif ne passe pas le garde-fou", () => {
  const { nextCalled, response } = invokeGuard({
    invitation_code: null,
    link_active: false,
    is_root: false
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.code, "POINT_FOCAL_LINK_REQUIRED");
});

test("un membre avec lien personnel actif passe le garde-fou", () => {
  const { nextCalled } = invokeGuard({
    invitation_code: "PF123456",
    link_active: true,
    is_root: false
  });

  assert.equal(nextCalled, true);
});

test("la racine conserve son accès", () => {
  const { nextCalled } = invokeGuard({
    invitation_code: null,
    link_active: false,
    is_root: true
  });

  assert.equal(nextCalled, true);
});

test("l'inscription du lien reste accessible avant activation complète", () => {
  const route = routeFor(followMeRoutes, "/register", "post");
  assert.ok(route);
  assert.deepEqual(middlewareNames(route), ["authenticate", "registerLink"]);
});

test("les fonctions Follow Me de consultation et Roll-Up exigent le lien actif", () => {
  for (const [path, method] of [
    ["/links", "get"],
    ["/available/:opportunityId", "get"],
    ["/check/:opportunityId", "get"],
    ["/rollup", "post"],
    ["/rollup/history", "get"]
  ]) {
    const route = routeFor(followMeRoutes, path, method);
    assert.ok(route, `route ${method.toUpperCase()} ${path} présente`);
    assert.ok(middlewareNames(route).includes("requirePointFocalLink"));
  }
});

test("les étapes d'activation restent accessibles, mais la progression est protégée", () => {
  for (const path of ["/entry", "/generator", "/next"]) {
    const route = routeFor(opportunityRoutes, path, "get");
    assert.ok(route, `route GET ${path} présente`);
    assert.equal(middlewareNames(route).includes("requirePointFocalLink"), false);
  }

  const progress = routeFor(opportunityRoutes, "/my-progress", "get");
  assert.ok(progress);
  assert.ok(middlewareNames(progress).includes("requirePointFocalLink"));
});

test("le signalement d'inactivité exige le lien personnel actif", () => {
  const route = routeFor(opportunityRoutes, "/inactivity/report", "post");
  assert.ok(route);
  assert.ok(middlewareNames(route).includes("requirePointFocalLink"));
});

test("les notifications personnelles exigent le lien actif", () => {
  for (const [path, method] of [
    ["/", "get"],
    ["/unread/count", "get"],
    ["/:notificationId/read", "put"],
    ["/read-all", "put"]
  ]) {
    const route = routeFor(notificationRoutes, path, method);
    assert.ok(route, `route ${method.toUpperCase()} ${path} présente`);
    assert.ok(middlewareNames(route).includes("requirePointFocalLink"));
  }
});

test("la lecture du profil reste possible pour décider du parcours, mais sa modification est protégée", () => {
  const me = routeFor(authRoutes, "/me", "get");
  assert.ok(me);
  assert.equal(middlewareNames(me).includes("requirePointFocalLink"), false);

  const preference = routeFor(authRoutes, "/me/whatsapp-visibility", "patch");
  assert.ok(preference);
  assert.ok(middlewareNames(preference).includes("requirePointFocalLink"));
});
