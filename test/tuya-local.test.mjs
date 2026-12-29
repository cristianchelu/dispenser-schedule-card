import assert from "node:assert/strict";
import { test } from "node:test";
import { createDevice } from "../node_modules/.cache/test/subjects.mjs";
import { fakeHass } from "./hass.mjs";

const ENTITY = "text.feeder_meal_plan";
const NEW_ENTRY = { key: null, hour: 8, minute: 0, values: [2] };

const DAILY = [0b1111111, 7, 30, 2, 1];
/** Monday, Tuesday and Thursday, turned off. */
const SOME_DAYS = [0b1101000, 18, 0, 3, 0];
const ONCE = [0, 12, 0, 1, 1];

const base64 = (...meals) => Buffer.from(meals.flat()).toString("base64");

function setUp(state, config = {}) {
  const hass = fakeHass({ [ENTITY]: state });
  const device = createDevice(
    { type: "tuya-local", entity: ENTITY, ...config },
    hass
  );
  return { hass, device };
}

/** The meals in the last plan that was written. */
function written(hass) {
  const { action, data } = hass.calls.at(-1);
  assert.equal(action, "text.set_value");
  assert.equal(data.entity_id, ENTITY);
  const bytes = [...Buffer.from(data.value, "base64")];
  return Array.from({ length: bytes.length / 5 }, (_, i) =>
    bytes.slice(i * 5, i * 5 + 5)
  );
}

test("reads the plan in order of time", () => {
  const { device } = setUp(base64(SOME_DAYS, ONCE, DAILY));
  assert.deepEqual(
    device.getSchedule().map(({ key, ...entry }) => entry),
    [
      { hour: 7, minute: 30, values: [2], weekdays: undefined, status: "none" },
      { hour: 12, minute: 0, values: [1], weekdays: [], status: "none" },
      {
        hour: 18,
        minute: 0,
        values: [3],
        weekdays: [1, 2, 4],
        status: "disabled",
      },
    ]
  );
});

test("each change leaves the other meals as they were", async () => {
  const { hass, device } = setUp(base64(SOME_DAYS, DAILY, ONCE));
  const [daily, once, someDays] = device.getSchedule();

  await device.addEntry({ ...NEW_ENTRY, weekdays: [7] });
  assert.deepEqual(written(hass), [SOME_DAYS, DAILY, ONCE, [1, 8, 0, 2, 1]]);
  await device.editEntry({ ...daily, hour: 9, weekdays: [1] });
  assert.deepEqual(written(hass), [SOME_DAYS, [64, 9, 30, 2, 1], ONCE]);
  await device.removeEntry(once);
  assert.deepEqual(written(hass), [SOME_DAYS, DAILY]);
  await device.toggleEntry(someDays);
  assert.deepEqual(written(hass), [[...SOME_DAYS.slice(0, 4), 1], DAILY, ONCE]);
});

test("identical meals are told apart", async () => {
  const { hass, device } = setUp(base64(DAILY, DAILY));
  const [first, second] = device.getSchedule();
  assert.notEqual(first.key, second.key);
  await device.removeEntry(second);
  assert.deepEqual(written(hass), [DAILY]);
});

test("a meal changed elsewhere in the meantime is not overwritten", async () => {
  const { hass, device } = setUp(base64(DAILY));
  const [entry] = device.getSchedule();
  device.updateHass(fakeHass({ [ENTITY]: base64(SOME_DAYS) }));
  await assert.rejects(device.editEntry({ ...entry, hour: 9 }));
  await assert.rejects(device.removeEntry(entry));
  assert.deepEqual(hass.calls, []);
});

test("adds to an empty plan, but not to a full one", async () => {
  const empty = setUp("");
  assert.equal(empty.device.isAvailable(), true);
  assert.deepEqual(empty.device.getConfigErrors(), []);
  await empty.device.addEntry(NEW_ENTRY);
  assert.deepEqual(written(empty.hass), [[0b1111111, 8, 0, 2, 1]]);

  const full = setUp(base64(DAILY, ONCE), { max_entries: 2 });
  await assert.rejects(full.device.addEntry(NEW_ENTRY));
  assert.deepEqual(full.hass.calls, []);
});

test("reads a plan posted by a Pretty Paws PP005 owner", async () => {
  // https://github.com/FredrikM97/mealplan-card/issues/240
  const plan = "fwgAAgF/CAQCAX8ICAIBfwgMAgEkDAAEAFUSAAMB";
  const { hass, device } = setUp(plan);
  assert.deepEqual(
    device
      .getSchedule()
      .map(({ hour, minute, values, weekdays, status }) => [
        `${hour}:${minute}`,
        values[0],
        weekdays,
        status,
      ]),
    [
      ["8:0", 2, undefined, "none"],
      ["8:4", 2, undefined, "none"],
      ["8:8", 2, undefined, "none"],
      ["8:12", 2, undefined, "none"],
      ["12:0", 4, [2, 5], "disabled"],
      ["18:0", 3, [1, 3, 5, 7], "none"],
    ]
  );
  const [entry] = device.getSchedule();
  await device.editEntry(entry);
  assert.equal(hass.calls[0].data.value, plan);
});

for (const [name, state] of [
  ["unknown", "unknown"],
  ["unavailable", "unavailable"],
  ["not base64", "***"],
  ["cut short", base64(DAILY.slice(0, 4))],
  ["another format", base64([0x80, 7, 30, 2, 1])],
  ["an impossible time", base64([127, 24, 0, 2, 1])],
  ["in hex", "7f071e020154120003007f0c000101"],
  // https://github.com/FredrikM97/mealplan-card/issues/147
  ["without weekdays", "BwABAQsAAQEPAAEBEwABARMeAQAXAAEA"],
  [
    "maybe without weekdays",
    base64([7, 0, 1, 1], [0, 0, 0, 0], ...Array(3).fill([0, 0, 0, 0])),
  ],
]) {
  test(`never writes over a plan that is ${name}`, async () => {
    const { hass, device } = setUp(state);
    assert.equal(device.isAvailable(), false);
    assert.deepEqual(device.getSchedule(), []);
    const isOffline = ["unknown", "unavailable"].includes(state);
    assert.deepEqual(
      device.getConfigErrors(),
      isOffline ? [] : [{ field: "device.entity", reason: "unsupported" }]
    );
    assert.equal(device.capabilities.canAddEntries, false);
    await assert.rejects(device.addEntry(NEW_ENTRY));
    assert.deepEqual(hass.calls, []);
  });
}
