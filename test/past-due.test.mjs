import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createDevice } from "../node_modules/.cache/test/subjects.mjs";
import { fakeHass } from "./hass.mjs";

// The feeder runs on Home Assistant's time, wherever the browser is.
process.env.TZ = "America/New_York";

const MEAL = {
  id: 1,
  label: "",
  time: "08:00",
  today: true,
  amount_raw: 2,
  enabled: true,
  repeat_days: [],
  recurring: true,
  sound: false,
  state: "pending",
};
const DEVICES = {
  Xiaomi: [
    { type: "xiaomi-smart-feeder", entity: "sensor.feeder" },
    "0,8,0,2,255,",
  ],
  PetLibro: [
    { type: "petlibro", entity: "sensor.feeder" },
    { state: "on", attributes: { schedule: [MEAL] } },
  ],
};

for (const [name, [config, state]] of Object.entries(DEVICES)) {
  test(`${name} keeps a pending meal pending through its own minute`, () => {
    const device = createDevice(config, fakeHass({ "sensor.feeder": state }));
    const [entry] = device.getSchedule();
    for (const [time, status] of [
      ["07:59:59.999", "pending"],
      ["08:00:00.000", "pending"],
      ["08:00:59.999", "pending"],
      ["08:01:00.000", "skipped"],
    ]) {
      const now = new Date(`2026-12-28T${time}+02:00`);
      mock.timers.enable({ apis: ["Date"], now });
      assert.equal(device.getDisplayStatus(entry), status, time);
      mock.timers.reset();
    }
  });
}
