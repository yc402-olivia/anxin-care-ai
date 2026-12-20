import assert from "node:assert/strict";
import test from "node:test";
import { emptyProfile, normalizeProfile, profileAge, validateProfile } from "../app/care/profiles.ts";

test("age uses the birthday, including the day before it", () => {
  assert.equal(profileAge("1948-10-12", "2026-10-11"), 77);
  assert.equal(profileAge("1948-10-12", "2026-10-12"), 78);
  assert.equal(profileAge(null, "2026-10-12"), null);
  assert.equal(profileAge("2030-01-01", "2026-10-12"), null);
});

test("profiles require only a name and reject invalid dates and excessive notes", () => {
  const basic = { ...emptyProfile, name: "測試暱稱" };
  assert.equal(validateProfile(basic, "2026-10-12"), null);
  assert.ok(validateProfile({ ...basic, name: "  " }));
  assert.ok(validateProfile({ ...basic, birth_date: "2026-02-30" }, "2026-10-12"));
  assert.ok(validateProfile({ ...basic, birth_date: "2026-10-13" }, "2026-10-12"));
  assert.equal(validateProfile({ ...basic, birth_date: "1948-02-29" }, "2026-10-12"), null);
  assert.ok(validateProfile({ ...basic, care_notes: "a".repeat(2001) }));
});

test("saving excludes database metadata, trims contact fields and preserves care instructions", () => {
  const clean = normalizeProfile({ ...emptyProfile, name: "  測試  ", care_notes: " 備註 ", id: "client-id", user_id: "untrusted-owner" });
  assert.equal(clean.name, "測試");
  assert.equal(clean.care_notes, " 備註 ");
  assert.equal(clean.birth_date, null);
  assert.equal("user_id" in clean, false);
  assert.equal("id" in clean, false);
});
