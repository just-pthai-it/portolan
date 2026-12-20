// tests/hooks/target-path.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";
import { resolveTarget } from "../../hooks/lib/target-path.mjs";
import { hostFlavor } from "../../hooks/lib/platform.mjs";
import { isProtectedPath } from "../../hooks/lib/secret-paths.mjs";

test("posix: relative path is joined to cwd", () => {
  assert.equal(resolveTarget("credentials", "/home/u/.aws", posix), "/home/u/.aws/credentials");
});

test("posix: ./ prefix is normalized", () => {
  assert.equal(resolveTarget("./.env", "/repo", posix), "/repo/.env");
});

test("posix: .. segments are normalized", () => {
  assert.equal(resolveTarget("sub/../.env", "/repo", posix), "/repo/.env");
});

test("posix: absolute path ignores cwd and is normalized", () => {
  assert.equal(resolveTarget("/home/u/.aws/x/../credentials", "/repo", posix), "/home/u/.aws/credentials");
});

test("posix: a backslash is an ordinary character", () => {
  assert.equal(resolveTarget("a\\b/.env", "/home/u", posix), "/home/u/a\\b/.env");
  assert.equal(resolveTarget(".\\.env", "/repo", posix), "/repo/.\\.env");
});

test("win32: backslash-relative path is joined to cwd", () => {
  assert.equal(resolveTarget(".\\.env", "C:\\repo", win32), "C:\\repo\\.env");
});

test("win32: forward-slash relative path is joined to cwd", () => {
  assert.equal(resolveTarget("sub/../.env", "C:\\repo", win32), "C:\\repo\\.env");
});

test("win32: fully qualified drive and UNC paths ignore cwd and are normalized", () => {
  assert.equal(resolveTarget("C:\\Users\\u\\.ssh\\.\\id_rsa", "D:\\repo", win32), "C:\\Users\\u\\.ssh\\id_rsa");
  assert.equal(resolveTarget("\\\\srv\\share\\x\\..\\.env", "C:\\repo", win32), "\\\\srv\\share\\.env");
});

test("win32: drive-less rooted paths ignore cwd and are normalized lexically", () => {
  assert.equal(resolveTarget("\\x\\..\\.env", "C:\\repo", win32), "\\.env");
  assert.equal(resolveTarget("/x/.env", "C:\\repo", win32), "\\x\\.env");
  assert.equal(resolveTarget("\\repo\\.env\\x\\..", "C:\\repo", win32), "\\repo\\.env");
  assert.equal(resolveTarget("/repo/.env/x/..", "C:\\repo", win32), "\\repo\\.env");
});

test("win32: drive-relative paths ignore cwd and are normalized lexically", () => {
  assert.equal(resolveTarget("C:x\\.env", "D:\\repo", win32), "C:x\\.env");
  assert.equal(resolveTarget("C:x\\..\\id_rsa", "D:\\repo", win32), "C:id_rsa");
});

test("win32: device paths (\\\\?\\, \\\\.\\) are treated as UNC and normalized", () => {
  assert.equal(resolveTarget("\\\\?\\C:\\repo\\x\\..\\.env", "D:\\repo", win32), "\\\\?\\C:\\repo\\.env");
});

test("win32: resolved partially qualified and device paths are protected", () => {
  for (const p of ["\\repo\\.env\\x\\..", "/repo/.env/x/..", "C:x\\..\\id_rsa", "\\\\?\\C:\\repo\\x\\..\\.env"]) {
    assert.equal(isProtectedPath(resolveTarget(p, "C:\\repo", win32), win32), true, p);
  }
});

test("cwd that is not fully qualified is ignored", () => {
  assert.equal(resolveTarget("credentials", undefined, posix), "credentials");
  assert.equal(resolveTarget("credentials", 42, posix), "credentials");
  assert.equal(resolveTarget("credentials", "rel/dir", posix), "credentials");
  assert.equal(resolveTarget("sub\\..\\.env", "\\repo", win32), ".env");
});

test("non-string or empty target is returned unchanged", () => {
  assert.equal(resolveTarget(undefined, "/repo", posix), undefined);
  assert.equal(resolveTarget("", "/repo", posix), "");
});

test("default flavor is the host's", () => {
  assert.equal(resolveTarget("x/../a.txt", undefined), hostFlavor().normalize("x/../a.txt"));
});
