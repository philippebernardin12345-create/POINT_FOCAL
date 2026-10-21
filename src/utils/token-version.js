function isTokenVersionCurrent(tokenVersion, currentVersion) {
  const presented = Number(tokenVersion ?? 0);
  const current = Number(currentVersion || 0);
  return Number.isInteger(presented) && Number.isInteger(current) && presented === current;
}

module.exports = { isTokenVersionCurrent };
