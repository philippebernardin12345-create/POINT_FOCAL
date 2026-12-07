const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Pool } = require("pg");

if (!process.env.TEST_DATABASE_URL) {
  test(
    "v10.6 step 1 PostgreSQL tests",
    { skip: "TEST_DATABASE_URL non définie" },
    () => {}
  );

  return;
}

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const { runPendingMigrations } = require("../db/migration-runner");
const runtime = require("../db/v106-runtime");
const db = require("../config/db");
const authRepository = require("../modules/auth/auth.repository");

function createPool() {
  const databaseHost = new URL(process.env.TEST_DATABASE_URL).hostname;
  const ssl = ["localhost", "127.0.0.1", "postgres"].includes(databaseHost)
    ? false
    : { rejectUnauthorized: false };

  return new Pool({
    connectionString: process.env.TEST_DATABASE_URL,
    ssl,
    family: 4,
    max: 1
  });
}

async function setupDatabase() {
  const pool = createPool();
  let client;
  let schemaCreated = false;
  const schemaName = `v106_step1_${Date.now()}_${crypto.randomUUID().replace(/-/g, "")}`;

  try {
    client = await pool.connect();
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    schemaCreated = true;
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`
    CREATE TABLE users (
      id uuid PRIMARY KEY,
      email text NOT NULL,
      whatsapp text NULL,
      sponsor_id uuid NULL,
      is_root boolean NOT NULL DEFAULT false,
      is_leader boolean NOT NULL DEFAULT false,
      is_prelaunch_leader boolean NOT NULL DEFAULT false,
        link_active boolean NOT NULL DEFAULT false,
      email_confirmed boolean NOT NULL DEFAULT false,
      status text NOT NULL DEFAULT 'pending',
      invitation_code_series_1 text NULL,
      invitation_code_series_2 text NULL,
      invitation_code_series_3 text NULL,
      created_at timestamptz NOT NULL DEFAULT NOW(),
      updated_at timestamptz NOT NULL DEFAULT NOW(),
      CONSTRAINT users_sponsor_fk
        FOREIGN KEY (sponsor_id)
        REFERENCES users(id)
        ON DELETE SET NULL
    )
  `);


  /*
   * Socle historique minimal requis par les migrations V10.6.
   * Tables antérieures au système de migrations actuel.
   */
  await client.query(`
    CREATE TABLE opportunities (
      id uuid PRIMARY KEY,
      name text NOT NULL,
      slug text,
      status text NOT NULL DEFAULT 'active',
      created_at timestamptz NOT NULL DEFAULT NOW()
    )
  `);

  await client.query(`
    CREATE TABLE user_opportunities (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opportunity_id uuid NOT NULL
        REFERENCES opportunities(id) ON DELETE CASCADE,
      referral_link text,
      target_address text,
      payment_hash text,
      sponsor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      status text NOT NULL DEFAULT 'active',
      joined_at timestamptz NOT NULL DEFAULT NOW(),
      updated_at timestamptz NOT NULL DEFAULT NOW()
    )
  `);

  const isolatedMigrationsDir =
    await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "point-focal-v106-migrations-")
    );

  try {
    const sourceMigrationsDir =
      path.join(__dirname, "../migrations");

    const migrationFiles =
      fs.readdirSync(sourceMigrationsDir)
        .filter((filename) => filename.endsWith(".sql"))
        .sort();

    for (const filename of migrationFiles) {
      const sourcePath =
        path.join(sourceMigrationsDir, filename);

      const targetPath =
        path.join(isolatedMigrationsDir, filename);

      const sql =
        fs.readFileSync(sourcePath, "utf8")
          .replace(/public\./g, "");

      fs.writeFileSync(targetPath, sql);
    }

    await runPendingMigrations({
      client,
      migrationsDir: isolatedMigrationsDir
    });
  } finally {
    fs.rmSync(isolatedMigrationsDir, {
      recursive: true,
      force: true
    });
  }

  async function teardown() {
    try {
      await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      client.release();
      await pool.end();
    }
  }

    return {
      client,
      schemaName,
      teardown
    };
  } catch (error) {
    if (client) {
      if (schemaCreated) {
        try {
          await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        } catch (_) {}
      }
      client.release();
    }
    try {
      await pool.end();
    } catch (_) {}
    throw error;
  }
}

async function insertUser(client, overrides = {}) {
  const user = {
    id: crypto.randomUUID(),
    email: `${crypto.randomUUID()}@example.com`,
    sponsor_id: null,
    is_root: false,
    is_leader: false,
    is_prelaunch_leader: false,
    email_confirmed: false,
    status: "pending",
    ...overrides
  };

  await client.query(
    `
    INSERT INTO users (
      id,
      email,
      sponsor_id,
      is_root,
      is_leader,
      is_prelaunch_leader,
      email_confirmed,
      status
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `,
    [
      user.id,
      user.email,
      user.sponsor_id,
      user.is_root,
      user.is_leader,
      user.is_prelaunch_leader,
      user.email_confirmed,
      user.status
    ]
  );

  return user;
}

async function countRows(client, tableName, schemaName = null) {
  const allowedTables = new Set([
    "v106_global_sponsorships",
    "v106_phase_transition_events"
  ]);

  if (!allowedTables.has(tableName)) {
    throw new Error(`Unsupported table: ${tableName}`);
  }

  const qualifiedTable = schemaName
    ? `"${schemaName}"."${tableName}"`
    : `"${tableName}"`;

  const result = await client.query(
    `SELECT COUNT(*)::int AS count FROM ${qualifiedTable}`
  );
  return result.rows[0].count;
}

test("Test 1 - création/lecture du root", async () => {
  const context = await setupDatabase();

  try {
    const user = await insertUser(context.client);
    const state = await runtime.setRootUser(user.id, { client: context.client });
    const root = await runtime.resolveRootUser({ client: context.client });

    assert.equal(state.root_user_id, user.id);
    assert.equal(root.id, user.id);
  } finally {
    await context.teardown();
  }
});

test("Test 2 - sponsor global valide", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    const child = await insertUser(context.client);
    const relation = await runtime.assignGlobalSponsor(
      sponsor.id,
      child.id,
      { client: context.client }
    );

    assert.equal(relation.sponsor_user_id, sponsor.id);
    assert.equal(relation.child_user_id, child.id);
  } finally {
    await context.teardown();
  }
});

test("Test 3 - premier direct prend le slot 1", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    const child = await insertUser(context.client);
    const relation = await runtime.assignGlobalSponsor(
      sponsor.id,
      child.id,
      { client: context.client }
    );

    assert.equal(relation.slot_no, 1);
  } finally {
    await context.teardown();
  }
});

test("Test 4 - deuxième direct prend le slot 2", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    const child1 = await insertUser(context.client);
    const child2 = await insertUser(context.client);

    await runtime.assignGlobalSponsor(sponsor.id, child1.id, { client: context.client });
    const relation = await runtime.assignGlobalSponsor(
      sponsor.id,
      child2.id,
      { client: context.client }
    );

    assert.equal(relation.slot_no, 2);
  } finally {
    await context.teardown();
  }
});

test("Test 5 - troisième direct refusé", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    const child1 = await insertUser(context.client);
    const child2 = await insertUser(context.client);
    const child3 = await insertUser(context.client);

    await runtime.assignGlobalSponsor(sponsor.id, child1.id, { client: context.client });
    await runtime.assignGlobalSponsor(sponsor.id, child2.id, { client: context.client });

    await assert.rejects(
      runtime.assignGlobalSponsor(sponsor.id, child3.id, { client: context.client }),
      /V106_SPONSOR_SLOTS_EXHAUSTED|V106_GLOBAL_SPONSORSHIP_CONFLICT/
    );
  } finally {
    await context.teardown();
  }
});

test("S2 FIFO global - un invité personnel laisse une seule place de placement", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    await insertUser(context.client, { sponsor_id: sponsor.id });
    const firstGlobalPlacement = await insertUser(context.client);
    const secondGlobalPlacement = await insertUser(context.client);

    const first = await runtime.assignGlobalSponsor(
      sponsor.id,
      firstGlobalPlacement.id,
      { client: context.client }
    );

    assert.equal(Number(first.slot_no), 1);

    await assert.rejects(
      runtime.assignGlobalSponsor(
        sponsor.id,
        secondGlobalPlacement.id,
        { client: context.client }
      ),
      /V106_SPONSOR_SLOTS_EXHAUSTED/
    );
  } finally {
    await context.teardown();
  }
});

test("S2 FIFO global - deux invités personnels saturent les deux places", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    await insertUser(context.client, { sponsor_id: sponsor.id });
    await insertUser(context.client, { sponsor_id: sponsor.id });
    const globalPlacement = await insertUser(context.client);

    await assert.rejects(
      runtime.assignGlobalSponsor(
        sponsor.id,
        globalPlacement.id,
        { client: context.client }
      ),
      /V106_SPONSOR_SLOTS_EXHAUSTED/
    );
  } finally {
    await context.teardown();
  }
});

test("Test 6 - concurrence: jamais plus de deux directs", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    const child1 = await insertUser(context.client);
    const child2 = await insertUser(context.client);
    const child3 = await insertUser(context.client);

    await runtime.assignGlobalSponsor(sponsor.id, child1.id, { client: context.client });

    const operations = await Promise.allSettled([
      db.withTransaction(async (client) => {
        await client.query(`SET search_path TO "${context.schemaName}", public`);
        return runtime.assignGlobalSponsor(sponsor.id, child2.id, { client });
      }),
      db.withTransaction(async (client) => {
        await client.query(`SET search_path TO "${context.schemaName}", public`);
        return runtime.assignGlobalSponsor(sponsor.id, child3.id, { client });
      })
    ]);

    assert.equal(
      operations.filter((operation) => operation.status === "fulfilled").length,
      1
    );
    assert.equal(
      operations.filter((operation) => operation.status === "rejected").length,
      1
    );
    assert.equal(
        await countRows(
          context.client,
          "v106_global_sponsorships",
          context.schemaName
        ),
        2
      );
  } finally {
    await context.teardown();
  }
});

test("Test 7 - phase initiale LEADER_LAUNCH", async () => {
  const context = await setupDatabase();

  try {
    const state = await runtime.getRuntimeState({ client: context.client });
    assert.equal(state.phase, "LEADER_LAUNCH");
    assert.equal(state.leader_threshold, 50);
  } finally {
    await context.teardown();
  }
});

test("Test 8 - 49 leaders: aucune transition", async () => {
  const context = await setupDatabase();

  try {
    for (let index = 0; index < 49; index += 1) {
      await insertUser(context.client, {
        is_leader: true,
        is_prelaunch_leader: true,
        email_confirmed: true,
        status: "active"
      });
    }

    const state = await runtime.transitionPhaseToNormalOperation({
      client: context.client
    });

    assert.equal(state.phase, "LEADER_LAUNCH");
    assert.equal(state.leader_count, 49);
    assert.equal(state.transitioned, false);
  } finally {
    await context.teardown();
  }
});

test("S4 - les comptes invalides ne comptent pas vers les 50 leaders", async () => {
  const context = await setupDatabase();

  try {
    for (let index = 0; index < 49; index += 1) {
      await insertUser(context.client, {
        is_leader: true,
        is_prelaunch_leader: true,
        email_confirmed: true,
        status: "active"
      });
    }

    await insertUser(context.client, {
      is_leader: false,
      is_prelaunch_leader: true,
      email_confirmed: true,
      status: "active"
    });
    await insertUser(context.client, {
      is_leader: true,
      is_prelaunch_leader: false,
      email_confirmed: true,
      status: "active"
    });
    await insertUser(context.client, {
      is_leader: true,
      is_prelaunch_leader: true,
      email_confirmed: false,
      status: "active"
    });
    await insertUser(context.client, {
      is_leader: true,
      is_prelaunch_leader: true,
      email_confirmed: true,
      status: "suspended"
    });

    const state = await runtime.transitionPhaseToNormalOperation({
      client: context.client
    });
    const events = await countRows(
      context.client,
      "v106_phase_transition_events"
    );
    const activeLinks = await context.client.query(
      "SELECT COUNT(*)::int AS count FROM users WHERE link_active = true"
    );

    assert.equal(state.phase, "LEADER_LAUNCH");
    assert.equal(state.leader_count, 49);
    assert.equal(state.transitioned, false);
    assert.equal(events, 0);
    assert.equal(activeLinks.rows[0].count, 0);
  } finally {
    await context.teardown();
  }
});

test("Test 9 - 50 leaders: NORMAL_OPERATION", async () => {
  const context = await setupDatabase();

  try {
    for (let index = 0; index < 50; index += 1) {
      await insertUser(context.client, {
        is_leader: true,
        is_prelaunch_leader: true,
        email_confirmed: true,
        status: "active"
      });
    }

    const state = await runtime.transitionPhaseToNormalOperation({
      client: context.client
    });

    assert.equal(state.phase, "NORMAL_OPERATION");
    assert.equal(state.leader_count, 50);
    assert.equal(state.transitioned, true);
  } finally {
    await context.teardown();
  }
});

test("S4 - la transition clôt le marqueur des leaders pré-lancement", async () => {
  const context = await setupDatabase();

  try {
    const root = await insertUser(context.client, { status: "active" });
    await runtime.setRootUser(root.id, { client: context.client });

    const leaders = [];
    for (let index = 0; index < 50; index += 1) {
      leaders.push(await insertUser(context.client, {
        sponsor_id: root.id,
        is_leader: true,
        is_prelaunch_leader: true,
        email_confirmed: true,
        status: index % 2 === 0 ? "active" : "ACTIVE"
      }));
    }

    await runtime.assignGlobalSponsor(
      root.id,
      leaders[0].id,
      { client: context.client }
    );

    const genealogyBefore = await context.client.query(
      "SELECT sponsor_id::text AS sponsor_id FROM users WHERE id = $1",
      [leaders[0].id]
    );
    const placementsBefore = await countRows(
      context.client,
      "v106_global_sponsorships"
    );

    const transition = await runtime.transitionPhaseToNormalOperation({
      client: context.client
    });
    const activation =
      await authRepository.activatePrelaunchLeadersIfLimitReached({
        client: context.client
      });

    const activeLinks = await context.client.query(
      "SELECT COUNT(*)::int AS count FROM users WHERE is_leader = true AND link_active = true"
    );
    const prelaunchMarkers = await context.client.query(
      "SELECT COUNT(*)::int AS count FROM users WHERE is_leader = true AND is_prelaunch_leader = true"
    );

    assert.equal(transition.phase, "NORMAL_OPERATION");
    assert.equal(transition.transitioned, true);
    assert.equal(activeLinks.rows[0].count, 50);
    assert.equal(activation.activatedCount, 50);
    assert.equal(prelaunchMarkers.rows[0].count, 0);

    const genealogyAfter = await context.client.query(
      "SELECT sponsor_id::text AS sponsor_id FROM users WHERE id = $1",
      [leaders[0].id]
    );
    const placementsAfter = await countRows(
      context.client,
      "v106_global_sponsorships"
    );
    assert.equal(genealogyAfter.rows[0].sponsor_id, genealogyBefore.rows[0].sponsor_id);
    assert.equal(placementsAfter, placementsBefore);
  } finally {
    await context.teardown();
  }
});

test("Test 10 - transitions concurrentes: un seul événement", async () => {
  const context = await setupDatabase();

  try {
    for (let index = 0; index < 50; index += 1) {
      await insertUser(context.client, {
        is_leader: true,
        is_prelaunch_leader: true,
        email_confirmed: true,
        status: "active"
      });
    }

    const operations = await Promise.all([
      db.withTransaction(async (client) => {
        await client.query(`SET search_path TO "${context.schemaName}", public`);
        return runtime.transitionPhaseToNormalOperation({ client });
      }),
      db.withTransaction(async (client) => {
        await client.query(`SET search_path TO "${context.schemaName}", public`);
        return runtime.transitionPhaseToNormalOperation({ client });
      })
    ]);

    const events = await context.client.query(
      "SELECT COUNT(*)::int AS count FROM v106_phase_transition_events"
    );

    assert.equal(operations[0].phase, "NORMAL_OPERATION");
    assert.equal(operations[1].phase, "NORMAL_OPERATION");
    assert.equal(events.rows[0].count, 1);
  } finally {
    await context.teardown();
  }
});

test("Test 11 - rollback complet après erreur", async () => {
  const context = await setupDatabase();

  try {
    const sponsor = await insertUser(context.client);
    const child = await insertUser(context.client);

    await assert.rejects(
      db.withTransaction(async (client) => {
        await client.query(`SET search_path TO "${context.schemaName}", public`);
        await runtime.assignGlobalSponsor(sponsor.id, child.id, { client });
        throw new Error("forced failure");
      }),
      /forced failure/
    );

    assert.equal(await countRows(context.client, "v106_global_sponsorships"), 0);
  } finally {
    await context.teardown();
  }
});

test("S2 - racine accepte exactement 50 slots pendant LEADER_LAUNCH", async () => {
  const context = await setupDatabase();

  try {
    const root = await insertUser(context.client, {
      is_root: true,
      email_confirmed: true,
      status: "active"
    });

    await runtime.setRootUser(root.id, {
      client: context.client
    });

    for (let index = 1; index <= 50; index += 1) {
      const child = await insertUser(context.client);

      const relation =
        await runtime.assignGlobalSponsor(
          root.id,
          child.id,
          { client: context.client }
        );

      assert.equal(
        Number(relation.slot_no),
        index
      );
    }

    const count = await context.client.query(
      `
      SELECT COUNT(*)::int AS total
      FROM v106_global_sponsorships
      WHERE sponsor_user_id = $1
      `,
      [root.id]
    );

    assert.equal(
      count.rows[0].total,
      50
    );
  } finally {
    await context.teardown();
  }
});

test("S2 - 51e slot racine refuse pendant LEADER_LAUNCH", async () => {
  const context = await setupDatabase();

  try {
    const root = await insertUser(context.client, {
      is_root: true,
      email_confirmed: true,
      status: "active"
    });

    await runtime.setRootUser(root.id, {
      client: context.client
    });

    for (let index = 0; index < 50; index += 1) {
      const child = await insertUser(context.client);

      await runtime.assignGlobalSponsor(
        root.id,
        child.id,
        { client: context.client }
      );
    }

    const child51 =
      await insertUser(context.client);

    await assert.rejects(
      runtime.assignGlobalSponsor(
        root.id,
        child51.id,
        { client: context.client }
      ),
      /V106_SPONSOR_SLOTS_EXHAUSTED/
    );
  } finally {
    await context.teardown();
  }
});

test("S2 - utilisateur ordinaire reste limite a 2 pendant LEADER_LAUNCH", async () => {
  const context = await setupDatabase();

  try {
    const root = await insertUser(context.client, {
      is_root: true,
      email_confirmed: true,
      status: "active"
    });

    await runtime.setRootUser(root.id, {
      client: context.client
    });

    const sponsor = await insertUser(context.client, {
      email_confirmed: true,
      status: "active"
    });

    const child1 = await insertUser(context.client);
    const child2 = await insertUser(context.client);
    const child3 = await insertUser(context.client);

    const first =
      await runtime.assignGlobalSponsor(
        sponsor.id,
        child1.id,
        { client: context.client }
      );

    const second =
      await runtime.assignGlobalSponsor(
        sponsor.id,
        child2.id,
        { client: context.client }
      );

    assert.equal(Number(first.slot_no), 1);
    assert.equal(Number(second.slot_no), 2);

    await assert.rejects(
      runtime.assignGlobalSponsor(
        sponsor.id,
        child3.id,
        { client: context.client }
      ),
      /V106_SPONSOR_SLOTS_EXHAUSTED/
    );
  } finally {
    await context.teardown();
  }
});
