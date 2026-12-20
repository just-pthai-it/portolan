// tests/hooks/platform.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";
import { hostFlavor, isFullyQualified, isPartiallyQualified, pathSegments } from "../../hooks/lib/platform.mjs";

test("hostFlavor follows the platform", () => {
  assert.equal(hostFlavor("win32"), win32);
  assert.equal(hostFlavor("linux"), posix);
  assert.equal(hostFlavor("darwin"), posix);
});

test("win32: only drive+separator and UNC paths are fully qualified", () => {
  for (const p of ["C:\\x", "c:/x", "\\\\server\\share\\x", "//server/share"]) {
    assert.equal(isFullyQualified(p, win32), true, p);
  }
  for (const p of ["\\x", "/x", "C:x", "C:", "x", ".\\x", "", undefined]) {
    assert.equal(isFullyQualified(p, win32), false, String(p));
  }
});

test("posix: only paths starting with / are fully qualified", () => {
  assert.equal(isFullyQualified("/x", posix), true);
  for (const p of ["x", "C:\\x", "\\x", "", 42]) {
    assert.equal(isFullyQualified(p, posix), false, String(p));
  }
});

test("win32: drive-less rooted and drive-relative paths are partially qualified", () => {
  for (const p of ["\\x", "/x", "C:x", "C:"]) assert.equal(isPartiallyQualified(p, win32), true, p);
  for (const p of ["C:\\x", "\\\\server\\share", "x", ".\\x"]) assert.equal(isPartiallyQualified(p, win32), false, p);
  assert.equal(isPartiallyQualified("/x", posix), false);
});

test("pathSegments: win32 splits on both separators, posix only on /", () => {
  assert.deepEqual(pathSegments("C:\\a/b\\c", win32), ["C:", "a", "b", "c"]);
  assert.deepEqual(pathSegments("/home/u/a\\b/.env", posix), ["home", "u", "a\\b", ".env"]);
});
