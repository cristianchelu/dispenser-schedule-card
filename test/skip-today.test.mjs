import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createDevice } from "../node_modules/.cache/test/subjects.mjs";
import { fakeHass } from "./hass.mjs";

const XIAOMI_2 = { type: "xiaomi-smart-feeder-2", entity: "text.feeder" };

function xiaomi2(state) {
  const hass = fakeHass({ "text.feeder": state });
  const device = createDevice(XIAOMI_2, hass);
  return { hass, device, entries: device.getSchedule() };
}

test("Xiaomi 2 shows 00 as skipped and offers no lasting off switch", () => {
  const { device, entries } = xiaomi2("[1,08000200,18000301]");
  assert.equal(device.capabilities.hasEntryToggle, false);
  assert.equal(device.capabilities.hasTodaySkip, true);
  assert.deepEqual(
    entries.map((entry) => device.getDisplayStatus(entry)),
    ["skipped", "none"]
  );
});

test("Xiaomi 2 skips and resumes a meal", async () => {
  const { hass, device, entries } = xiaomi2("[1,08000200,18000301]");
  await device.setEntrySkipForToday(entries[1], true);
  await device.setEntrySkipForToday(entries[0], false);
  assert.deepEqual(
    hass.calls.map((call) => call.data.value),
    ["[1,08000200,18000300]", "[1,08000201,18000301]"]
  );
});

test("Xiaomi 2 keeps a meal skipped when it is edited", async () => {
  const { hass, device, entries } = xiaomi2("[1,18000300]");
  await device.editEntry({ ...entries[0], values: [5] });
  assert.equal(hass.calls[0].data.value, "[1,18000500]");
});

test("Xiaomi 2 offers to skip or resume only what is still to come", () => {
  const now = new Date("2026-12-28T12:00:00+02:00");
  mock.timers.enable({ apis: ["Date"], now });
  const offers = (state) => {
    const { device, entries } = xiaomi2(state);
    return entries.map((entry) => [
      device.canSkipEntryForToday(entry),
      device.canUnskipEntryForToday(entry),
    ]);
  };
  const none = [false, false];
  assert.deepEqual(offers("[1,08000201,18000201]"), [none, [true, false]]);
  assert.deepEqual(offers("[1,08000200,18000200]"), [none, [false, true]]);
  // With the main switch off, a skip would outlast today.
  assert.deepEqual(offers("[0,18000201]"), [none]);
  mock.timers.reset();
});
