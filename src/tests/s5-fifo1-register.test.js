const test = require("node:test");
const assert = require("node:assert/strict");

const authRepository = require("../modules/auth/auth.repository");
const db = require("../config/db");
const runtime = require("../db/v106-runtime");
const email = require("../config/email");
const notificationsService = require("../modules/notifications/notifications.service");

const originalSendEmail = email.sendEmail;
const sentEmails = [];
email.sendEmail = async (payload) => { sentEmails.push(payload); return { accepted: true }; };

const authService = require("../modules/auth/auth.service");

async function withRegistrationStubs({ phase, root, fifoCandidate, providedSponsorCode, personalSponsor }, callback) {
  sentEmails.length = 0;
  const client = { transactionClient: true };
  const runtimeState = {
    phase,
    root_user_id: root.id,
    leader_count: phase === "NORMAL_OPERATION" ? 50 : 0,
    leader_threshold: 50
  };
  const events = [];
  const createdUser = { id: "created-user", email: "new-user@example.com", is_leader: false };
  let createdPayload = null;
  const originals = [];

  function replace(target, key, value) {
    originals.push([target, key, target[key]]);
    target[key] = value;
  }

  replace(authRepository, "findUserByEmail", async () => null);
  replace(authRepository, "getActiveCampaign", async () => ({ id: "campaign-1" }));
  replace(authRepository, "findUserByInvitationCode", async (code) =>
    code === providedSponsorCode ? personalSponsor : null
  );
  replace(authRepository, "findAvailablePrelaunchInvite", async () => {
    events.push("findPrelaunchInvite");
    return null;
  });
  replace(authRepository, "claimPrelaunchInvite", async () => {
    events.push("claimPrelaunchInvite");
    return null;
  });
  replace(authRepository, "findOldestAvailableSponsorForGlobalPlacementFifo", async (options) => {
    assert.equal(options.client, client);
    events.push("fifo");
    return fifoCandidate;
  });
  replace(authRepository, "createUser", async (payload, options) => {
    assert.equal(options.client, client);
    createdPayload = payload;
    createdUser.sponsor_id = payload.sponsorId;
    events.push("createUser");
    return createdUser;
  });
  replace(authRepository, "saveEmailOtp", async () => {
    events.push("saveOtp");
  });
  replace(notificationsService, "notifyRegistration", async (userId) => {
    assert.equal(userId, createdUser.id);
    events.push("notifyRegistration");
    return { id: "notification-1" };
  });
  replace(db, "withTransaction", async (callback) => {
    events.push("begin");
    try {
      const result = await callback(client);
      events.push("commit");
      return result;
    } catch (error) {
      events.push("rollback");
      throw error;
    }
  });
  replace(runtime, "getRuntimeState", async (options) => {
    assert.equal(options.client, client);
    return runtimeState;
  });
  replace(runtime, "resolveRootUser", async (options) => {
    assert.equal(options.client, client);
    events.push("root");
    return root;
  });
  replace(runtime, "assignGlobalSponsor", async (sponsorId, childId, options) => {
    assert.equal(options.client, client);
    events.push(["placement", sponsorId, childId]);
    return { sponsor_user_id: sponsorId, child_user_id: childId };
  });

  try {
    const result = await authService.register({
      email: "new-user@example.com",
      invitationCode: providedSponsorCode,
      whatsapp: "+243000000000",
      countryCode: "CD",
      password: "test-password-123",
      confirmPassword: "test-password-123"
    });
    return { result, events, createdUser, createdPayload, sentEmails };
  } catch (error) {
    return { error, events, createdUser, createdPayload, sentEmails };
  } finally {
    for (const [target, key, original] of originals.reverse()) {
      target[key] = original;
    }
  }
}

function assertSignupWithoutOtp(result, createdPayload, events, sentEmails) {
  assert.equal(result.emailConfirmationRequired, false);
  assert.match(result.message, /sans confirmation OTP/i);
  assert.equal(createdPayload.emailConfirmed, true);
  assert.equal(createdPayload.status, "pending");
  assert.equal(createdPayload.invitationCode, null);
  assert.equal(createdPayload.linkActive, false);
  assert.equal(events.includes("saveOtp"), false);
  assert.equal(sentEmails.length, 0);
}

test("S5 FIFO 1 - pendant LEADER_LAUNCH, l'OTP historique est conservé et le slot root est différé", async () => {
  const root = { id: "root-user" };
  const candidate = { id: "fifo-candidate" };
  const { result, events, createdUser, createdPayload, sentEmails } = await withRegistrationStubs({
    phase: "LEADER_LAUNCH",
    root,
    fifoCandidate: candidate
  });

  assert.equal(result.emailConfirmationRequired, true);
  assert.equal(result.otpEmailSent, true);
  assert.equal(createdPayload.emailConfirmed, false);
  assert.equal(events.includes("saveOtp"), true);
  assert.equal(sentEmails.length, 1);
  assert.equal(createdUser.sponsor_id, root.id);
  assert.equal(result.sponsorAssignment, "root");
  assert.equal(events.includes("fifo"), false);
  assert.equal(events.includes("notifyRegistration"), true);
  assert.equal(events.includes("rollback"), false);
  assert.equal(
    events.some((event) => Array.isArray(event) && event[0] === "placement"),
    false
  );
});

test("S5 - en NORMAL_OPERATION, sans code, aucun parrain personnel et le placement global passe par le FIFO", async () => {
  const root = { id: "root-user" };
  const candidate = { id: "fifo-candidate" };
  const { result, events, createdUser, createdPayload, sentEmails } = await withRegistrationStubs({
    phase: "NORMAL_OPERATION",
    root,
    fifoCandidate: candidate
  });

  assertSignupWithoutOtp(result, createdPayload, events, sentEmails);
  assert.equal(createdUser.sponsor_id, null);
  assert.equal(result.sponsorAssignment, "unassigned");
  assert.equal(events.includes("fifo"), true);
  assert.equal(events.includes("root"), false);
  assert.equal(
    events.some((event) =>
      Array.isArray(event) &&
      event[0] === "placement" &&
      event[1] === candidate.id &&
      event[2] === createdUser.id
    ),
    true
  );
  assert.equal(createdUser.sponsor_id, null);
  assert.equal(result.globalPlacementSponsorId, candidate.id);
});



test("S5 - après le prélancement, le code actif de la racine reste utilisable", async () => {
  const root = { id: "root-user", link_active: true };
  const fifoCandidate = { id: "fifo-candidate" };
  const { result, events, createdPayload, sentEmails } = await withRegistrationStubs({
    phase: "NORMAL_OPERATION",
    root,
    fifoCandidate,
    providedSponsorCode: "ABCD1000",
    personalSponsor: root
  });

  assertSignupWithoutOtp(result, createdPayload, events, sentEmails);
  assert.equal(createdPayload.sponsorId, root.id);
  assert.equal(result.sponsorAssignment, "personal");
  assert.equal(result.globalPlacementSponsorId, fifoCandidate.id);
});

test("S5 - après le prélancement, un code racine inactif reste refusé", async () => {
  const root = { id: "root-user", link_active: false };
  const { error, events, createdPayload } = await withRegistrationStubs({
    phase: "NORMAL_OPERATION",
    root,
    providedSponsorCode: "ABCD1000",
    personalSponsor: root
  });

  assert.match(error.message, /lien Point Focal n'est pas encore actif/i);
  assert.equal(createdPayload, null);
  assert.equal(events.includes("rollback"), true);
});

test("S5 - avec un code valide, le sponsor réel reste sponsor_id tandis que le FIFO choisit le placement global", async () => {
  const root = { id: "root-user" };
  const personalSponsor = { id: "real-sponsor", link_active: true };
  const fifoCandidate = { id: "global-fifo-candidate" };
  const { result, events, createdUser, createdPayload } = await withRegistrationStubs({
    phase: "NORMAL_OPERATION",
    root,
    fifoCandidate,
    providedSponsorCode: "REAL123",
    personalSponsor
  });

  assert.equal(createdPayload.sponsorId, personalSponsor.id);
  assert.equal(createdUser.sponsor_id, personalSponsor.id);
  assert.equal(result.sponsorAssignment, "personal");
  assert.equal(result.globalPlacementSponsorId, fifoCandidate.id);
  assert.equal(
    events.some((event) =>
      Array.isArray(event) &&
      event[0] === "placement" &&
      event[1] === fifoCandidate.id &&
      event[2] === createdUser.id
    ),
    true
  );
});

test("S5 FIFO placement - un invité personnel consomme une place et laisse une place FIFO", async () => {
  const queries = [];
  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("SELECT u.id")) return { rows: [{ id: "candidate-one-invite" }] };
      if (sql.includes("SELECT\n          id,\n          email")) {
        return { rows: [{ id: "candidate-one-invite", email: "one@example.com" }] };
      }
      if (sql.includes("SELECT COUNT(*)::int AS total_referrals")) {
        return { rows: [{ total_referrals: 1 }] };
      }
      throw new Error("Unexpected FIFO query");
    }
  };

  const candidate = await authRepository.findOldestAvailableSponsorForGlobalPlacementFifo({ client });

  assert.equal(candidate.id, "candidate-one-invite");
  assert.equal(candidate.total_referrals, 1);
  assert.match(queries[0].sql, /UNION[\s\S]*invited\.sponsor_id = u\.id/);
  assert.match(queries[2].sql, /invited\.sponsor_id = \$1/);
});

test("S5 FIFO placement - deux invités personnels saturent les deux places et excluent du FIFO", async () => {
  const queries = [];
  let candidateSearches = 0;
  const client = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes("SELECT u.id")) {
        candidateSearches += 1;
        return { rows: candidateSearches === 1 ? [{ id: "candidate-two-invites" }] : [] };
      }
      if (sql.includes("SELECT\n          id,\n          email")) {
        return { rows: [{ id: "candidate-two-invites", email: "two@example.com" }] };
      }
      if (sql.includes("SELECT COUNT(*)::int AS total_referrals")) {
        return { rows: [{ total_referrals: 2 }] };
      }
      throw new Error("Unexpected FIFO query");
    }
  };

  const candidate = await authRepository.findOldestAvailableSponsorForGlobalPlacementFifo({ client });

  assert.equal(candidate, null);
  assert.equal(candidateSearches, 2);
  assert.match(queries[0], /invited\.sponsor_id = u\.id/);
});

test.after(() => {
  email.sendEmail = originalSendEmail;
});
