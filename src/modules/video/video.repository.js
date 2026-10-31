const db = require("../../config/db");

/*
 * Ajoute automatiquement la colonne watch_started_at (heure du clic sur
 * YouTube) si elle n'existe pas encore. Exécuté une seule fois au premier
 * appel, sans danger si la colonne existe déjà.
 */
let schemaReady = null;

function ensureSchema() {
  if (!schemaReady) {
    schemaReady = db
      .query(
        `ALTER TABLE video_sessions
         ADD COLUMN IF NOT EXISTS watch_started_at TIMESTAMPTZ`
      )
      .catch((error) => {
        schemaReady = null;
        throw error;
      });
  }

  return schemaReady;
}

async function findVideoStateByUserId(userId) {
  await ensureSchema();

  // watch_elapsed : secondes écoulées depuis le clic, calculées par la
  // base de données (évite les écarts d'horloge entre serveurs).
  const result = await db.query(
    `
    SELECT
      *,
      EXTRACT(EPOCH FROM (NOW() - watch_started_at)) AS watch_elapsed
    FROM video_sessions
    WHERE user_id = $1
    LIMIT 1
    `,
    [userId]
  );

  return result.rows[0] || null;
}

async function createVideoSession(userId) {
  await ensureSchema();

  const result = await db.query(
    `
    INSERT INTO video_sessions (
      user_id,
      started_at,
      watched_seconds,
      is_completed,
      completed_at
    )
    VALUES ($1, NOW(), 0, false, NULL)
    RETURNING *
    `,
    [userId]
  );

  return result.rows[0];
}

// Enregistre l'heure du clic sur YouTube (une seule fois : COALESCE
// conserve la première valeur).
async function startVideoWatch(userId) {
  await ensureSchema();

  await db.query(
    `
    UPDATE video_sessions
    SET
      watch_started_at = COALESCE(watch_started_at, NOW()),
      updated_at = NOW()
    WHERE user_id = $1
      AND is_completed = false
    `,
    [userId]
  );
}

async function updateVideoProgress(userId, watchedSeconds, isCompleted) {
  await ensureSchema();

  const result = await db.query(
    `
    UPDATE video_sessions
    SET
      watched_seconds = GREATEST(watched_seconds, $2),
      is_completed = (is_completed OR $3),
      completed_at = CASE
        WHEN is_completed = true THEN completed_at
        WHEN $3 = true THEN NOW()
        ELSE completed_at
      END,
      updated_at = NOW()
    WHERE user_id = $1
    RETURNING *
    `,
    [userId, watchedSeconds, isCompleted]
  );

  return result.rows[0] || null;
}

module.exports = {
  findVideoStateByUserId,
  createVideoSession,
  startVideoWatch,
  updateVideoProgress
};