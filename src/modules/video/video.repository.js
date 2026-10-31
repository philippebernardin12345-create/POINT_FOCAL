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