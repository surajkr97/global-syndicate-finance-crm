const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseServerTime } = require("./serverTime.cjs");

test("a time without a zone is read as UTC", () => {
  assert.equal(parseServerTime("2026-12-16T10:07:12.166665").toISOString(), "2026-12-16T10:07:12.166Z");
});

test("a time with a zone keeps it", () => {
  assert.equal(parseServerTime("2026-12-16T10:07:12Z").toISOString(), "2026-12-16T10:07:12.000Z");
  assert.equal(parseServerTime("2026-12-16T15:37:12+05:30").toISOString(), "2026-12-16T10:07:12.000Z");
});

test("empty or broken values give null", () => {
  assert.equal(parseServerTime(null), null);
  assert.equal(parseServerTime(""), null);
  assert.equal(parseServerTime("not a date"), null);
});
