// tests/scripts/git-url.test.mjs
// Runs the helper's `remote-url` on made-up URLs in a temporary repository. Nothing contacts a remote.
// A URL is printed only when all of it has a known plain form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const helper = join(root, "skills", "cook", "scripts", "candidate.mjs");
const WITHHELD = "URL withheld";

const PLAIN = [
  "https://example.com/owner/repo.git",
  "HTTPS://Example.com:8443/owner/My%20Project/_git/repo",
  "http://127.0.0.1:9/none.git",
  "ssh://git@example.com:22/owner/repo.git",
  "ssh://example.com/owner/repo.git",
  "git@example.com:owner/repo.git",
  "work-alias:owner/repo.git",
  "/srv/git/two words/repo.git",
  "C:/Users/Some One/repo.git",
  "C:\\repos\\repo.git",
  "../bare.git",
  "file:///srv/git/repo.git",
];
const SECRET = [
  "https://user:TOKEN@example.com/r.git",
  "https://TOKEN@example.com/r.git",
  "HTTPS://TOKEN@example.com/r.git",
  "https://user:p@TOKEN@example.com/r.git",
  "https://u:12/TOKEN@example.com/r.git",
  "https://example.com/r.git?access_token=TOKEN",
  "https://example.com/r.git#TOKEN",
  "helper::https://u:TOKEN@example.com/r.git",
  "ext::sh -c TOKEN",
  " https://user:TOKEN@example.com/r.git",
  "https://example.com/r.git TOKEN",
  "ssh://git:TOKEN@example.com/r.git",
  "https://u:TOKEN@example.com/ssh://example.com/r",
  "user:TOKEN@example.com:owner/repo.git",
  "u:/TOKEN@example.com:owner/repo.git",
  "/srv/git/r.git?access_token=TOKEN",
  "https://example.com/r.git\tTOKEN",
  "https://example.com/r.git\nhttps://u:TOKEN@example.com/r.git",
  "https://example.com/one.git\nhttps://example.com/two.git", // no secret, but one URL with a line break
];

// A temporary repository: `git` configures it, `show` runs the helper on one of its remotes. The
// user's git configuration is left out, so that no rewrite rule of theirs changes a URL.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "portolan-url-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(dir, "no-such-file") };
  const git = (...args) => assert.equal(spawnSync("git", args, { cwd: dir, env }).status, 0, args[0]);
  git("init", "-q");
  const show = (remote) => {
    const r = spawnSync(process.execPath, [helper, "remote-url", "--repo", dir, "--remote", remote], { env, encoding: "utf8" });
    assert.ok(!`${r.stdout}${r.stderr}`.includes("TOKEN"), "a token was printed");
    return r;
  };
  return { git, show };
}

function expectShown(r, push, fetch) {
  const ok = push !== WITHHELD && fetch !== WITHHELD;
  assert.equal(r.status, ok ? 0 : 3, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ok, push, fetch });
  assert.equal(r.stderr, "");
}

test("remote-url prints plain URLs unchanged and withholds every other", (t) => {
  const { git, show } = fixture(t);
  [...PLAIN, ...SECRET].forEach((url, i) => {
    git("config", `remote.r${i}.url`, url);
    const shown = i < PLAIN.length ? url : WITHHELD;
    expectShown(show(`r${i}`), shown, shown);
  });
});

test("remote-url reads push and fetch URLs apart, and withholds several of one kind", (t) => {
  const { git, show } = fixture(t);
  git("config", "remote.two.url", PLAIN[0]);
  git("config", "remote.two.pushurl", PLAIN[3]);
  expectShown(show("two"), PLAIN[3], PLAIN[0]);
  git("config", "--add", "remote.two.pushurl", PLAIN[0]);
  expectShown(show("two"), WITHHELD, PLAIN[0]);
  git("config", "remote.fetch.url", SECRET[0]);
  git("config", "remote.fetch.pushurl", PLAIN[0]);
  expectShown(show("fetch"), PLAIN[0], WITHHELD);
});

test("remote-url checks a URL as git's rewrite rules leave it", (t) => {
  const { git, show } = fixture(t);
  git("config", "url.https://u:TOKEN@example.com/.insteadOf", "both:");
  git("config", "remote.both.url", "both:owner/repo.git");
  expectShown(show("both"), WITHHELD, WITHHELD);
  git("config", "url.https://u:TOKEN@example.com/.pushInsteadOf", "https://push.example.com/");
  git("config", "remote.push.url", "https://push.example.com/r.git");
  expectShown(show("push"), WITHHELD, "https://push.example.com/r.git");
});

test("remote-url shows nothing of git's own error, which can name a URL", (t) => {
  const r = fixture(t).show("https://u:TOKEN@example.com/r.git");
  assert.equal(r.status, 2);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, "candidate: push URL not read\n");
});
