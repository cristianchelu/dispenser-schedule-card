import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createDevice } from "../node_modules/.cache/test/subjects.mjs";
import { fakeHass } from "./hass.mjs";

const BOWL = {
  capabilities: {
    compartments: 1,
    amount: { min: 1, max: 10, step: 1 },
    global_toggle: true,
  },
  schedule: [],
};

/** What the main switch shows for each state of its entity. */
const SHOWN = { on: { state: true }, off: { state: false }, unknown: null };

for (const [state, shown] of Object.entries(SHOWN)) {
  test(`a main switch that is ${state} shows as such`, () => {
    const hass = fakeHass({
      "sensor.feeder": "0,18,0,2,255",
      "switch.feeder": state,
      "switch.bowl": { state, attributes: BOWL },
    });
    const xiaomi = createDevice(
      {
        type: "xiaomi-smart-feeder",
        entity: "sensor.feeder",
        switch: "switch.feeder",
      },
      hass
    );
    const bowl = createDevice(
      { type: "openpetbowl", entity: "switch.bowl" },
      hass
    );
    assert.deepEqual(xiaomi.getGlobalToggle(), shown);
    assert.deepEqual(bowl.getGlobalToggle(), shown);

    mock.timers.enable({
      apis: ["Date"],
      now: new Date("2026-12-28T12:00:00+02:00"),
    });
    const [entry] = xiaomi.getSchedule();
    assert.equal(
      xiaomi.getDisplayStatus(entry),
      state === "off" ? "disabled" : "pending"
    );
    mock.timers.reset();
  });
}
