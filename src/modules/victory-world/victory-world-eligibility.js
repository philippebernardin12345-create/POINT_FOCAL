// Legacy compatibility exports: the retired prerequisite is permanently removed.
function checkVictoryAutomaticEligibility() {
  return { eligible: true, reason: null };
}

function assertVictoryAutomaticEligible() {}

module.exports = {
  checkVictoryAutomaticEligibility,
  assertVictoryAutomaticEligible
};
