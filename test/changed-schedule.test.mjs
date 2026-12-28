import assert from "node:assert/strict";
import { test } from "node:test";
import { createDevice } from "../node_modules/.cache/test/subjects.mjs";
import { fakeHass } from "./hass.mjs";

const XIAOMI_2 = { type: "xiaomi-smart-feeder-2", entity: "text.feeder" };

/** Read the schedule at `before`, then act on it once it reads `after`. */
async function actAfterChange(before, after, act) {
  const device = createDevice(XIAOMI_2, fakeHass({ "text.feeder": before }));
  const entries = device.getSchedule();
  const hass = fakeHass({ "text.feeder": after });
  device.updateHass(hass);
  await act(device, entries);
  return hass.calls.map((call) => call.data.value);
}

const BEFORE = "[1,08000201,12000301,18000400]";
const AFTER = "[1,12000301,18000400]";

test("Xiaomi 2 edits the same entry after an earlier one is gone", async () => {
  const written = await actAfterChange(BEFORE, AFTER, (device, entries) =>
    device.editEntry({ ...entries[1], values: [5] })
  );
  assert.deepEqual(written, ["[1,12000501,18000400]"]);
});

test("Xiaomi 2 removes and unskips the same entry", async () => {
  const removed = await actAfterChange(BEFORE, AFTER, (device, entries) =>
    device.removeEntry(entries[1])
  );
  assert.deepEqual(removed, ["[1,18000400]"]);
  const unskipped = await actAfterChange(BEFORE, AFTER, (device, entries) =>
    device.setEntrySkipForToday(entries[2], false)
  );
  assert.deepEqual(unskipped, ["[1,12000301,18000401]"]);
});

test("Xiaomi 2 leaves the others alone when the entry itself is gone", async () => {
  for (const action of ["editEntry", "removeEntry", "setEntrySkipForToday"]) {
    const written = await actAfterChange(BEFORE, AFTER, (device, entries) =>
      assert.rejects(device[action](entries[0], true))
    );
    assert.deepEqual(written, []);
  }
});

test("Xiaomi 2 tells identical entries apart", async () => {
  const twice = "[1,08000201,08000201]";
  const device = createDevice(XIAOMI_2, fakeHass({ "text.feeder": twice }));
  assert.equal(new Set(device.getSchedule().map((e) => e.key)).size, 2);
  const written = await actAfterChange(twice, twice, (d, entries) =>
    d.removeEntry(entries[1])
  );
  assert.deepEqual(written, ["[1,08000201]"]);
});
