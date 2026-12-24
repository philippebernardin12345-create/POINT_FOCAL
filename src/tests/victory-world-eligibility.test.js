const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");

const {
  checkVictoryAutomaticEligibility
} = require("../modules/victory-world/victory-world-eligibility");

const fixedNow = new Date("2026-10-07T10:00:00.000Z");

test("Victory World does not require a retired prerequisite", () => {
  const result = checkVictoryAutomaticEligibility({
    status: "active",
    victory_personal_link: null
  }, fixedNow);

  assert.deepEqual(result, { eligible: true, reason: null });
});

test("prelaunch link state does not impose the retired prerequisite", () => {
  for (const user of [
    {
      status: "active",
      victory_personal_link: "https://victoryautomatic.com/user/register/member",
      link_active: false,
      invitation_code: "ABCD1000"
    },
    {
      status: "active",
      victory_personal_link: "https://victoryautomatic.com/user/register/member",
      link_active: true,
      invitation_code: null
    }
  ]) {
    const result = checkVictoryAutomaticEligibility(user, fixedNow);
    assert.deepEqual(result, { eligible: true, reason: null });
  }
});

test("an already admitted Victory World account keeps access without a new payment check", () => {
  const result = checkVictoryAutomaticEligibility({
    status: "active",
    victory_world_status: "validated",
    victory_world_link: "https://victoryworld.club/member"
  }, fixedNow);

  assert.deepEqual(result, { eligible: true, reason: null });
});

test("preserves a Victory World membership already stored in user_opportunities", () => {
  const result = checkVictoryAutomaticEligibility({
    status: "active",
    has_victory_world_membership: true
  }, fixedNow);

  assert.deepEqual(result, { eligible: true, reason: null });
});

test("retired account expiration does not impose a prerequisite", () => {
  for (const user of [
    {
      status: "active",
      victory_personal_link: "https://victoryautomatic.com/user/register/member",
      link_active: true,
      invitation_code: "ABCD1000",
      victory_expired: true
    },
    {
      status: "EXPIRED",
      victory_personal_link: "https://victoryautomatic.com/user/register/member",
      link_active: true,
      invitation_code: "ABCD1000"
    },
    {
      status: "active",
      victory_personal_link: "https://victoryautomatic.com/user/register/member",
      link_active: true,
      invitation_code: "ABCD1000",
      victory_expires_at: "2026-10-07T09:59:59.000Z"
    }
  ]) {
    const result = checkVictoryAutomaticEligibility(user, fixedNow);
    assert.deepEqual(result, { eligible: true, reason: null });
  }
});

test("Victory World accepts a completed, non-expired Victory Automatic account", () => {
  const result = checkVictoryAutomaticEligibility({
    status: "active",
    victory_personal_link: "https://victoryautomatic.com/user/register/member",
    link_active: true,
    invitation_code: "ABCD1000",
    victory_expired: false,
    victory_expires_at: "2026-10-08T09:59:59.000Z"
  }, fixedNow);

  assert.deepEqual(result, { eligible: true, reason: null });
});

test("assignSponsor and saveLink reject inactive business before writes", async () => {
  const repositoryMock = {
    findUserById: async () => ({
      id: "user-1",
      status: "active",
      victory_personal_link: null
    }),
    findUserByVictoryWorldLink: async () => {
      throw new Error("Unexpected sponsor lookup");
    },
    saveAssignedVictoryWorldLink: async () => {
      throw new Error("Unexpected assignment write");
    }
  };

  const originalLoad = Module._load;
  Module._load = function(request, parent, isMain) {
    if (
      parent &&
      parent.filename.endsWith("/victory-world.service.js") &&
      request === "./victory-world.repository"
    ) {
      return repositoryMock;
    }
    if (
      parent &&
      parent.filename.endsWith("/victory-world.service.js") &&
      request === "../../core/opportunity.engine"
    ) {
      return {
        getOpportunityBySlug: () => null,
        getNextOpportunity: async () => null
      };
    }
    if (parent?.filename.endsWith("/victory-world.service.js")) {
      if (request === "../../core/registered-sponsor.service") return { resolveRegisteredSponsor: async () => { throw new Error("Unexpected sponsor resolution"); } };
      if (request === "../payments/payments.repository") return { findBusinessBySlug: async () => ({ actif: false }) };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  let service;
  try {
    service = require("../modules/victory-world/victory-world.service");
  } finally {
    Module._load = originalLoad;
  }

  await assert.rejects(
    service.assignSponsor("user-1"),
    /Aucune opportunité/
  );
  await assert.rejects(
    service.saveLink("user-1", {
      victoryWorldLink: "https://victoryworld.club/member"
    }),
    /Aucune opportunité/
  );
});
