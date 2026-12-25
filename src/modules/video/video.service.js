const videoRepository = require("./video.repository");

const VIDEO_REQUIRED_SECONDS = 180;

async function loadOrCreateSession(userId) {
  let session = await videoRepository.findVideoStateByUserId(userId);

  if (!session) {
    await videoRepository.createVideoSession(userId);
    session = await videoRepository.findVideoStateByUserId(userId);
  }

  return session;
}

// Secondes restantes, calculées depuis l'heure du clic sur YouTube.
function computeRemainingSeconds(session) {
  if (session.is_completed === true) return 0;
  if (!session.watch_started_at) return VIDEO_REQUIRED_SECONDS;

  const elapsed = Math.max(0, Number(session.watch_elapsed) || 0);

  return Math.max(0, Math.ceil(VIDEO_REQUIRED_SECONDS - elapsed));
}

async function getOrCreateVideoSession(userId) {
  const session = await loadOrCreateSession(userId);

  return formatVideoSession(session);
}

// Appelé au clic sur « Ouvrir dans YouTube » : lance le chrono.
async function startVideo(userId) {
  const session = await loadOrCreateSession(userId);

  if (session.is_completed === true) {
    return formatVideoSession(session);
  }

  await videoRepository.startVideoWatch(userId);

  const updated = await videoRepository.findVideoStateByUserId(userId);

  return formatVideoSession(updated);
}

/*
 * La valeur envoyée par le navigateur (watchedSeconds) est totalement
 * ignorée. La vidéo n'est validée que si :
 *   1. l'utilisateur a cliqué sur YouTube (watch_started_at),
 *   2. le serveur a confirmé son retour après 180 s (return_confirmed_at),
 *   3. le temps écoulé atteint au moins 180 s.
 */
async function updateProgress(userId) {
  const session = await loadOrCreateSession(userId);

  // Une vidéo déjà validée est définitive.
  if (session.is_completed === true) {
    return formatVideoSession(session);
  }

  if (!session.watch_started_at) {
    const error = new Error(
      "Ouvrez d'abord la vidéo YouTube avant de continuer."
    );
    error.statusCode = 400;
    throw error;
  }

  if (!session.return_confirmed_at) {
    const error = new Error(
      "Regardez la vidéo en entier sur YouTube, puis revenez ici."
    );
    error.statusCode = 400;
    throw error;
  }

  if (computeRemainingSeconds(session) > 0) {
    return formatVideoSession(session);
  }

  await videoRepository.updateVideoProgress(
    userId,
    VIDEO_REQUIRED_SECONDS,
    true
  );

  const updated = await videoRepository.findVideoStateByUserId(userId);

  return formatVideoSession(updated);
}

// Appelé quand l'utilisateur revient sur Point Focal (visibilitychange
// ou rechargement de page).
async function confirmReturn(userId) {
  const session = await loadOrCreateSession(userId);

  // Déjà validé ou déjà confirmé : rien à faire.
  if (session.is_completed === true || session.return_confirmed_at) {
    return { reset: false, remainingSeconds: 0 };
  }

  // Aucun clic en cours : on invite à repartir de YouTube.
  if (!session.watch_started_at) {
    return { reset: true, remainingSeconds: VIDEO_REQUIRED_SECONDS };
  }

  // Un retour temporaire conserve le départ et attend un prochain retour.
  const remainingSeconds = computeRemainingSeconds(session);
  if (remainingSeconds > 0) {
    return { reset: false, remainingSeconds };
  }

  // Retour après les 180 s : on confirme côté serveur.
  await videoRepository.confirmVideoReturn(userId);
  return { reset: false, remainingSeconds: 0 };
}

async function isVideoCompleted(userId) {
  const session = await videoRepository.findVideoStateByUserId(userId);

  return Boolean(
    session &&
    session.is_completed === true &&
    Number(session.watched_seconds) >= VIDEO_REQUIRED_SECONDS
  );
}

function formatVideoSession(session) {
  if (!session) return null;

  return {
    id: session.id,
    userId: session.user_id,
    startedAt: session.started_at,
    started: Boolean(session.watch_started_at),
    watchedSeconds: session.watched_seconds,
    requiredSeconds: VIDEO_REQUIRED_SECONDS,
    remainingSeconds: computeRemainingSeconds(session),
    isCompleted: session.is_completed,
    completedAt: session.completed_at,
    provisionConfirmed: Boolean(session.provision_confirmed_at),
    provisionConfirmedAt: session.provision_confirmed_at
  };
}

module.exports = {
  VIDEO_REQUIRED_SECONDS,
  getOrCreateVideoSession,
  startVideo,
  updateProgress,
  confirmReturn,
  isVideoCompleted
};