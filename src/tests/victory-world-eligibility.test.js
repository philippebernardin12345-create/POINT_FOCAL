const assert = require("node:assert/strict");
const test = require("node:test");
const { checkVictoryAutomaticEligibility, assertVictoryAutomaticEligible } = require("../modules/victory-world/victory-world-eligibility");
test("retired prerequisite never blocks Victory World", () => {
  for (const user of [null, {}, {status:"active",link_active:false}, {status:"expired"}, {victory_world_status:"validated"}]) {
    assert.deepEqual(checkVictoryAutomaticEligibility(user), {eligible:true,reason:null});
    assert.doesNotThrow(() => assertVictoryAutomaticEligible(user));
  }
});
