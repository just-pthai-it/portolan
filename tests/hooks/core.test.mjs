// tests/hooks/core.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readCore, corePath, CEILINGS } from "../../hooks/lib/core.mjs";

for (const name of ["lead", "worker"]) {
  test(`${name} core exists, is non-empty and within its ceiling`, () => {
    const text = readCore(name);
    assert.ok(text.length > 0, "core is empty");
    assert.ok(text.length <= CEILINGS[name], `${text.length} > ${CEILINGS[name]}`);
  });

  test(`${name} core passes strict UTF-8 decoding`, () => {
    const bytes = readFileSync(corePath(name));
    assert.doesNotThrow(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  });
}

test("ceilings match the decision record", () => {
  assert.deepEqual(CEILINGS, { lead: 5000, worker: 2500 });
});

test("unknown core name throws", () => {
  assert.throws(() => readCore("nope"));
});
