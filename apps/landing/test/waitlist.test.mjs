import { test } from "node:test";
import assert from "node:assert/strict";
import { validate } from "../functions/api/waitlist.js";

test("accepts a minimal signup and normalises email", () => {
  const r = validate({ email: "  Dev@Example.com ", mobile: "need" });
  assert.equal(r.row.email, "dev@example.com");
  assert.equal(r.row.mobile, "need");
  assert.equal(r.row.builds, "[]");
  assert.equal(r.row.lang, "en");
});

test("rejects bad email and missing mobile answer", () => {
  assert.equal(validate({ email: "nope", mobile: "need" }).error, "invalid_email");
  assert.equal(validate({ email: "a@b.co" }).error, "invalid_mobile");
  assert.equal(validate({ email: "a@b.co", mobile: "maybe" }).error, "invalid_mobile");
});

test("drops unknown enum values and dedupes builds", () => {
  const r = validate({
    email: "a@b.co", mobile: "later", role: "hacker", os: "mac",
    builds: ["shop", "shop", "x", "saas"], pricing: "free", lang: "vi",
  });
  assert.equal(r.row.role, null);
  assert.equal(r.row.os, "mac");
  assert.equal(r.row.pricing, null);
  assert.equal(r.row.lang, "vi");
  assert.deepEqual(JSON.parse(r.row.builds), ["shop", "saas"]);
});

test("honeypot marks spam", () => {
  assert.equal(validate({ email: "a@b.co", mobile: "no", website: "http://spam" }).spam, true);
});

test("clips long note", () => {
  const r = validate({ email: "a@b.co", mobile: "no", note: "x".repeat(900) });
  assert.equal(r.row.note.length, 500);
});
