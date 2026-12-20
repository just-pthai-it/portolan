// tests/hooks/secret-paths.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";
import { isProtectedPath } from "../../hooks/lib/secret-paths.mjs";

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
];

const win32Protected = [
  ".env",
  "C:\\repo\\.env",
  "C:\\Users\\u\\.ssh\\id_ed25519",
  "C:\\Users\\u\\.aws\\credentials",
  "C:/Users/u/.aws/credentials",
  "\\\\server\\share\\.env.local",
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

test("default flavor is the host's", () => {
  assert.equal(isProtectedPath("/repo/.env"), true);
  assert.equal(isProtectedPath("/repo/src/app.ts"), false);
});

test("non-string input is not protected", () => {
  assert.equal(isProtectedPath(undefined), false);
  assert.equal(isProtectedPath(null), false);
  assert.equal(isProtectedPath(42), false);
});
