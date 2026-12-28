import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTime, localize } from "../node_modules/.cache/test/subjects.mjs";

test("times follow the clock set in the user's profile", () => {
  const at20 = (language, time_format) =>
    // Newer engines put a narrow no-break space before AM/PM.
    formatTime(20, 5, { language, time_format }).replace(/\s/g, " ");
  assert.equal(at20("en", "12"), "8:05 PM");
  assert.equal(at20("en", "24"), "20:05");
  assert.equal(at20("en", "language"), "8:05 PM");
  assert.equal(at20("en-GB", "language"), "20:05");
  assert.equal(at20("ro", "language"), "20:05");
  assert.equal(at20("en", undefined), "20:05");
});

test("midnight and noon on a 12-hour clock", () => {
  const locale = { language: "en", time_format: "12" };
  assert.match(formatTime(0, 0, locale), /^12:00\sAM$/);
  assert.match(formatTime(12, 0, locale), /^12:00\sPM$/);
});

test("regional languages use their base language", () => {
  const pendingIn = (language) => {
    globalThis.localStorage = { getItem: () => JSON.stringify(language) };
    return localize("status.pending");
  };
  assert.equal(pendingIn("es-419"), pendingIn("es"));
  assert.equal(pendingIn("de-CH"), pendingIn("de"));
  assert.notEqual(pendingIn("de"), pendingIn("en"));
  assert.equal(pendingIn("xx"), pendingIn("en"));
});
