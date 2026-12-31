import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createDevice } from "../node_modules/.cache/test/subjects.mjs";
import { fakeHass } from "./hass.mjs";

const ENTITY = "text.feeder";
const XIAOMI_2 = { type: "xiaomi-smart-feeder-2", entity: ENTITY };
const SCHEDULE = "[1,08000201,12000301,18000401]";

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A feeder that runs `onWrite`, and reports only when told to. */
function setUp(onWrite = () => {}) {
  const hass = fakeHass({ [ENTITY]: SCHEDULE });
  const device = createDevice(XIAOMI_2, hass);
  const written = [];
  const report = (state) =>
    device.updateHass({
      ...hass,
      states: { [ENTITY]: { state, attributes: {} } },
    });
  hass.callService = async (_domain, _service, { value }) => {
    written.push(value);
    onWrite(value, report);
  };
  return { hass, device, written, report };
}

test("a second change starts from what the feeder reports after the first", async () => {
  const { hass, device, written, report } = setUp();
  const [first, , last] = device.getSchedule();
  await device.inTurn(() => device.removeEntry(first));
  const second = device.inTurn(() => device.removeEntry(last));
  // Something else changed, but the feeder has not reported yet.
  device.updateHass({ ...hass });
  await settle();
  assert.deepEqual(written, ["[1,12000301,18000401]"]);
  report(written[0]);
  await second;
  assert.deepEqual(written, ["[1,12000301,18000401]", "[1,12000301]"]);
});

test("a report that comes before the write returns is enough", async () => {
  const { device, written } = setUp((value, report) => report(value));
  const [first] = device.getSchedule();
  await device.inTurn(() => device.removeEntry(first));
  await device.inTurn(() => device.setGlobalToggle(false));
  assert.equal(written[1], "[0,12000301,18000401]");
});

test("changes go on after one that fails or is never reported", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let fails = true;
  const { device, written } = setUp(() => {
    if (fails) throw new Error("The feeder did not answer");
  });
  await assert.rejects(device.inTurn(() => device.setGlobalToggle(false)));
  fails = false;
  await device.inTurn(() => device.setGlobalToggle(false));
  const last = device.inTurn(() => device.setGlobalToggle(false));
  await settle();
  assert.equal(written.length, 2);
  mock.timers.tick(5000);
  await last;
  assert.equal(written.length, 3);
  mock.timers.reset();
});
