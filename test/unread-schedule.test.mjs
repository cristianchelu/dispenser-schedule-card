import assert from "node:assert/strict";
import { test } from "node:test";
import { createDevice } from "../node_modules/.cache/test/subjects.mjs";
import { fakeHass } from "./hass.mjs";

const NEW_ENTRY = { key: null, hour: 8, minute: 0, values: [2] };
const XIAOMI_2 = { type: "xiaomi-smart-feeder-2", entity: "text.feeder" };
const XIAOMI = {
  type: "xiaomi-smart-feeder",
  entity: "sensor.feeder",
  actions: { add: "script.add", edit: "script.edit" },
};

for (const state of [
  "unknown",
  "unavailable",
  "",
  "[]",
  "1,12000301",
  "[1,12000301",
  "[1,120003]",
]) {
  test(`Xiaomi 2 never writes over a schedule that reads "${state}"`, async () => {
    const hass = fakeHass({ "text.feeder": state });
    const device = createDevice(XIAOMI_2, hass);
    assert.equal(device.isAvailable(), false);
    assert.equal(device.getGlobalToggle(), null);
    assert.equal(device.capabilities.canAddEntries, false);
    await assert.rejects(device.addEntry(NEW_ENTRY));
    await assert.rejects(device.setGlobalToggle(false));
    assert.deepEqual(hass.calls, []);
  });
}

test("Xiaomi 2 adds to an empty schedule and keeps an existing one", async () => {
  for (const [state, written] of [
    ["[1]", "[1,08000201]"],
    ["[0,12000301]", "[0,12000301,08000201]"],
  ]) {
    const hass = fakeHass({ "text.feeder": state });
    await createDevice(XIAOMI_2, hass).addEntry(NEW_ENTRY);
    assert.equal(hass.calls[0].data.value, written);
  }
});

for (const state of ["unknown", "unavailable", "0;8;0;2;255"]) {
  test(`Xiaomi never reuses slot 0 while the schedule is ${state}`, async () => {
    const hass = fakeHass({ "sensor.feeder": state });
    const device = createDevice(XIAOMI, hass);
    assert.equal(device.isAvailable(), false);
    assert.equal(device.capabilities.canAddEntries, false);
    await assert.rejects(device.addEntry(NEW_ENTRY));
    assert.deepEqual(hass.calls, []);
  });
}

test("Xiaomi adds to an empty schedule", async () => {
  for (const state of ["", "[]"]) {
    const hass = fakeHass({ "sensor.feeder": state });
    await createDevice(XIAOMI, hass).addEntry(NEW_ENTRY);
    assert.equal(hass.calls[0].data.id, 0);
  }
});

test("Xiaomi adds to the first free slot", async () => {
  const hass = fakeHass({ "sensor.feeder": "0,8,0,2,255,2,12,0,2,255," });
  await createDevice(XIAOMI, hass).addEntry(NEW_ENTRY);
  assert.equal(hass.calls[0].data.id, 1);
});
