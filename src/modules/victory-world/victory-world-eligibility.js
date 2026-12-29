// Compatibility exports: the retired prerequisite is permanently disabled.
function checkVictoryAutomaticEligibility() {
  return { eligible: true, reason: null };
}
function assertVictoryAutomaticEligible() {}
module.exports = { checkVictoryAutomaticEligibility, assertVictoryAutomaticEligible };
