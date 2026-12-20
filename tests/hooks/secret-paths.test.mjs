// tests/hooks/secret-paths.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";
import { isProtectedPath, isProtectedGlob } from "../../hooks/lib/secret-paths.mjs";

const posixProtected = [
  ".env",
  "/repo/.env",
  "/repo/.env.local",
  "/repo/.env.production",
  "/repo/.ENV",
  "/repo/config/prod.env",
  "/home/u/.ssh/id_rsa",
  "/repo/certs/server.pem",
  "/repo/certs/public-cert.pem", // by design: *.pem matches public certificates too
  "/repo/certs/server.key",
  "/repo/certs/store.p12",
  "/repo/certs/store.PFX",
  "/home/u/.netrc",
  "/home/u/.npmrc",
  "/home/u/.pypirc",
  "/repo/credentials.json",
  "/home/u/.aws/credentials",
  "/repo/my folder/.env",
  "/home/u/a\\b/.env", // a backslash is an ordinary character on POSIX
  "/home/u/.ssh/id_rsa_work",
  "/home/u/.ssh/id_ed25519_github",
  "/home/u/.ssh/id_ed25519_sk",
  "/home/u/.ssh/id_ecdsa_sk",
  "/home/u/.git-credentials",
  "/home/u/.pgpass",
];

const win32Protected = [
  ".env",
  "C:\\repo\\.env",
  "C:\\Users\\u\\.ssh\\id_ed25519",
  "C:\\Users\\u\\.aws\\credentials",
  "C:/Users/u/.aws/credentials",
  "\\\\server\\share\\.env.local",
  "C:id_rsa", // drive-relative: the drive prefix is not part of the file name
  "C:credentials.json",
  "C:.env.local",
  "C:\\repo\\.env::$DATA", // NTFS alternate data stream
  "C:\\repo\\.env:stream",
  "C:\\repo\\.env\\", // trailing separator
];

const posixAllowed = [
  "/repo/.env.example",
  "/repo/.env.sample",
  "/repo/.env.template",
  "/repo/.env.dist",
  "/repo/.ENV.Example",
  "/home/u/.ssh/id_rsa.pub",
  "/repo/src/environment.ts",
  "/repo/src/env.ts",
  "/repo/src/dotenv-loader.js",
  "/repo/docs/keys.md",
  "/repo/src/keyboard.key.ts",
  "/repo/credentials",
  "/repo/credentials.md",
  "/repo/README.md",
  "",
  "/home/u/.aws\\credentials", // one file named ".aws\credentials", not credentials inside .aws
  "/home/u/x\\.aws/credentials", // parent directory is "x\.aws", not ".aws"
  "/home/u/.ssh/id_rsa_work.pub",
  "/home/u/.ssh/id_ed25519_sk.pub",
  "/repo/a:.env.example", // posix: a colon is an ordinary character, nothing is stripped
  "/repo/c:x", // posix: no drive prefix
];

const win32Allowed = [
  "C:\\repo\\.env.example",
  "C:\\Users\\u\\.ssh\\id_rsa.pub",
  "C:\\repo\\credentials",
];

for (const p of posixProtected) {
  test(`protected (posix): ${p}`, () => assert.equal(isProtectedPath(p, posix), true));
}
for (const p of win32Protected) {
  test(`protected (win32): ${p}`, () => assert.equal(isProtectedPath(p, win32), true));
}
for (const p of posixAllowed) {
  test(`allowed (posix): ${JSON.stringify(p)}`, () => assert.equal(isProtectedPath(p, posix), false));
}
for (const p of win32Allowed) {
  test(`allowed (win32): ${p}`, () => assert.equal(isProtectedPath(p, win32), false));
}

test("posix: a colon is an ordinary character", () => {
  assert.equal(isProtectedPath("/repo/.env:stream", posix), false);
  assert.equal(isProtectedPath("/repo/C:id_rsa", posix), false);
  assert.equal(isProtectedPath("/repo/a:b/.env", posix), true);
});

test("default flavor is the host's", () => {
  assert.equal(isProtectedPath("/repo/.env"), true);
  assert.equal(isProtectedPath("/repo/src/app.ts"), false);
});

test("non-string input is not protected", () => {
  assert.equal(isProtectedPath(undefined), false);
  assert.equal(isProtectedPath(null), false);
  assert.equal(isProtectedPath(42), false);
});

test("isProtectedGlob checks a literal last segment only", () => {
  for (const flavor of [posix, win32]) {
    for (const g of [".env", "**/.env", "config\\.env.local", "keys/id_rsa", "**/server.pem"]) {
      assert.equal(isProtectedGlob(g, flavor), true, g);
    }
    for (const g of ["*.ts", ".env.example", "**/*.env", "{.env,x}", "id_rsa?", "[.]env", "src/", "", undefined, 5]) {
      assert.equal(isProtectedGlob(g, flavor), false, String(g));
    }
  }
});
