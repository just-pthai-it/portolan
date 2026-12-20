// tests/hooks/scout-paths.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";
import { heavyDirIn } from "../../hooks/lib/scout-paths.mjs";

test("finds node_modules segment", () => {
  assert.equal(heavyDirIn("/repo/node_modules/react/index.js"), "node_modules");
});

test("win32: both separators split segments", () => {
  assert.equal(heavyDirIn("C:\\repo\\.venv\\Lib\\site.py", undefined, win32), ".venv");
  assert.equal(heavyDirIn("C:/repo/dist\\a.js", undefined, win32), "dist");
});

test("posix: a backslash is an ordinary character", () => {
  assert.equal(heavyDirIn("/repo/a\\node_modules\\b", undefined, posix), null);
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

test("win32: case-insensitive, returns the canonical name", () => {
  assert.equal(heavyDirIn("C:\\repo\\Pods\\x", undefined, win32), "Pods");
  assert.equal(heavyDirIn("C:\\repo\\pods\\x", undefined, win32), "Pods");
  assert.equal(heavyDirIn("C:\\repo\\NODE_MODULES\\x", undefined, win32), "node_modules");
  assert.equal(heavyDirIn("C:\\repo\\Build\\x", undefined, win32), "build");
});

test("posix: exact case only", () => {
  assert.equal(heavyDirIn("/repo/Pods/x", undefined, posix), "Pods");
  assert.equal(heavyDirIn("/repo/pods/x", undefined, posix), null);
  assert.equal(heavyDirIn("/repo/NODE_MODULES/x", undefined, posix), null);
  assert.equal(heavyDirIn("/repo/Build/x", undefined, posix), null);
});

test("normal source path", () => {
  assert.equal(heavyDirIn("/repo/src/app.ts"), null);
});

test("non-string", () => {
  assert.equal(heavyDirIn(undefined), null);
});

test("project under a heavy-named ancestor: only segments after the root count (posix)", () => {
  assert.equal(heavyDirIn("/x/build/myrepo/src/a.ts", "/x/build/myrepo", posix), null);
  assert.equal(heavyDirIn("/x/build/myrepo/dist/a.js", "/x/build/myrepo", posix), "dist");
  assert.equal(heavyDirIn("/x/build/myrepo", "/x/build/myrepo", posix), null);
  assert.equal(heavyDirIn("/x/build/myrepo/src/a.ts", "/x/build/myrepo/", posix), null);
});

test("win32: the root prefix matches case-insensitively, with either separator", () => {
  assert.equal(heavyDirIn("C:\\BUILD\\myrepo\\node_modules\\x", "C:\\build\\myrepo", win32), "node_modules");
  assert.equal(heavyDirIn("C:\\BUILD\\myrepo\\src\\x", "C:\\build\\myrepo", win32), null);
  assert.equal(heavyDirIn("C:/build/myrepo/src/x", "C:\\build\\myrepo", win32), null);
});

test("posix: the root prefix matches exactly", () => {
  assert.equal(heavyDirIn("/X/build/myrepo/src/a.ts", "/x/build/myrepo", posix), "build");
});

test("a sibling that shares the root's text prefix is outside the project", () => {
  assert.equal(heavyDirIn("/x/build/myrepo2/src/a.ts", "/x/build/myrepo", posix), "build");
});

test("paths outside the project, relative paths and globs scan every segment", () => {
  assert.equal(heavyDirIn("/other/build/a.js", "/x/myrepo", posix), "build");
  assert.equal(heavyDirIn("dist/**/*.js", "/x/build/myrepo", posix), "dist");
  assert.equal(heavyDirIn("src/a.ts", "/x/build/myrepo", posix), null);
});

test("no root: every segment is scanned", () => {
  assert.equal(heavyDirIn("/x/build/myrepo/src/a.ts", undefined, posix), "build");
  assert.equal(heavyDirIn("/x/build/myrepo/src/a.ts", "", posix), "build");
  assert.equal(heavyDirIn("/x/build/myrepo/src/a.ts", 42, posix), "build");
});
