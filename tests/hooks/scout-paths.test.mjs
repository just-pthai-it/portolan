// tests/hooks/scout-paths.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { heavyDirIn } from "../../hooks/lib/scout-paths.mjs";

test("finds node_modules segment", () => {
  assert.equal(heavyDirIn("/repo/node_modules/react/index.js"), "node_modules");
});

test("Windows separators", () => {
  assert.equal(heavyDirIn("C:\\repo\\.venv\\Lib\\site.py"), ".venv");
});

test("glob pattern with heavy dir", () => {
  assert.equal(heavyDirIn("dist/**/*.js"), "dist");
});

test("exclusion pattern starting with ! is skipped", () => {
  assert.equal(heavyDirIn("!dist/**"), null);
  assert.equal(heavyDirIn("!**/node_modules/**"), null);
});

test("exact segment only", () => {
  assert.equal(heavyDirIn("/repo/src/distance.ts"), null);
  assert.equal(heavyDirIn("/repo/my_node_modules_notes.md"), null);
});

test("case-insensitive", () => {
  assert.equal(heavyDirIn("/repo/Pods/x"), "pods");
  assert.equal(heavyDirIn("/repo/NODE_MODULES/x"), "node_modules");
});

test("normal source path", () => {
  assert.equal(heavyDirIn("/repo/src/app.ts"), null);
});

test("non-string", () => {
  assert.equal(heavyDirIn(undefined), null);
});
