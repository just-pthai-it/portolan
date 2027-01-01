// tests/scripts/candidate.test.mjs
// Real-git fixture tests for skills/cook/scripts/candidate.mjs. Each test gets its own temporary
// repository with a local identity, so the user's git config and home directory are never touched.
// Line-ending settings are left to git's defaults except in the tests that set them on purpose.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs, { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const helper = join(root, "skills", "cook", "scripts", "candidate.mjs");
const POSIX = process.platform !== "win32";

function sh(cwd, args, input) {
  const r = spawnSync("git", args, { cwd, input });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.toString("utf8");
}

function write(dir, rel, content) {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), content);
}

function tempDir(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => {
    // Evidence and snapshot files are read-only; make them writable so cleanup works on every OS.
    const unlock = (p) => {
      for (const name of readdirSync(p, { withFileTypes: true })) {
        const full = join(p, name.name);
        if (name.isDirectory()) unlock(full);
        else if (name.isFile()) chmodSync(full, 0o644);
      }
    };
    try {
      unlock(dir);
    } catch {}
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  return dir;
}

function init(dir, config = {}) {
  sh(dir, ["init", "-q"]);
  for (const [k, v] of Object.entries({ "user.name": "Portolan Test", "user.email": "test@example.invalid", "commit.gpgsign": "false", ...config })) {
    sh(dir, ["config", k, v]);
  }
}

// A repository with one base commit. Returns { dir, base }.
function repo(t, files = {}, config = {}) {
  const dir = tempDir(t, "portolan-cand-");
  init(dir, config);
  const all = { "a.txt": "a\n", "b.txt": "b\n", "plan.md": "# plan\n", ...files };
  for (const [rel, content] of Object.entries(all)) write(dir, rel, content);
  sh(dir, ["add", "-A"]);
  sh(dir, ["commit", "-q", "-m", "base"]);
  return { dir, base: sh(dir, ["rev-parse", "HEAD"]).trim() };
}

// A base commit that also holds index-only entries (path bytes given as Buffers), which are never
// written to the worktree. Returns { dir, base }.
function repoWithEntries(t, entries, config = {}) {
  const dir = tempDir(t, "portolan-cand-");
  init(dir, config);
  write(dir, "a.txt", "a\n");
  sh(dir, ["add", "a.txt"]);
  const blob = sh(dir, ["hash-object", "-w", "a.txt"]).trim();
  const lines = entries.map(({ mode = "100644", oid = blob, path }) => Buffer.concat([Buffer.from(`${mode} ${oid}\t`), Buffer.isBuffer(path) ? path : Buffer.from(path), Buffer.from([0])]));
  sh(dir, ["-c", "core.protectNTFS=false", "update-index", "-z", "--index-info"], Buffer.concat(lines));
  sh(dir, ["commit", "-q", "-m", "base"]);
  return { dir, base: sh(dir, ["rev-parse", "HEAD"]).trim() };
}

function cli(args, cwd) {
  const r = spawnSync(process.execPath, [helper, ...args], { cwd, encoding: "utf8" });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {}
  return { code: r.status, json, stderr: r.stderr };
}

function build(t, r, extra = []) {
  const outRoot = tempDir(t, "portolan-out-");
  const out = join(outRoot, "c1");
  const res = cli(["build", "--worktree", r.dir, "--base", r.base, "--out", out, ...extra]);
  assert.equal(res.code, 0, res.stderr);
  const cand = JSON.parse(readFileSync(join(out, "candidate.json"), "utf8"));
  const patch = readFileSync(join(out, "candidate.patch"), "utf8");
  return { res, out, outRoot, cand, patch, C: res.json.C };
}

function buildFails(t, r) {
  const outRoot = tempDir(t, "portolan-out-");
  const res = cli(["build", "--worktree", r.dir, "--base", r.base, "--out", join(outRoot, "c1")]);
  assert.deepEqual(readdirSync(outRoot), [], "nothing partial is left");
  return res;
}

const paths = (cand) => cand.files.map((f) => `${f.status}:${f.path}`);
const baseTree = (r) => sh(r.dir, ["rev-parse", `${r.base}^{tree}`]).trim();
// The expected identity C comes from the build result the lead keeps, never from candidate.json.
const checkArgs = (r, out, C, extra = []) => ["check", "--worktree", r.dir, "--dir", out, "--base", C.base, "--tree", C.tree, "--evidence", C.evidence, "--patch-sha256", C.patch, "--files-sha256", C.files, ...extra];

test("a clean worktree gives the base tree, an empty patch and a clean index", (t) => {
  const r = repo(t);
  const { cand, patch } = build(t, r);
  assert.deepEqual(cand.files, []);
  assert.equal(cand.tree, baseTree(r));
  assert.equal(cand.indexClean, true);
  assert.equal(patch, "");
});

test("an unstaged edit is in the candidate", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  const { cand, patch } = build(t, r);
  assert.deepEqual(paths(cand), ["modified:a.txt"]);
  assert.equal(cand.indexClean, true);
  assert.match(patch, /\+a2/);
});

test("a staged-only edit is in the candidate and flagged by the index audit", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  sh(r.dir, ["add", "a.txt"]);
  const { cand } = build(t, r);
  assert.deepEqual(paths(cand), ["modified:a.txt"]);
  assert.equal(cand.indexClean, false);
  assert.deepEqual(cand.staged, [{ status: "modified", path: "a.txt" }]);
});

test("a staged edit cancelled by an unstaged revert leaves the candidate empty but the index flagged", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  sh(r.dir, ["add", "a.txt"]);
  write(r.dir, "a.txt", "a\n");
  const { cand } = build(t, r);
  assert.deepEqual(cand.files, []);
  assert.equal(cand.tree, baseTree(r));
  assert.equal(cand.indexClean, false);
  assert.deepEqual(cand.staged.map((s) => s.path), ["a.txt"]);
});

test("staged and unstaged edits in one file give the final working-tree content", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  sh(r.dir, ["add", "a.txt"]);
  write(r.dir, "a.txt", "a3\n");
  const { cand, patch } = build(t, r);
  assert.deepEqual(paths(cand), ["modified:a.txt"]);
  assert.match(patch, /\+a3/);
  assert.doesNotMatch(patch, /\+a2/);
});

test("odd names are handled literally and sorted by bytes", (t) => {
  const r = repo(t, { "x.txt": "x\n", "[x].txt": "bracket\n", "sp ace.txt": "s\n" });
  write(r.dir, "x.txt", "x2\n");
  write(r.dir, "[x].txt", "bracket2\n");
  write(r.dir, "sp ace.txt", "s2\n");
  write(r.dir, "-lead.txt", "dash\n");
  write(r.dir, "\u00e9.txt", "accent\n");
  if (POSIX) {
    write(r.dir, "new\nline.txt", "nl\n");
    write(r.dir, "star*.txt", "star\n");
  }
  const { cand, patch } = build(t, r);
  const expected = ["added:-lead.txt", "modified:[x].txt", ...(POSIX ? ["added:new\nline.txt"] : []), "modified:sp ace.txt", ...(POSIX ? ["added:star*.txt"] : []), "modified:x.txt", "added:\u00e9.txt"];
  assert.deepEqual(paths(cand), expected);
  assert.equal(patch.split("diff --git a/x.txt b/x.txt").length - 1, 1);
});

test("a deletion is in the candidate with no blob", (t) => {
  const r = repo(t);
  unlinkSync(join(r.dir, "b.txt"));
  const { cand, patch } = build(t, r);
  assert.deepEqual(cand.files, [{ status: "deleted", path: "b.txt", oldMode: "100644", newMode: "000000", blob: null }]);
  assert.match(patch, /deleted file mode/);
});

test("a rename appears as a deletion plus an addition", (t) => {
  const r = repo(t);
  sh(r.dir, ["mv", "b.txt", "c.txt"]);
  sh(r.dir, ["reset", "-q"]);
  const { cand } = build(t, r);
  assert.deepEqual(paths(cand), ["deleted:b.txt", "added:c.txt"]);
});

test("an untracked file is in the candidate and in the patch", (t) => {
  const r = repo(t);
  write(r.dir, "src/new.js", "export {};\n");
  const { cand, patch } = build(t, r);
  assert.deepEqual(paths(cand), ["added:src/new.js"]);
  assert.match(patch, /new file mode 100644/);
});

test("an ignored file is not in the candidate and is listed outside the identity", (t) => {
  const r = repo(t, { ".gitignore": "out/\n" });
  write(r.dir, "out/log.txt", "x\n");
  const { cand } = build(t, r);
  assert.deepEqual(cand.files, []);
  assert.equal(cand.tree, baseTree(r));
  assert.deepEqual(cand.ignoredNotInIdentity, ["out/"]);
});

test("a binary change is written as a binary patch", (t) => {
  const r = repo(t, { "bin.dat": Buffer.from([0, 1, 2, 3, 255]) });
  write(r.dir, "bin.dat", Buffer.from([0, 9, 8, 7, 255, 0]));
  const { cand, patch } = build(t, r);
  assert.deepEqual(paths(cand), ["modified:bin.dat"]);
  assert.match(patch, /GIT binary patch/);
});

test("the same worktree gives the same tree and byte-identical evidence", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  write(r.dir, "z.txt", "z\n");
  const one = build(t, r);
  const two = build(t, r);
  assert.equal(one.cand.tree, two.cand.tree);
  assert.deepEqual(one.C, two.C);
  assert.match(one.C.evidence, /^[0-9a-f]{16}$/);
  assert.equal(readFileSync(join(one.out, "files.txt"), "utf8"), "modified\t100644\ta.txt\nadded\t100644\tz.txt\n");
  for (const f of ["candidate.json", "files.txt", "candidate.patch"]) assert.equal(statSync(join(one.out, f)).mode & 0o222, 0, f);
});

test("an existing output directory is refused and nothing partial is left", (t) => {
  const r = repo(t);
  const { out, outRoot } = build(t, r);
  const again = cli(["build", "--worktree", r.dir, "--base", r.base, "--out", out]);
  assert.equal(again.code, 3);
  assert.deepEqual(readdirSync(outRoot), ["c1"]);
});

test("a base that does not resolve, or looks like an option, is NOT RUN and writes nothing", (t) => {
  const r = repo(t);
  for (const base of ["no-such-ref", "--output=x"]) {
    const outRoot = tempDir(t, "portolan-out-");
    const res = cli(["build", "--worktree", r.dir, "--base", base, "--out", join(outRoot, "c1")]);
    assert.equal(res.code, 2, base);
    assert.deepEqual(readdirSync(outRoot), []);
  }
  assert.equal(existsSync(join(r.dir, "x")), false);
});

test("an executable-bit change is part of the identity", { skip: POSIX ? false : "the executable bit is not tracked on Windows" }, (t) => {
  const r = repo(t);
  chmodSync(join(r.dir, "a.txt"), 0o755);
  const { cand, patch } = build(t, r);
  assert.deepEqual(cand.files.map((f) => [f.path, f.oldMode, f.newMode]), [["a.txt", "100644", "100755"]]);
  assert.notEqual(cand.tree, baseTree(r));
  assert.match(patch, /old mode 100644\nnew mode 100755/);
});

test("a regular file replaced by a symlink is a type change", { skip: POSIX ? false : "symlink fixtures need POSIX" }, (t) => {
  const r = repo(t);
  unlinkSync(join(r.dir, "a.txt"));
  symlinkSync("b.txt", join(r.dir, "a.txt"));
  const { cand } = build(t, r);
  assert.deepEqual(cand.files.map((f) => [f.status, f.path, f.newMode]), [["typechange", "a.txt", "120000"]]);
});

test("core.autocrlf=true: a CRLF copy of the base content is no change", (t) => {
  const r = repo(t, {}, { "core.autocrlf": "true" });
  write(r.dir, "a.txt", "a\r\n");
  assert.equal(build(t, r).cand.tree, baseTree(r));
  write(r.dir, "a.txt", "a2\r\n");
  const { cand, patch } = build(t, r);
  assert.deepEqual(paths(cand), ["modified:a.txt"]);
  assert.match(patch, /\+a2\n/);
  assert.doesNotMatch(patch, /\r/);
});

test(".gitattributes eol=crlf: the candidate holds normalized content", (t) => {
  const r = repo(t, { ".gitattributes": "*.bat text eol=crlf\n", "x.bat": "echo x\r\n" });
  write(r.dir, "new.bat", "echo new\r\n");
  const { cand } = build(t, r);
  assert.deepEqual(paths(cand), ["added:new.bat"]);
  const blob = sh(r.dir, ["cat-file", "blob", cand.files[0].blob]);
  assert.equal(blob, "echo new\n");
});

test("the patch applied to the base in a detached worktree gives the same tree", (t) => {
  const r = repo(t, { "bin.dat": Buffer.from([0, 1, 2, 3, 255]), "dir/keep.txt": "k\n" });
  write(r.dir, "a.txt", "a2\n");
  unlinkSync(join(r.dir, "b.txt"));
  write(r.dir, "bin.dat", Buffer.from([0, 9, 8, 7, 255, 0]));
  write(r.dir, "dir/new.txt", "n\n");
  if (POSIX) chmodSync(join(r.dir, "dir/keep.txt"), 0o755);
  const { cand, out } = build(t, r);
  const wt = join(tempDir(t, "portolan-apply-"), "wt");
  sh(r.dir, ["worktree", "add", "-q", "--detach", wt, r.base]);
  t.after(() => spawnSync("git", ["worktree", "remove", "--force", wt], { cwd: r.dir }));
  sh(wt, ["apply", "--index", "--binary", join(out, "candidate.patch")]);
  assert.equal(sh(wt, ["write-tree"]).trim(), cand.tree);
});

test("an embedded repository is NOT RUN with an explicit reason", (t) => {
  const r = repo(t);
  const nested = join(r.dir, "nested");
  mkdirSync(nested);
  init(nested);
  write(nested, "n.txt", "n\n");
  sh(nested, ["add", "n.txt"]);
  sh(nested, ["commit", "-q", "-m", "n"]);
  const res = buildFails(t, r);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /"nested".*embedded repository/);
});

// A base with a.txt and a symlink "link" to the given target. Without POSIX symlinks, git keeps
// the link as a plain file holding the target text and keeps mode 120000 when it changes.
function repoWithLink(t, target) {
  const dir = tempDir(t, "portolan-cand-");
  init(dir, POSIX ? {} : { "core.symlinks": "false" });
  write(dir, "a.txt", "a\n");
  sh(dir, ["add", "a.txt"]);
  const oid = sh(dir, ["hash-object", "-w", "--stdin"], Buffer.from(target)).trim();
  sh(dir, ["update-index", "-z", "--index-info"], Buffer.from(`120000 ${oid}\tlink\0`));
  sh(dir, ["commit", "-q", "-m", "base"]);
  sh(dir, ["reset", "-q", "--hard"]);
  return { dir, base: sh(dir, ["rev-parse", "HEAD"]).trim() };
}

test("a changed symlink whose target leaves the worktree is NOT RUN", (t) => {
  const r = repoWithLink(t, "a.txt");
  if (POSIX) {
    unlinkSync(join(r.dir, "link"));
    symlinkSync("../../outside/secret", join(r.dir, "link"));
  } else {
    writeFileSync(join(r.dir, "link"), "../../outside/secret");
  }
  const res = buildFails(t, r);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /"link".*outside the worktree/);
});

test("an unchanged symlink in the base whose target leaves the worktree does not stop the build", (t) => {
  const r = repoWithLink(t, "../../outside/secret");
  write(r.dir, "a.txt", "a2\n");
  const { cand } = build(t, r);
  assert.deepEqual(paths(cand), ["modified:a.txt"]);
});

test("a path that is not valid UTF-8 is NOT RUN, never decoded lossily", (t) => {
  const r = repoWithEntries(t, [{ path: Buffer.from([0x62, 0x61, 0x64, 0xff, 0x2e, 0x74, 0x78, 0x74]) }]);
  const res = buildFails(t, r);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /not valid UTF-8 \(bytes 626164ff2e747874\)/);
});

test("Windows-only unsupported names are NOT RUN on Windows and supported elsewhere", (t) => {
  const r = repoWithEntries(t, [{ path: "aux.txt" }, { path: "a:b.txt" }, { path: "trail." }]);
  const outRoot = tempDir(t, "portolan-out-");
  const res = cli(["build", "--worktree", r.dir, "--base", r.base, "--out", join(outRoot, "c1")]);
  if (POSIX) {
    assert.equal(res.code, 0, res.stderr);
  } else {
    assert.equal(res.code, 2);
    assert.match(res.stderr, /invalid path|Windows/);
    assert.deepEqual(readdirSync(outRoot), []);
  }
});

test("unsupportedPath states the supported subset", async () => {
  const { unsupportedPath } = await import(pathToFileURL(helper).href);
  for (const bad of ["a:b.txt", "file.txt:stream", "trail.", "space ", "AUX", "aux.txt", "con.tar.gz", "dir/LPT1", "COM\u00b9", "x<y", "q?.md"]) {
    assert.ok(unsupportedPath(bad, true), bad);
    assert.equal(unsupportedPath(bad, false), null, bad);
  }
  for (const ok of ["auxiliary.txt", "a.b/c", "-lead.txt", "\u00e9.txt", "con-fig.md"]) assert.equal(unsupportedPath(ok, true), null, ok);
  for (const bad of ["", "/abs", "a//b", "./a", "a/../b", ".git/config", "x/.GIT/y"]) assert.ok(unsupportedPath(bad, false), bad);
});

test("check passes on an unchanged candidate and catches an edit to an already-changed file", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  const { out, C } = build(t, r);
  assert.equal(cli(checkArgs(r, out, C)).code, 0);
  write(r.dir, "a.txt", "a3\n");
  const res = cli(checkArgs(r, out, C));
  assert.equal(res.code, 3);
  assert.equal(res.json.same, false);
  assert.deepEqual(res.json.changed, ["a.txt"]);
});

test("check stops when something is staged", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  const { out, C } = build(t, r);
  sh(r.dir, ["add", "a.txt"]);
  const res = cli(checkArgs(r, out, C));
  assert.equal(res.code, 3);
  assert.equal(res.json.same, true);
  assert.equal(res.json.indexClean, false);
});

test("check compares the evidence files with the identity the lead holds, not with candidate.json", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  const { out, C } = build(t, r);
  const record = join(out, "candidate.json");
  chmodSync(record, 0o644);
  writeFileSync(record, "not even JSON\n");
  assert.equal(cli(checkArgs(r, out, C)).code, 0, "candidate.json is informational");
  assert.match(cli(checkArgs(r, out, { ...C, evidence: "0".repeat(16) })).json.problems.join("\n"), /evidence id does not follow/);
  chmodSync(join(out, "candidate.patch"), 0o644);
  writeFileSync(join(out, "candidate.patch"), "tampered\n");
  const tampered = cli(checkArgs(r, out, C));
  assert.equal(tampered.code, 3);
  assert.equal(tampered.json.evidenceOk, false);
  assert.match(tampered.json.problems.join("\n"), /candidate\.patch: the file on disk is not the expected evidence/);
  unlinkSync(join(out, "files.txt"));
  assert.equal(cli(checkArgs(r, out, C)).code, 2);
  assert.equal(cli(checkArgs(r, out, { ...C, tree: "nope" })).code, 2);
});

test("check catches a record, list and patch replaced together with a fresh coherent set", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  const first = build(t, r);
  write(r.dir, "a.txt", "a2, then changed by a worker\n");
  const second = build(t, r);
  for (const f of ["candidate.json", "files.txt", "candidate.patch"]) {
    chmodSync(join(first.out, f), 0o644);
    writeFileSync(join(first.out, f), readFileSync(join(second.out, f)));
  }
  const res = cli(checkArgs(r, first.out, first.C));
  assert.equal(res.code, 3);
  assert.equal(res.json.same, false);
  assert.match(res.json.problems.join("\n"), /candidate\.patch: the file on disk is not the expected evidence/);
});

test("check is stable when the user's diff settings change between build and check", (t) => {
  const lines = Array.from({ length: 20 }, (_, i) => (i === 1 ? "" : `line ${i + 1}`));
  const r = repo(t, { "long.txt": `${lines.join("\n")}\n` });
  lines[0] = "line 1, changed";
  lines[14] = "line 15, changed";
  write(r.dir, "long.txt", `${lines.join("\n")}\n`);
  const { out, C, patch } = build(t, r);
  assert.equal(patch.split("\n@@ ").length - 1, 2, "two hunks");
  for (const [k, v] of [["diff.algorithm", "patience"], ["diff.indentHeuristic", "false"], ["diff.suppressBlankEmpty", "true"], ["diff.interHunkContext", "10"]]) sh(r.dir, ["config", k, v]);
  const res = cli(checkArgs(r, out, C));
  assert.equal(res.code, 0, JSON.stringify(res.json?.problems ?? res.stderr));
});

test("check lists ignored files that exist now without failing", (t) => {
  const r = repo(t, { ".gitignore": "*.log\n" });
  write(r.dir, "a.txt", "a2\n");
  const { out, C } = build(t, r);
  write(r.dir, "test-run.log", "ok\n");
  const res = cli(checkArgs(r, out, C));
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.ignoredNow, ["test-run.log"]);
});

test("pin-inputs hashes inputs, says where each is read, ties them to repo, base and branch, and creates nothing", (t) => {
  const r = repo(t, { "docs/dr.md": "# dr\n" });
  write(r.dir, "plan.md", "# plan, edited\n");
  write(r.dir, ".portolan/tasks/demo/inputs.md", "answers\n");
  write(r.dir, "plans/notes.md", "the project's own\n");
  const before = sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]);
  const args = (branch) => ["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", branch, "--", "plan.md", "docs/dr.md", ".portolan/tasks/demo/inputs.md", "plans/notes.md"];
  const res = cli(args("portolan/demo"));
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.inputs.map((i) => [i.path, i.inBase, i.read]), [[".portolan/tasks/demo/inputs.md", false, "main"], ["docs/dr.md", true, "worktree"], ["plan.md", false, "snapshot"], ["plans/notes.md", false, "snapshot"]]);
  assert.match(res.json.setId, /^[0-9a-f]{16}$/);
  assert.equal(res.json.branch, "portolan/demo");
  assert.notEqual(cli(args("portolan/other")).json.setId, res.json.setId);
  assert.equal(cli(args("bad..name")).code, 3);
  assert.equal(sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]), before);
});

test("pin-inputs reads an input from a snapshot when its mode or its bytes differ from the base", (t) => {
  const r = repo(t, { "crlf.md": "c\r\n", "tool.sh": "echo\n" }, { "core.autocrlf": "true" });
  sh(r.dir, ["update-index", "--chmod=+x", "tool.sh"]);
  sh(r.dir, ["commit", "-q", "-m", "executable"]);
  const base = sh(r.dir, ["rev-parse", "HEAD"]).trim();
  assert.equal(sh(r.dir, ["show", `${base}:crlf.md`]), "c\n", "the base holds LF");
  const res = cli(["pin-inputs", "--repo", r.dir, "--base", base, "--branch", "portolan/demo", "--", "a.txt", "crlf.md", "tool.sh"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.inputs.map((i) => [i.path, i.inBase, i.read]), [["a.txt", true, "worktree"], ["crlf.md", false, "snapshot"], ["tool.sh", false, "snapshot"]]);
});

test("pin-inputs rejects unsafe paths", (t) => {
  const r = repo(t);
  mkdirSync(join(r.dir, "dir"));
  for (const bad of ["../x.md", "/etc/passwd", "C:/x.md", "a\\b.md", "./plan.md", "dir", "missing.md", ".git/config"]) {
    const res = cli(["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--", bad]);
    assert.equal(res.code, 3, bad);
  }
});

test("pin-inputs rejects an input behind a symlink", (t) => {
  const r = repo(t);
  const outside = tempDir(t, "portolan-outside-");
  writeFileSync(join(outside, "secret.md"), "x\n");
  try {
    symlinkSync(outside, join(r.dir, "link"), POSIX ? "dir" : "junction");
  } catch (err) {
    t.skip(`cannot create a symlink here (${err.code})`);
    return;
  }
  const res = cli(["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--", "link/secret.md"]);
  assert.equal(res.code, 3);
  assert.match(res.stderr, /symlink/);
});

// The one line README recommends for the root .gitignore.
const IGNORED = { ".gitignore": "/.portolan/\n" };
// A task folder name: the local time the plan was created (YYMMDD-HHMM), then the slug.
const TASK = "261221-1430-demo";

function reportsFor(r) {
  const res = cli(["reports-init", "--repo", r.dir, "--task", TASK]);
  assert.equal(res.code, 0, res.stderr);
  return res.json;
}

test("reports-init creates a fresh run directory for each run next to the shared flat reports folder", (t) => {
  const r = repo(t, IGNORED);
  const one = reportsFor(r);
  assert.match(one.runId, /^\d{8}-\d{6}-[0-9a-f]{4}$/);
  assert.equal(one.run, join(r.dir, ".portolan", "tasks", TASK, "runs", one.runId));
  assert.equal(one.reports, join(r.dir, ".portolan", "tasks", TASK, "reports"));
  assert.deepEqual(readdirSync(one.run).sort(), ["candidates", "inputs"]);
  assert.deepEqual(readdirSync(one.reports), []);
  writeFileSync(join(one.reports, "261221-1431-builder-r0.md"), "a report\n");
  const two = reportsFor(r);
  assert.notEqual(two.runId, one.runId);
  assert.equal(two.reports, one.reports, "every run of a task shares one flat reports folder");
  assert.deepEqual(readdirSync(two.reports), ["261221-1431-builder-r0.md"], "reports-init never removes or reuses a report");
  for (const bad of ["Bad_Topic", "demo", "2612211430-demo", "261221-1430-"]) {
    assert.equal(cli(["reports-init", "--repo", r.dir, "--task", bad]).code, 2, bad);
  }
  assert.deepEqual(readdirSync(join(r.dir, ".portolan", "tasks")), [TASK], "a name without a time creates nothing");
});

test("reports-init works when .portolan/tasks/ is tracked and not ignored, and writes no .gitignore anywhere", (t) => {
  const r = repo(t, { [`.portolan/tasks/${TASK}/plan.md`]: "# a tracked plan\n" });
  const rep = reportsFor(r);
  assert.deepEqual(readdirSync(rep.run).sort(), ["candidates", "inputs"]);
  assert.equal(existsSync(join(r.dir, ".gitignore")), false);
  assert.deepEqual(readdirSync(join(r.dir, ".portolan")), ["tasks"]);
  assert.equal(existsSync(join(r.dir, "plans")), false);
  assert.deepEqual(readdirSync(join(r.dir, ".portolan", "tasks", TASK, "runs")), [rep.runId]);
});

test("reports-init and setup-check refuse a symlinked .portolan or .portolan/tasks", (t) => {
  for (const link of [".portolan", ".portolan/tasks"]) {
    const r = repo(t, IGNORED);
    const outside = tempDir(t, "portolan-outside-");
    if (link !== ".portolan") mkdirSync(join(r.dir, ".portolan"));
    try {
      symlinkSync(outside, join(r.dir, link), POSIX ? "dir" : "junction");
    } catch (err) {
      t.skip(`cannot create a symlink here (${err.code})`);
      return;
    }
    assert.equal(cli(["reports-init", "--repo", r.dir, "--task", TASK]).code, 3, link);
    const setup = cli(["setup-check", "--repo", r.dir, "--task", TASK, "--branch", "portolan/demo"]);
    assert.equal(setup.code, 3, link);
    assert.ok(setup.json.problems.includes(`${link} is a symlink`), JSON.stringify(setup.json.problems));
    assert.deepEqual(readdirSync(outside), [], link);
  }
});

test("reports-init refuses a symlinked reports or runs folder inside the task folder", (t) => {
  for (const name of ["reports", "runs"]) {
    const r = repo(t, IGNORED);
    const outside = tempDir(t, "portolan-outside-");
    mkdirSync(join(r.dir, ".portolan", "tasks", TASK), { recursive: true });
    try {
      symlinkSync(outside, join(r.dir, ".portolan", "tasks", TASK, name), POSIX ? "dir" : "junction");
    } catch (err) {
      t.skip(`cannot create a symlink here (${err.code})`);
      return;
    }
    const res = cli(["reports-init", "--repo", r.dir, "--task", TASK]);
    assert.equal(res.code, 3, name);
    assert.deepEqual(readdirSync(outside), [], name);
  }
});

test("path-check accepts a name inside the repository that starts with two dots", (t) => {
  const r = repo(t);
  const res = cli(["path-check", "--repo", r.dir, "--", "..foo/", join(r.dir, "..foo") + "/"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.paths.map((p) => p.path), ["..foo/", "..foo/"]);
  assert.equal(cli(["path-check", "--repo", r.dir, "--", "../foo/"]).code, 3);
});

test("setup-check tells an absent branch from an existing one, creating nothing", (t) => {
  const r = repo(t);
  const before = sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]);
  const ok = cli(["setup-check", "--repo", r.dir, "--task", TASK, "--branch", "portolan/demo"]);
  assert.equal(ok.code, 0, ok.stderr);
  assert.equal(ok.json.branchExists, false);
  assert.equal(ok.json.base, r.base);
  assert.equal(ok.json.worktreePath, join(r.dir, ".portolan", "worktrees", TASK));
  assert.equal(ok.json.reports, join(r.dir, ".portolan", "tasks", TASK, "reports"));
  assert.equal(ok.json.runsParent, join(r.dir, ".portolan", "tasks", TASK, "runs"));
  sh(r.dir, ["branch", "portolan/demo"]);
  const taken = cli(["setup-check", "--repo", r.dir, "--task", TASK, "--branch", "portolan/demo"]);
  assert.equal(taken.code, 3);
  assert.equal(taken.json.branchExists, true);
  assert.equal(cli(["setup-check", "--repo", r.dir, "--task", TASK, "--branch", "bad..name"]).code, 3);
  assert.equal(cli(["setup-check", "--repo", r.dir, "--task", TASK, "--branch", "portolan/x", "--base", "--all"]).json.base, null);
  const other = "261221-1500-other";
  mkdirSync(join(r.dir, ".portolan", "worktrees", other), { recursive: true });
  assert.match(cli(["setup-check", "--repo", r.dir, "--task", other, "--branch", "portolan/other"]).json.problems.join("\n"), /worktree directory already exists/);
  assert.equal(existsSync(join(r.dir, ".portolan", "worktrees", other)), true, "a collision is never cleaned up");
  const old = cli(["setup-check", "--repo", r.dir, "--task", "demo", "--branch", "portolan/demo2"]);
  assert.equal(old.code, 3, "a name without a time is refused, never guessed");
  assert.match(old.json.problems.join("\n"), /task folder name/);
  rmSync(join(r.dir, ".portolan"), { recursive: true });
  assert.equal(sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]), before);
  assert.equal(existsSync(join(r.dir, ".gitignore")), false);
});

test("setup-check reports a repository without commits", (t) => {
  const dir = tempDir(t, "portolan-empty-");
  sh(dir, ["init", "-q"]);
  const res = cli(["setup-check", "--repo", dir, "--task", TASK, "--branch", "portolan/demo"]);
  assert.equal(res.code, 3);
  assert.equal(res.json.hasCommits, false);
});

// The cook layout: a project .gitignore that does not name .portolan/, the plan in .portolan/tasks/
// (not in the base), a decision record in the base, an edited tracked note (a snapshot input),
// and the worktree on portolan/demo.
function cookSetup(t, config = {}) {
  const r = repo(t, { ".gitignore": "/out/\n", "docs/dr.md": "# dr\n", "notes.md": "# notes\n" }, config);
  write(r.dir, ".portolan/tasks/demo/plan.md", "# plan\n");
  write(r.dir, "notes.md", "# notes, edited\n");
  const rep = reportsFor(r);
  const inputs = [".portolan/tasks/demo/plan.md", "docs/dr.md", "notes.md"];
  const pin = cli(["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--", ...inputs]).json;
  const copy = cli(["copy-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--reports", rep.run, "--expect-set", pin.setId, "--", ...inputs]);
  assert.equal(copy.code, 0, copy.stderr);
  const wt = join(r.dir, ".portolan", "worktrees", "demo");
  sh(r.dir, ["worktree", "add", "-q", "-b", "portolan/demo", "--", wt, r.base]);
  t.after(() => spawnSync("git", ["worktree", "remove", "--force", wt], { cwd: r.dir }));
  return { r, rep, pin, copy: copy.json, wt };
}

test("copy-inputs copies only inputs outside .portolan/tasks/ and the base, read-only, and verify-inputs catches drift", (t) => {
  const { r, rep, pin, copy, wt } = cookSetup(t);
  assert.deepEqual([copy.copied, copy.inWorktree, copy.inPlace], [1, 1, 1]);
  const files = join(rep.run, "inputs", pin.setId, "files");
  assert.equal(readFileSync(join(files, "notes.md"), "utf8"), "# notes, edited\n");
  assert.equal(statSync(join(files, "notes.md")).mode & 0o222, 0);
  assert.equal(statSync(copy.manifest).mode & 0o222, 0);
  assert.equal(existsSync(join(files, ".portolan")), false);
  assert.equal(existsSync(join(files, "docs")), false);
  const verify = (set) => ["verify-inputs", "--manifest", copy.manifest, "--expect-set", set, "--repo", r.dir, "--worktree", wt];
  assert.equal(cli(verify(pin.setId)).code, 0);
  assert.equal(cli(verify("0000000000000000")).code, 3);
  write(r.dir, ".portolan/tasks/demo/plan.md", "# plan, edited during the run\n");
  const drift = cli(verify(pin.setId));
  assert.equal(drift.code, 3);
  assert.match(drift.json.problems.join("\n"), /\.portolan\/tasks\/demo\/plan\.md.*source/);
});

test("verify-inputs compares an input read in the worktree as git sees it, so core.autocrlf is no drift", (t) => {
  const { r, pin, copy, wt } = cookSetup(t, { "core.autocrlf": "true" });
  assert.deepEqual(pin.inputs.map((i) => [i.path, i.read]), [[".portolan/tasks/demo/plan.md", "main"], ["docs/dr.md", "worktree"], ["notes.md", "snapshot"]]);
  assert.equal(readFileSync(join(wt, "docs", "dr.md"), "utf8"), "# dr\r\n", "the worktree checkout converted the line endings");
  const verify = ["verify-inputs", "--manifest", copy.manifest, "--expect-set", pin.setId, "--repo", r.dir, "--worktree", wt];
  const ok = cli(verify);
  assert.equal(ok.code, 0, JSON.stringify(ok.json));
  write(wt, "docs/dr.md", "# dr\n");
  assert.equal(cli(verify).code, 0, "a line-ending-only change is no change to git");
  write(wt, "docs/dr.md", "# dr, edited by a worker\r\n");
  const drift = cli(verify);
  assert.equal(drift.code, 3);
  assert.deepEqual(drift.json.problems, ['"docs/dr.md": worktree copy changed']);
});

test("verify-inputs ties the input set to the approved branch and base", (t) => {
  const { r, pin, copy, wt } = cookSetup(t);
  const verify = ["verify-inputs", "--manifest", copy.manifest, "--expect-set", pin.setId, "--repo", r.dir, "--worktree", wt];
  sh(wt, ["switch", "-q", "-c", "elsewhere"]);
  assert.match(cli(verify).json.problems.join("\n"), /not on the approved branch/);
  sh(wt, ["switch", "-q", "portolan/demo"]);
  write(wt, "a.txt", "a2\n");
  sh(wt, ["commit", "-q", "-am", "moved"]);
  assert.match(cli(verify).json.problems.join("\n"), /HEAD is not the expected commit/);
});

test("build and check bind the confirmed input set and flag a changed input", (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  const w = { dir: wt, base: r.base };
  write(wt, "a.txt", "a2\n");
  const set = ["--manifest", copy.manifest, "--expect-set", pin.setId];
  const { cand, out, C } = build(t, w, set);
  assert.equal(cand.inputSet, pin.setId);
  assert.equal(cli(checkArgs(w, out, C, set)).code, 0);
  assert.equal(cli(checkArgs(w, out, C)).code, 3, "a check without the input set does not match the evidence id");
  write(wt, "docs/dr.md", "# dr, edited by a worker\n");
  const res = cli(checkArgs(w, out, C, set));
  assert.equal(res.code, 3);
  assert.equal(res.json.same, true, "the input is reset to the base in the candidate");
  assert.deepEqual(res.json.excluded, [{ status: "modified", path: "docs/dr.md" }]);
});

test("--head: with a phase committed, verify-inputs, build and check expect HEAD there while the candidate keeps the run's base", (t) => {
  const { r, pin, copy, wt } = cookSetup(t);
  const w = { dir: wt, base: r.base };
  const set = ["--manifest", copy.manifest, "--expect-set", pin.setId];
  write(wt, "a.txt", "a2\n");
  sh(wt, ["commit", "-q", "-am", "phase 1"]);
  const tip = sh(wt, ["rev-parse", "HEAD"]).trim();
  write(wt, "b.txt", "b2\n");
  const verify = ["verify-inputs", ...set, "--repo", r.dir, "--worktree", wt];
  assert.equal(cli(verify).code, 3, "without --head, HEAD must be the base");
  assert.equal(cli([...verify, "--head", tip]).code, 0);
  const head = [...set, "--head", tip];
  const { res, cand, out, C } = build(t, w, head);
  assert.equal(res.json.indexClean, true);
  assert.deepEqual([C.base, ...paths(cand)], [r.base, "modified:a.txt", "modified:b.txt"], "the whole change from the base");
  assert.equal(cli(checkArgs(w, out, C, head)).code, 0);
  assert.equal(cli(checkArgs(w, out, C, set)).json.indexClean, false);
  assert.equal(cli(checkArgs(w, out, C, [...set, "--head", tip.slice(0, 12)])).code, 2, "--head needs a full id");
  // The last commit goes on the tip and holds the tree the gates judged.
  const staged = (expect) => cli(["staged-check", "--worktree", wt, "--base", tip, "--tree", C.tree, "--branch", "portolan/demo", "--expect", expect]);
  assert.deepEqual(staged("base").json.changes.map((c) => c.path), ["b.txt"]);
  sh(wt, ["add", "b.txt"]);
  assert.equal(staged("candidate").code, 0);
  sh(wt, ["commit", "-q", "-m", "phase 2"]);
  const last = staged("commit");
  assert.equal(last.code, 0, JSON.stringify(last.json));
  assert.deepEqual(last.json.commit.parents, [tip]);
});

test("an input changed in the worktree before the build is excluded, and check stops until it is reverted", (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  const w = { dir: wt, base: r.base };
  const set = ["--manifest", copy.manifest, "--expect-set", pin.setId];
  write(wt, "a.txt", "a2\n");
  write(wt, "docs/dr.md", "# dr, edited by a worker\n");
  const { res, cand, out, C } = build(t, w, set);
  assert.deepEqual(res.json.excluded, [{ status: "modified", path: "docs/dr.md" }]);
  assert.deepEqual(paths(cand), ["modified:a.txt"], "the input is reset to the base in the candidate");
  const stop = cli(checkArgs(w, out, C, set));
  assert.equal(stop.code, 3);
  assert.deepEqual([stop.json.same, stop.json.evidenceOk, stop.json.indexClean], [true, true, true]);
  assert.deepEqual(stop.json.excluded, [{ status: "modified", path: "docs/dr.md" }]);
  write(wt, "docs/dr.md", "# dr\n");
  assert.equal(cli(checkArgs(w, out, C, set)).code, 0);
});

test("changed lists every path changed since a given view, an edit to an already-changed file included", (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  const changed = (since) => cli(["changed", "--worktree", wt, "--base", r.base, "--manifest", copy.manifest, "--expect-set", pin.setId, "--since", since]);
  write(wt, "a.txt", "a2\n");
  const before = changed(r.base);
  assert.equal(before.code, 0, before.stderr);
  assert.deepEqual(before.json.changed, [{ status: "modified", path: "a.txt" }]);
  write(wt, "a.txt", "a3\n");
  write(wt, "c.txt", "c\n");
  rmSync(join(wt, "b.txt"));
  const after = changed(before.json.tree);
  assert.equal(after.code, 0, after.stderr);
  assert.equal(after.json.since, before.json.tree);
  assert.deepEqual(after.json.changed, [{ status: "modified", path: "a.txt" }, { status: "deleted", path: "b.txt" }, { status: "added", path: "c.txt" }]);
  assert.deepEqual(changed(after.json.tree).json.changed, [], "nothing changed since the last view");
  assert.equal(sh(wt, ["diff", "--cached", "--name-only"]), "", "the real index is never touched");
});

test("changed resets approved inputs, and stops on input drift or staging", (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  const args = ["changed", "--worktree", wt, "--base", r.base, "--manifest", copy.manifest, "--expect-set", pin.setId, "--since", r.base];
  write(wt, "docs/dr.md", "# dr, edited by a worker\n");
  const drift = cli(args);
  assert.equal(drift.code, 3);
  assert.deepEqual(drift.json.changed, [], "the input is reset to the base");
  assert.deepEqual(drift.json.excluded, [{ status: "modified", path: "docs/dr.md" }]);
  write(wt, "docs/dr.md", "# dr\n");
  write(wt, "a.txt", "a2\n");
  sh(wt, ["add", "a.txt"]);
  const staged = cli(args);
  assert.equal(staged.code, 3);
  assert.equal(staged.json.indexClean, false);
});

test("changed needs the confirmed input set and a view that resolves to a tree", (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  const base = ["changed", "--worktree", wt, "--base", r.base];
  const set = ["--manifest", copy.manifest, "--expect-set", pin.setId];
  assert.equal(cli([...base, "--since", r.base]).code, 2, "no input set");
  assert.equal(cli([...base, "--manifest", copy.manifest, "--expect-set", "0000000000000000", "--since", r.base]).code, 3, "another input set");
  assert.equal(cli([...base, ...set, "--since", "--all"]).code, 2);
  assert.equal(cli([...base, ...set, "--since", "0".repeat(40)]).code, 2);
});

test("changed names a path with a space or non-ASCII letters exactly", (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  const names = ["dir with space/two words.txt", "ghi chú.txt", "日本.txt"];
  for (const name of names) write(wt, name, "x\n");
  const res = cli(["changed", "--worktree", wt, "--base", r.base, "--manifest", copy.manifest, "--expect-set", pin.setId, "--since", r.base]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.changed, names.map((path) => ({ status: "added", path })));
});

test("changed lists a file whose mode alone changed", { skip: POSIX ? false : "the executable bit is not tracked on Windows" }, (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  chmodSync(join(wt, "a.txt"), 0o755);
  const res = cli(["changed", "--worktree", wt, "--base", r.base, "--manifest", copy.manifest, "--expect-set", pin.setId, "--since", r.base]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.changed, [{ status: "modified", path: "a.txt" }]);
});

test("changed does not list a change in an ignored folder", (t) => {
  const { pin, copy, wt, r } = cookSetup(t);
  write(wt, "out/note.txt", "ignored\n");
  const res = cli(["changed", "--worktree", wt, "--base", r.base, "--manifest", copy.manifest, "--expect-set", pin.setId, "--since", r.base]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.changed, []);
});

test("paths given relative to the caller's directory work as absolute ones do", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C } = build(t, r);
  const out = join(tempDir(t, "portolan-out-"), "c1");
  const res = cli(["build", "--worktree", ".", "--base", r.base, "--out", relative(r.dir, out)], r.dir);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.C, C);
  assert.ok(existsSync(join(out, "candidate.patch")));
});

// Windows looks for a program started by name in the working directory before PATH. The stand-in is a
// copy of this Node named git.exe: it does nothing but append one line to a marker file, through a
// preload script that is silent in every other program. The first start proves the stand-in works;
// without that, an absent marker would prove nothing.
test("a git.exe lying in the target checkout is never run", { skip: POSIX ? "only Windows looks for a program in the working directory" : false }, (t) => {
  const r = repo(t, { ".gitignore": "/git.exe\n" });
  write(r.dir, "a.txt", "a2\n");
  const aside = tempDir(t, "portolan-marker-");
  const marker = join(aside, "ran.txt");
  const preload = join(aside, "mark.cjs");
  writeFileSync(preload, `if (/[\\\\/]git\\.exe$/i.test(process.execPath)) require("node:fs").appendFileSync(${JSON.stringify(marker)}, "ran\\n");\n`);
  copyFileSync(process.execPath, join(r.dir, "git.exe"));
  const env = { ...process.env, NODE_OPTIONS: `--require "${preload.replaceAll("\\", "/")}"` };
  spawnSync("git", ["-e", "0"], { cwd: r.dir, env });
  if (!existsSync(marker)) {
    t.skip("this system does not run a program from the working directory");
    return;
  }
  unlinkSync(marker);
  const out = join(tempDir(t, "portolan-out-"), "c1");
  const res = spawnSync(process.execPath, [helper, "build", "--worktree", r.dir, "--base", r.base, "--out", out], { cwd: r.dir, env, encoding: "utf8" });
  assert.equal(existsSync(marker), false, "the git.exe in the checkout ran");
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(res.stdout).files, 1);
});

test("copy-inputs removes its partial work, read-only copies included, when a copy fails", async (t) => {
  const { copyInputs } = await import(pathToFileURL(helper).href);
  const r = repo(t, { ...IGNORED, "one.md": "# one\n", "two.md": "# two\n" });
  write(r.dir, "one.md", "# one, edited\n");
  write(r.dir, "two.md", "# two, edited\n");
  const rep = reportsFor(r);
  const pin = cli(["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--", "one.md", "two.md"]).json;
  let calls = 0;
  let madeBeforeFailure = [];
  const realCopy = fs.copyFileSync;
  mock.method(fs, "copyFileSync", (src, dest, mode) => {
    if (++calls === 2) {
      madeBeforeFailure = readdirSync(join(rep.run, "inputs"));
      throw Object.assign(new Error("simulated copy failure"), { code: "EIO" });
    }
    return realCopy(src, dest, mode);
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => copyInputs(r.dir, r.base, "portolan/demo", rep.run, pin.setId, ["one.md", "two.md"]), /simulated copy failure/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
  assert.equal(calls, 2);
  assert.equal(madeBeforeFailure.length, 1, "the first copy was made before the failure");
  assert.deepEqual(readdirSync(join(rep.run, "inputs")), []);
});

// Runs a build in this process with renameSync replaced: `fail(n)` is the error code of attempt n,
// or null to let it through. Returns the attempts made, the error if one was thrown, and what is left.
// With `stuck`, removing the partial directory fails as well.
async function buildWithRename(t, fail, stuck = false) {
  const { buildCandidate } = await import(pathToFileURL(helper).href);
  const r = repo(t);
  write(r.dir, "a.txt", "a2\n");
  const outRoot = tempDir(t, "portolan-out-");
  const realRename = fs.renameSync;
  const realRm = fs.rmSync;
  let attempts = 0;
  let error = null;
  mock.method(fs, "renameSync", (from, to) => {
    const code = fail(++attempts);
    if (code) throw Object.assign(new Error("simulated rename failure"), { code });
    return realRename(from, to);
  });
  mock.method(fs, "rmSync", (path, options) => {
    if (stuck && /\.partial-[^\\/]+$/.test(path)) throw Object.assign(new Error("simulated removal failure"), { code: "EBUSY" });
    return realRm(path, options);
  });
  syncBuiltinESMExports();
  try {
    buildCandidate(r.dir, r.base, null, null, join(outRoot, "c1"));
  } catch (e) {
    error = e;
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
  return { attempts, error, left: readdirSync(outRoot) };
}

test("a rename that Windows refuses for a moment is tried again", { skip: POSIX ? "only Windows is tried again" : false }, async (t) => {
  for (const code of ["EPERM", "EBUSY"]) {
    const res = await buildWithRename(t, (n) => (n <= 2 ? code : null));
    assert.equal(res.error, null, code);
    assert.deepEqual([res.attempts, res.left], [3, ["c1"]]);
  }
});

test("a rename that stays refused, or fails for another reason, keeps its error", async (t) => {
  for (const [code, attempts] of [["EPERM", POSIX ? 1 : 6], ["ENOSPC", 1]]) {
    const res = await buildWithRename(t, () => code);
    assert.deepEqual([res.error?.code, res.attempts, res.left], [code, attempts, []]);
  }
});

test("when the partial directory cannot be removed either, the first error says that it may remain", async (t) => {
  const res = await buildWithRename(t, () => "ENOSPC", true);
  assert.deepEqual([res.error?.code, res.left.length], ["ENOSPC", 1]);
  assert.match(res.error.message, /^simulated rename failure; a leftover partial directory may remain$/);
});

test("copy-inputs refuses inputs that changed since confirmation and writes nothing", (t) => {
  const r = repo(t, IGNORED);
  write(r.dir, "plan.md", "# v1\n");
  const rep = reportsFor(r);
  const pin = cli(["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--", "plan.md"]).json;
  write(r.dir, "plan.md", "# v2\n");
  const copy = cli(["copy-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--reports", rep.run, "--expect-set", pin.setId, "--", "plan.md"]);
  assert.equal(copy.code, 3);
  assert.deepEqual(readdirSync(join(rep.run, "inputs")), []);
});

const trip = (r, extra = []) => cli(["tripwire", "--repo", r.dir, "--task", TASK, ...extra]);

test("tripwire catches HEAD, the branch, staging, status and dirty-file edits, and writes nothing", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "dirty\n");
  const before = sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]);
  const { token } = trip(r).json;
  assert.match(token, /^t1(\.[0-9a-z]+){5}$/);
  assert.equal(sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]), before);
  const against = () => trip(r, ["--against", token]);
  assert.equal(against().code, 0, against().stderr);
  write(r.dir, "a.txt", "dirtier\n");
  assert.deepEqual(against().json.changed, ["files"]);
  write(r.dir, "a.txt", "dirty\n");
  write(r.dir, "new.txt", "n\n");
  assert.deepEqual(against().json.changed, ["status", "files"]);
  unlinkSync(join(r.dir, "new.txt"));
  sh(r.dir, ["add", "a.txt"]);
  assert.deepEqual(against().json.changed, ["index", "status", "files"]);
  sh(r.dir, ["reset", "-q"]);
  sh(r.dir, ["branch", "other"]);
  sh(r.dir, ["symbolic-ref", "HEAD", "refs/heads/other"]);
  assert.deepEqual(against().json.changed, ["branch"]);
  assert.equal(trip(r, ["--against", "t1.bad"]).code, 2);
});

test("one tripwire token serves setup and the run: cook's own writes are quiet, other changes stop, and verify-inputs catches a changed tracked plan", (t) => {
  const plan = `.portolan/tasks/${TASK}/plan.md`;
  const r = repo(t, { [plan]: "# plan\n", ".portolan/tasks/other/notes.md": "other\n", "notes.md": "# notes\n" });
  write(r.dir, "notes.md", "# notes, dirty before cook\n");
  const { token } = trip(r).json;
  const changed = () => trip(r, ["--against", token]).json.changed;

  const rep = reportsFor(r);
  const wt = join(r.dir, ".portolan", "worktrees", TASK);
  sh(r.dir, ["worktree", "add", "-q", "-b", "portolan/demo", "--", wt, r.base]);
  t.after(() => spawnSync("git", ["worktree", "remove", "--force", wt], { cwd: r.dir }));
  const args = ["--repo", r.dir, "--base", r.base, "--branch", "portolan/demo"];
  const pin = cli(["pin-inputs", ...args, "--", plan]).json;
  assert.deepEqual(pin.inputs.map((i) => [i.inBase, i.read]), [[true, "worktree"]], "a plan in the base is read in the worktree");
  const copy = cli(["copy-inputs", ...args, "--reports", rep.run, "--expect-set", pin.setId, "--", plan]);
  assert.equal(copy.code, 0, copy.stderr);
  writeFileSync(join(rep.reports, "261221-1431-builder-r0.md"), "a report\n");
  assert.deepEqual(changed(), [], "setup, the run directory and a report are cook's own writes");

  write(r.dir, "notes.md", "# notes, edited by a worker\n");
  assert.deepEqual(changed(), ["files"]);
  write(r.dir, "notes.md", "# notes, dirty before cook\n");
  write(r.dir, ".portolan/tasks/other/notes.md", "edited by a worker\n");
  assert.deepEqual(changed(), ["status", "files"], "another task's folder is not cook's");
  write(r.dir, ".portolan/tasks/other/notes.md", "other\n");
  write(r.dir, ".portolan/feedback.md", "a new note\n");
  assert.deepEqual(changed(), [], "the rest of .portolan/ is left out");
  write(r.dir, ".gitignore", "dist/\n");
  assert.deepEqual(changed(), ["status", "files"], "the project's .gitignore is a file like any other");
  unlinkSync(join(r.dir, ".gitignore"));
  assert.deepEqual(changed(), []);

  const verify = ["verify-inputs", "--manifest", copy.json.manifest, "--expect-set", pin.setId, "--repo", r.dir, "--worktree", wt];
  assert.equal(cli(verify).code, 0);
  write(r.dir, plan, "# plan, edited during the run\n");
  assert.equal(cli(verify).code, 3);
});

test("an approved input whose name looks like a glob is matched literally", (t) => {
  const r = repo(t, { ...IGNORED, "[ab].txt": "input\n" });
  const rep = reportsFor(r);
  const args = ["--repo", r.dir, "--base", r.base, "--branch", "portolan/demo"];
  const pin = cli(["pin-inputs", ...args, "--", "[ab].txt"]).json;
  assert.deepEqual(pin.inputs.map((i) => [i.path, i.inBase]), [["[ab].txt", true]]);
  const copy = cli(["copy-inputs", ...args, "--reports", rep.run, "--expect-set", pin.setId, "--", "[ab].txt"]);
  assert.equal(copy.code, 0, copy.stderr);
  write(r.dir, "[ab].txt", "edited\n");
  write(r.dir, "a.txt", "a2\n");
  const { res, cand } = build(t, r, ["--manifest", copy.json.manifest, "--expect-set", pin.setId]);
  assert.deepEqual(res.json.excluded, [{ status: "modified", path: "[ab].txt" }]);
  assert.deepEqual(paths(cand), ["modified:a.txt"], "only the input itself is reset to the base");
});

test("a review whose evidence lies in the reviewed checkout leaves .portolan/ out; evidence outside it leaves the task folders in", (t) => {
  const other = ".portolan/tasks/261221-1100-other/plan.md";
  const r = repo(t, { [other]: "# plan\n" });
  const old = ".portolan/tasks/261221-1200-old/reports/old.md";
  write(r.dir, "a.txt", "a2\n");
  write(r.dir, other, "# plan, edited\n");
  write(r.dir, old, "an earlier report\n");
  const outside = paths(build(t, r).cand);
  assert.ok(outside.includes(`modified:${other}`) && outside.includes(`added:${old}`), "as in a cook worktree, task folders are folders like any other");
  write(r.dir, "plans/export.js", "export {};\n");
  const wt = join(r.dir, ".portolan", "worktrees", TASK);
  sh(r.dir, ["worktree", "add", "-q", "-b", "portolan/demo", "--", wt, r.base]);
  t.after(() => spawnSync("git", ["worktree", "remove", "--force", wt], { cwd: r.dir }));
  const rep = reportsFor(r);
  const out = join(rep.run, "candidates", "review-1");
  const res = cli(["build", "--worktree", r.dir, "--base", r.base, "--out", out]);
  assert.equal(res.code, 0, res.stderr);
  assert.equal(readFileSync(join(out, "files.txt"), "utf8"), "modified\t100644\ta.txt\nadded\t100644\tplans/export.js\n");
  writeFileSync(join(rep.reports, "261221-1431-code-reviewer-x.md"), "a report\n");
  const check = cli(checkArgs(r, out, res.json.C));
  assert.equal(check.code, 0, check.stderr || JSON.stringify(check.json));
});

// build --secrets stop: a review outside cook. The names come from the same temporary index that the
// candidate is built from, so what git's own commands on the real index hide is seen here too.
function buildNoSecrets(t, r, allow = []) {
  const outRoot = tempDir(t, "portolan-out-");
  const head = sh(r.dir, ["rev-parse", "HEAD"]).trim();
  const res = cli(["build", "--worktree", r.dir, "--base", r.base, "--head", head, "--out", join(outRoot, "c1"), "--secrets", "stop", "--", ...allow]);
  return { ...res, outRoot, files: res.code === 0 ? readFileSync(join(outRoot, "c1", "files.txt"), "utf8") : null };
}

function stopsOn(t, r, names, allow = []) {
  const res = buildNoSecrets(t, r, allow);
  assert.equal(res.code, 3, res.stderr);
  assert.deepEqual(res.json, { ok: false, problems: [`names that look secret: ${names.map((n) => JSON.stringify(n)).join(", ")}`] });
  assert.deepEqual(readdirSync(res.outRoot), [], "nothing is written");
}

test("build --secrets stop: names new files, in a subfolder and in any letter case, and stores nothing", (t) => {
  const r = repo(t);
  write(r.dir, ".env.local", "FAKE=untracked\n");
  write(r.dir, "conf/Prod.PEM", "fake\n");
  write(r.dir, "staged.key", "fake\n");
  sh(r.dir, ["add", "staged.key"]);
  stopsOn(t, r, [".env.local", "conf/Prod.PEM", "staged.key"]);
  const blob = sh(r.dir, ["hash-object", ".env.local"]).trim();
  assert.notEqual(spawnSync("git", ["cat-file", "-e", blob], { cwd: r.dir }).status, 0, "no object holds the content");
});

test("build --secrets stop: names a changed, a deleted and a renamed file, and one committed on the branch", (t) => {
  const r = repo(t, { ".env": "FAKE=1\n", "id_rsa": "fake\n", ".npmrc": "fake\n", "old.key": "same\n" });
  write(r.dir, "new.pem", "fake\n");
  sh(r.dir, ["add", "new.pem"]);
  sh(r.dir, ["commit", "-q", "-m", "on the branch"]);
  write(r.dir, ".env", "FAKE=2\n");
  unlinkSync(join(r.dir, "id_rsa"));
  sh(r.dir, ["mv", ".npmrc", "settings.txt"]);
  stopsOn(t, r, [".env", ".npmrc", "id_rsa", "new.pem"]);
});

test("build --secrets stop: sees a local change that git was told to hide", (t) => {
  for (const flag of ["--skip-worktree", "--assume-unchanged"]) {
    const r = repo(t, { ".env": "FAKE=1\n" });
    sh(r.dir, ["update-index", flag, ".env"]);
    write(r.dir, ".env", "FAKE=2\n");
    assert.equal(sh(r.dir, ["status", "--porcelain"]), "", flag);
    stopsOn(t, r, [".env"]);
  }
});

test("build --secrets stop: templates, unchanged files, ignored files and .portolan/ do not stop it, a project's plans/ does", (t) => {
  const r = repo(t, { ".env": "FAKE=1\n", ".gitignore": "local.key\nstaged.key\n" });
  write(r.dir, ".env.example", "FAKE=\n");
  write(r.dir, "local.key", "fake\n");
  write(r.dir, "staged.key", "fake\n");
  sh(r.dir, ["add", "-f", "staged.key"]);
  assert.equal(buildNoSecrets(t, r).files, "added\t100644\t.env.example\n");
  write(r.dir, ".portolan/tasks/x/.env", "FAKE=1\n");
  const inside = (name) => cli(["build", "--worktree", r.dir, "--base", r.base, "--out", join(r.dir, ".portolan", "tasks", name), "--secrets", "stop"]);
  const res = inside("c1");
  assert.equal(res.code, 0, res.stderr);
  write(r.dir, "plans/.env", "FAKE=1\n");
  const stopped = inside("c2");
  assert.equal(stopped.code, 3, stopped.stderr);
  assert.deepEqual(stopped.json, { ok: false, problems: ['names that look secret: "plans/.env"'] });
});

test("build --secrets stop: takes in only the files that are allowed by their exact path", (t) => {
  const r = repo(t);
  write(r.dir, "a b/.env", "FAKE=1\n");
  write(r.dir, ".env", "FAKE=1\n");
  stopsOn(t, r, ["a b/.env"], [".env"]);
  assert.equal(buildNoSecrets(t, r, [".env", "a b/.env"]).files, "added\t100644\t.env\nadded\t100644\ta b/.env\n");
});

// Committed after the base although git ignores it: `git add -A` over the base alone leaves it out.
function forced(t) {
  const r = repo(t, { ".gitignore": ".env\nbuild/\n" });
  write(r.dir, ".env", "FAKE=1\n");
  write(r.dir, "build/out.js", "one\n");
  sh(r.dir, ["add", "-f", ".env", "build/out.js"]);
  sh(r.dir, ["commit", "-q", "-m", "forced"]);
  return r;
}

test("build: a file committed with force is in the candidate, edited or deleted as it is now", (t) => {
  const r = forced(t);
  const head = sh(r.dir, ["rev-parse", "HEAD"]).trim();
  const run = () => {
    const out = join(tempDir(t, "portolan-out-"), "c1");
    const res = cli(["build", "--worktree", r.dir, "--base", r.base, "--head", head, "--out", out]);
    assert.equal(res.code, 0, res.stderr);
    return { files: readFileSync(join(out, "files.txt"), "utf8"), patch: readFileSync(join(out, "candidate.patch"), "utf8") };
  };
  assert.equal(run().files, "added\t100644\t.env\nadded\t100644\tbuild/out.js\n");
  write(r.dir, "build/out.js", "two\n");
  assert.match(run().patch, /^\+two$/m);
  unlinkSync(join(r.dir, "build", "out.js"));
  assert.equal(run().files, "added\t100644\t.env\n");
});

test("build --secrets stop: stops on a secret committed with force, also when edited, not when deleted again", (t) => {
  const r = forced(t);
  stopsOn(t, r, [".env"]);
  write(r.dir, ".env", "FAKE=edited\n");
  stopsOn(t, r, [".env"]);
  const blob = sh(r.dir, ["hash-object", ".env"]).trim();
  assert.notEqual(spawnSync("git", ["cat-file", "-e", blob], { cwd: r.dir }).status, 0, "no object holds the edit");
  unlinkSync(join(r.dir, ".env"));
  assert.equal(buildNoSecrets(t, r).files, "added\t100644\tbuild/out.js\n");
  sh(r.dir, ["rm", "-q", "--cached", ".env"]);
  sh(r.dir, ["commit", "-q", "-m", "deleted again"]);
  assert.equal(buildNoSecrets(t, r).files, "added\t100644\tbuild/out.js\n");
});

test("build: without --secrets, as in cook, names do not matter; another value is NOT RUN", (t) => {
  const r = repo(t);
  write(r.dir, ".env", "FAKE=1\n");
  assert.deepEqual(paths(build(t, r).cand), ["added:.env"]);
  const res = cli(["build", "--worktree", r.dir, "--base", r.base, "--out", join(tempDir(t, "portolan-out-"), "c1"), "--secrets", "yes"]);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /--secrets takes only "stop"/);
  // A misspelt option must not leave the check out unseen.
  const out = join(tempDir(t, "portolan-out-"), "c1");
  const typo = cli(["build", "--worktree", r.dir, "--base", r.base, "--out", out, "--secret", "stop"]);
  assert.equal(typo.code, 2);
  assert.match(typo.stderr, /unknown option "--secret"/);
  assert.ok(!existsSync(out));
});

test("the helper runs when it is reached through a symlink or a junction", (t) => {
  const r = repo(t);
  const base = tempDir(t, "portolan-link-");
  // The link points at a copy, so nothing can touch the real script through it.
  mkdirSync(join(base, "real"));
  copyFileSync(helper, join(base, "real", "candidate.mjs"));
  const link = join(base, "via");
  try {
    symlinkSync(join(base, "real"), link, POSIX ? "dir" : "junction");
  } catch (err) {
    t.skip(`cannot create a symlink or junction here (${err.code})`);
    return;
  }
  const res = spawnSync(process.execPath, [join(link, "candidate.mjs"), "path-check", "--repo", r.dir, "--", ".portolan/tasks/"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(JSON.parse(res.stdout), { ok: true, paths: [{ path: ".portolan/tasks/", ok: true }] });
});

// staged-check: cook's commit of a candidate. The lead stages C's paths with
// exactly the command skills/cook/references/commit.md gives, from the NUL-separated list staged-check writes.
const stagedArgs = (r, C, expect, extra = []) => ["staged-check", "--worktree", r.dir, "--base", C.base, "--tree", C.tree, "--branch", "main", "--expect", expect, ...extra];
const stageFromList = (r, list) => sh(r.dir, ["--literal-pathspecs", "add", `--pathspec-from-file=${list}`, "--pathspec-file-nul"]);
const nulList = (file) => readFileSync(file).toString("utf8").split("\0").slice(0, -1);

// A repository on branch main with one base commit, ready for staged-check. Returns { dir, base }.
function mainRepo(t, files = {}, config = {}) {
  const r = repo(t, files, config);
  sh(r.dir, ["branch", "-M", "main"]);
  return r;
}

test("staged-check: base, staging from the list, candidate and commit pass for a change with a deletion", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  unlinkSync(join(r.dir, "b.txt"));
  write(r.dir, "new/c.txt", "c\n");
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  const before = cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot]));
  assert.equal(before.code, 0, before.stderr);
  assert.equal(before.json.paths, 3);
  assert.equal(before.json.deletions, 1);
  assert.deepEqual(nulList(list), ["a.txt", "b.txt", "new/c.txt"]);
  assert.equal(before.json.pathsFile.count, 3);
  // The list is read-only: no write bits on POSIX; on Windows Node reports the read-only attribute as a cleared write bit.
  assert.equal(statSync(list).mode & (POSIX ? 0o222 : 0o200), 0);
  stageFromList(r, list);
  const staged = cli(stagedArgs(r, C, "candidate"));
  assert.equal(staged.code, 0, JSON.stringify(staged.json));
  assert.equal(staged.json.indexTree, C.tree);
  sh(r.dir, ["commit", "-q", "-m", "candidate"]);
  const after = cli(stagedArgs(r, C, "commit"));
  assert.equal(after.code, 0, JSON.stringify(after.json));
  assert.deepEqual(after.json.commit.parents, [r.base]);
  assert.equal(after.json.commit.tree, C.tree);
  assert.equal(sh(r.dir, ["ls-tree", "--name-only", "HEAD", "--", "b.txt"]), "");
});

test("staged-check: odd names are listed NUL-separated and staged literally", (t) => {
  const r = mainRepo(t, { "x.txt": "x\n", "gone [1].txt": "g\n" });
  const names = ["a b.txt", "[x].txt", "\u00fc-\u00e9.txt", "-dash.txt", ...(POSIX ? ["tab\there.txt", "new\nline.txt", ":colon.txt", "star*.txt", 'quote".txt'] : [])];
  for (const n of names) write(r.dir, n, `${n}\n`);
  write(r.dir, "x.txt", "x2\n");
  unlinkSync(join(r.dir, "gone [1].txt"));
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  const res = cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot]));
  assert.equal(res.code, 0, res.stderr);
  const expected = [...names, "x.txt", "gone [1].txt"].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  assert.deepEqual(nulList(list), expected);
  stageFromList(r, list);
  const staged = cli(stagedArgs(r, C, "candidate"));
  assert.equal(staged.code, 0, JSON.stringify(staged.json));
});

test("staged-check: core.autocrlf=true, a CRLF worktree stages to the candidate tree", (t) => {
  const r = mainRepo(t, {}, { "core.autocrlf": "true" });
  write(r.dir, "a.txt", "a\r\nmore\r\n");
  write(r.dir, "crlf.txt", "one\r\ntwo\r\n");
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  assert.equal(cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot])).code, 0);
  stageFromList(r, list);
  const staged = cli(stagedArgs(r, C, "candidate"));
  assert.equal(staged.code, 0, JSON.stringify(staged.json));
  assert.equal(sh(r.dir, ["cat-file", "blob", `${C.tree}:crlf.txt`]), "one\ntwo\n");
});

test("staged-check: a staged mismatch stops and names the path", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  assert.equal(cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot])).code, 0);
  stageFromList(r, list);
  write(r.dir, "a.txt", "a3\n");
  sh(r.dir, ["add", "a.txt"]);
  const res = cli(stagedArgs(r, C, "candidate"));
  assert.equal(res.code, 3);
  assert.deepEqual(res.json.mismatched, [{ status: "modified", path: "a.txt" }]);
  assert.deepEqual(res.json.extra, []);
  assert.ok(res.json.problems.includes("the index is not the candidate tree"));
});

test("staged-check: an extra staged path stops, before staging and after it", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C, outRoot } = build(t, r);
  write(r.dir, "extra.txt", "x\n");
  sh(r.dir, ["add", "extra.txt"]);
  const list = join(outRoot, "commit.paths");
  const before = cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot]));
  assert.equal(before.code, 3);
  assert.deepEqual(before.json.staged, [{ status: "added", path: "extra.txt" }]);
  assert.equal(existsSync(list), false, "no path list after a failed check");
  sh(r.dir, ["add", "a.txt"]);
  const after = cli(stagedArgs(r, C, "candidate"));
  assert.equal(after.code, 3);
  assert.deepEqual(after.json.extra, [{ status: "added", path: "extra.txt" }]);
  assert.deepEqual(after.json.mismatched, []);
});

test("staged-check: an empty candidate stops and writes no list", (t) => {
  const r = mainRepo(t);
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  const res = cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot]));
  assert.equal(res.code, 3);
  assert.match(res.stderr, /candidate is empty/);
  assert.equal(existsSync(list), false);
});

test("staged-check: a hook that changes the commit is caught after the commit", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  assert.equal(cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot])).code, 0);
  stageFromList(r, list);
  assert.equal(cli(stagedArgs(r, C, "candidate")).code, 0);
  // A local core.hooksPath, so a global hooks setting cannot replace the fixture's hook.
  const hooks = tempDir(t, "portolan-hooks-");
  writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\necho hook > hook-added.txt\ngit add hook-added.txt\n");
  chmodSync(join(hooks, "pre-commit"), 0o755);
  sh(r.dir, ["config", "core.hooksPath", hooks]);
  sh(r.dir, ["commit", "-q", "-m", "candidate"]);
  const res = cli(stagedArgs(r, C, "commit"));
  assert.equal(res.code, 3);
  assert.ok(res.json.problems.includes("the commit's tree is not the candidate tree"));
  assert.deepEqual(res.json.commit.parents, [r.base]);
  assert.deepEqual(res.json.commit.changed, [{ status: "added", path: "hook-added.txt" }]);
});

test("staged-check: HEAD that moved before or after the commit stops", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  assert.equal(cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot])).code, 0);
  stageFromList(r, list);
  sh(r.dir, ["commit", "-q", "-m", "candidate"]);
  assert.equal(cli(stagedArgs(r, C, "commit")).code, 0);
  const notBase = cli(stagedArgs(r, C, "candidate"));
  assert.equal(notBase.code, 3);
  assert.ok(notBase.json.problems.includes("HEAD is not the base"));
  sh(r.dir, ["commit", "-q", "--allow-empty", "-m", "another"]);
  const twice = cli(stagedArgs(r, C, "commit"));
  assert.equal(twice.code, 3);
  assert.ok(twice.json.problems.some((p) => p.startsWith("the commit's parent is not the base")));
});

test("staged-check: the real index is checked, never an inherited GIT_INDEX_FILE", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C, outRoot } = build(t, r);
  const fake = join(outRoot, "fake-index");
  spawnSync("git", ["read-tree", C.tree], { cwd: r.dir, env: { ...process.env, GIT_INDEX_FILE: fake } });
  assert.ok(existsSync(fake));
  const res = spawnSync(process.execPath, [helper, ...stagedArgs(r, C, "candidate")], { encoding: "utf8", env: { ...process.env, GIT_INDEX_FILE: fake } });
  assert.equal(res.status, 3);
  const json = JSON.parse(res.stdout);
  assert.equal(json.indexTree, json.baseTree);
  assert.deepEqual(json.mismatched, [{ status: "modified", path: "a.txt" }]);
});

test("staged-check: unmerged entries, an operation in progress and another branch stop", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C } = build(t, r);
  const blob = sh(r.dir, ["rev-parse", `${r.base}:a.txt`]).trim();
  writeFileSync(join(r.dir, ".git", "MERGE_HEAD"), `${r.base}\n`);
  sh(r.dir, ["update-index", "--index-info"], `0 ${"0".repeat(40)}\ta.txt\n100644 ${blob} 1\ta.txt\n100644 ${blob} 2\ta.txt\n`);
  const res = cli(stagedArgs(r, C, "base"));
  assert.equal(res.code, 3);
  assert.ok(res.json.problems.includes("the index has unmerged entries"));
  assert.ok(res.json.problems.includes("an operation is in progress (MERGE_HEAD)"));
  assert.equal(res.json.indexTree, null);
  const other = cli([...stagedArgs(r, C, "base").slice(0, 7), "--branch", "feature", "--expect", "base"]);
  assert.equal(other.code, 3);
  assert.ok(other.json.problems.includes("HEAD is not on the branch feature"));
});

test("staged-check: bad arguments are NOT RUN, an existing list is a stop, and a list that cannot be made read-only is removed", async (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C, outRoot } = build(t, r);
  const list = join(outRoot, "commit.paths");
  const notRun = [
    [["--expect", "staged"], /--expect is base, candidate or commit/],
    [["--tree", "HEAD"], /--tree needs a full tree id/],
    [["--tree", "0".repeat(40)], /not a tree object/],
    [["--base", "-x"], /--base needs a full commit id/],
    [["--branch", "-main"], /branch name is not valid/],
    [["--paths-out", "relative.paths", "--reports", outRoot], /needs an absolute path/],
    [["--paths-out", list], /needs --reports/],
    [["--paths-out", join(outRoot, "sub", "commit.paths"), "--reports", outRoot], /directly in --reports/],
    [["--paths-out", join(r.dir, "inside.paths"), "--reports", r.dir], /must be outside the worktree/],
    [["--paths-out", join(outRoot, "missing", "commit.paths"), "--reports", join(outRoot, "missing")], /existing real directory/],
  ];
  for (const [pairs, reason] of notRun) {
    const args = stagedArgs(r, C, "base");
    for (let i = 0; i < pairs.length; i += 2) {
      if (args.includes(pairs[i])) args[args.indexOf(pairs[i]) + 1] = pairs[i + 1];
      else args.push(pairs[i], pairs[i + 1]);
    }
    const res = cli(args);
    assert.equal(res.code, 2, `${pairs.join(" ")}: ${res.stderr}`);
    assert.match(res.stderr, reason);
  }
  assert.equal(existsSync(join(r.dir, "inside.paths")), false);
  assert.equal(existsSync(list), false);
  writeFileSync(list, "old");
  const exists = cli(stagedArgs(r, C, "base", ["--paths-out", list, "--reports", outRoot]));
  assert.equal(exists.code, 3);
  assert.equal(readFileSync(list, "utf8"), "old");
  const { stagedCheck } = await import(pathToFileURL(helper).href);
  const unprotected = join(outRoot, "chmod-fails.paths");
  mock.method(fs, "chmodSync", () => {
    throw Object.assign(new Error("simulated chmod failure"), { code: "EPERM" });
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => stagedCheck(r.dir, C.base, C.tree, "main", "base", unprotected, outRoot), /cannot make the path list read-only \(EPERM\); the list was removed/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
  assert.equal(existsSync(unprotected), false);
});

test("staged-check: a reports directory that is a symlink or junction, or that reaches into the worktree through one, is NOT RUN", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  const { C, outRoot } = build(t, r);
  const real = join(outRoot, "real");
  mkdirSync(real);
  const link = join(outRoot, "link");
  try {
    symlinkSync(real, link, POSIX ? "dir" : "junction");
  } catch (err) {
    t.skip(`cannot create a symlink or junction here (${err.code})`);
    return;
  }
  const res = cli(stagedArgs(r, C, "base", ["--paths-out", join(link, "commit.paths"), "--reports", link]));
  assert.equal(res.code, 2);
  assert.match(res.stderr, /existing real directory, not a symlink/);
  assert.deepEqual(readdirSync(real), []);
  // A real directory whose ancestor is a link into the worktree is inside the worktree.
  mkdirSync(join(r.dir, "rd"));
  const intoW = join(outRoot, "intoW");
  symlinkSync(r.dir, intoW, POSIX ? "dir" : "junction");
  const viaLink = join(intoW, "rd");
  const inside = cli(stagedArgs(r, C, "base", ["--paths-out", join(viaLink, "commit.paths"), "--reports", viaLink]));
  assert.equal(inside.code, 2);
  assert.match(inside.stderr, /must be outside the worktree/);
  assert.deepEqual(readdirSync(join(r.dir, "rd")), []);
});

test("staged-check: drift between the owner's approval and staging is caught by the fresh list check", (t) => {
  const r = mainRepo(t);
  write(r.dir, "a.txt", "a2\n");
  unlinkSync(join(r.dir, "b.txt"));
  const { C, outRoot } = build(t, r);
  // At approval: no file is written; the lead shows pathsSha256 and the changes.
  const approved = cli(stagedArgs(r, C, "base"));
  assert.equal(approved.code, 0, approved.stderr);
  assert.deepEqual(approved.json.changes, [{ status: "modified", mode: "100644", path: "a.txt" }, { status: "deleted", mode: "100644", path: "b.txt" }]);
  // After the yes, with no drift: the fresh list has the approved sha256.
  const fresh = cli(stagedArgs(r, C, "base", ["--paths-out", join(outRoot, "commit-1.paths"), "--reports", outRoot]));
  assert.equal(fresh.code, 0, fresh.stderr);
  assert.equal(fresh.json.pathsFile.sha256, approved.json.pathsSha256);
  assert.equal(fresh.json.pathsFile.sha256, createHash("sha256").update(readFileSync(join(outRoot, "commit-1.paths"))).digest("hex"));
  // Index drift: something staged meanwhile.
  write(r.dir, "late.txt", "x\n");
  sh(r.dir, ["add", "late.txt"]);
  const staged = cli(stagedArgs(r, C, "base", ["--paths-out", join(outRoot, "commit-2.paths"), "--reports", outRoot]));
  assert.equal(staged.code, 3);
  assert.equal(existsSync(join(outRoot, "commit-2.paths")), false);
  sh(r.dir, ["rm", "-q", "--cached", "late.txt"]);
  // HEAD drift: a commit made meanwhile on the branch.
  sh(r.dir, ["commit", "-q", "--allow-empty", "-m", "meanwhile"]);
  const moved = cli(stagedArgs(r, C, "base", ["--paths-out", join(outRoot, "commit-3.paths"), "--reports", outRoot]));
  assert.equal(moved.code, 3);
  assert.ok(moved.json.problems.includes("HEAD is not the base"));
  assert.equal(existsSync(join(outRoot, "commit-3.paths")), false);
});

test("staged-check: the full flow works in a real linked worktree on its own branch", (t) => {
  const r = mainRepo(t);
  const wtRoot = tempDir(t, "portolan-wt-");
  const W = join(wtRoot, "w");
  sh(r.dir, ["worktree", "add", "-q", "-b", "portolan/demo", "--", W, r.base]);
  const w = { dir: W, base: r.base };
  write(W, "a.txt", "a2\n");
  unlinkSync(join(W, "b.txt"));
  const { C, outRoot } = build(t, w);
  const args = (expect, extra = []) => ["staged-check", "--worktree", W, "--base", C.base, "--tree", C.tree, "--branch", "portolan/demo", "--expect", expect, ...extra];
  const list = join(outRoot, "commit.paths");
  const before = cli(args("base", ["--paths-out", list, "--reports", outRoot]));
  assert.equal(before.code, 0, before.stderr);
  stageFromList(w, list);
  assert.equal(cli(args("candidate")).code, 0);
  writeFileSync(join(sh(W, ["rev-parse", "--path-format=absolute", "--git-dir"]).trim(), "MERGE_HEAD"), `${r.base}\n`);
  const merging = cli(args("candidate"));
  assert.equal(merging.code, 3);
  assert.ok(merging.json.problems.includes("an operation is in progress (MERGE_HEAD)"));
  unlinkSync(join(sh(W, ["rev-parse", "--path-format=absolute", "--git-dir"]).trim(), "MERGE_HEAD"));
  sh(W, ["commit", "-q", "-m", "candidate"]);
  const after = cli(args("commit"));
  assert.equal(after.code, 0, JSON.stringify(after.json));
  assert.equal(sh(r.dir, ["rev-parse", "main"]).trim(), r.base, "the main checkout's branch did not move");
});

test("staged-check: other work needs a clean index, then is pinned by its HEAD and index tree", (t) => {
  const r = mainRepo(t);
  const cleanIndex = () => spawnSync("git", ["diff", "--cached", "--quiet"], { cwd: r.dir }).status;
  // Something already staged: the git skill's clean-index check exits 1, so the flow stops there.
  write(r.dir, "b.txt", "staged earlier\n");
  sh(r.dir, ["add", "b.txt"]);
  assert.equal(cleanIndex(), 1);
  // The owner unstages it; only then does the flow stage the named paths, literally.
  sh(r.dir, ["reset", "-q", "--", "b.txt"]);
  assert.equal(cleanIndex(), 0);
  write(r.dir, "a.txt", "a2\n");
  write(r.dir, "new.txt", "n\n");
  const named = ["a.txt", "new.txt"];
  sh(r.dir, ["--literal-pathspecs", "add", "--", ...named]);
  const head = sh(r.dir, ["rev-parse", "HEAD"]).trim();
  const tree = sh(r.dir, ["write-tree"]).trim();
  const pin = { base: head, tree };
  const shown = cli(stagedArgs(r, pin, "candidate"));
  assert.equal(shown.code, 0, JSON.stringify(shown.json));
  assert.deepEqual(shown.json.changes.map((c) => c.path), named);
  // Drift before the commit: a path staged meanwhile is named under extra.
  sh(r.dir, ["add", "b.txt"]);
  const drift = cli(stagedArgs(r, pin, "candidate"));
  assert.equal(drift.code, 3);
  assert.deepEqual(drift.json.extra, [{ status: "modified", path: "b.txt" }]);
  sh(r.dir, ["reset", "-q", "--", "b.txt"]);
  sh(r.dir, ["commit", "-q", "-m", "other work"]);
  assert.equal(cli(stagedArgs(r, pin, "commit")).code, 0);
});

const cookTree = (r, name) => join(r.dir, ".portolan", "worktrees", name);
const removeTree = (r, name, extra = []) => cli(["worktree-remove", "--repo", r.dir, "--name", name, ...extra]);
const linkDir = (target, path) => symlinkSync(target, path, POSIX ? "dir" : "junction");
const listed = (r) => sh(r.dir, ["worktree", "list", "--porcelain"]);

// A repository with cook's worktree for TASK on its own branch, and a folder outside it that holds a
// marker file. Returns { r, W, marker, outside }.
function treeRepo(t) {
  const r = mainRepo(t, { ".gitignore": "/.portolan/\nnode_modules\n" });
  const W = cookTree(r, TASK);
  sh(r.dir, ["worktree", "add", "-q", "-b", `portolan/${TASK}`, "--", W, r.base]);
  const outside = tempDir(t, "portolan-outside-");
  const marker = join(outside, "marker.txt");
  writeFileSync(marker, "keep\n");
  return { r, W, marker, outside };
}

test("worktree-remove deletes ignored links, not what they point to, and drops only its own entry", (t) => {
  const { r, W, marker, outside } = treeRepo(t);
  linkDir(outside, join(W, "node_modules"));
  write(W, "sub/node_modules/read-only.txt", "x\n");
  chmodSync(join(W, "sub", "node_modules", "read-only.txt"), 0o444);
  linkDir(outside, join(W, "sub", "node_modules", "linked"));
  // An entry whose folder is missing, which `git worktree prune` would drop.
  const other = join(tempDir(t, "portolan-other-"), "w");
  sh(r.dir, ["worktree", "add", "-q", "-b", "other", "--", other, r.base]);
  rmSync(other, { recursive: true });
  const res = removeTree(r, TASK);
  assert.equal(res.code, 0, res.stderr);
  assert.equal(existsSync(W), false);
  assert.equal(readFileSync(marker, "utf8"), "keep\n", "the folder behind the links is untouched");
  assert.ok(!listed(r).includes(`branch refs/heads/portolan/${TASK}`));
  assert.ok(listed(r).includes("branch refs/heads/other"));
  assert.equal(sh(r.dir, ["rev-parse", `portolan/${TASK}`]).trim(), r.base, "the branch stays");
});

test("worktree-remove stops on uncommitted work unless told to discard it", (t) => {
  const { r, W, marker, outside } = treeRepo(t);
  write(W, "new.txt", "work\n");
  linkDir(outside, join(W, "linked"));
  const res = removeTree(r, TASK);
  assert.equal(res.code, 3);
  assert.match(res.json.problems[0], /uncommitted/);
  assert.ok(existsSync(join(W, "new.txt")));
  assert.equal(removeTree(r, TASK, ["--discard", "no"]).code, 3);
  assert.equal(removeTree(r, TASK, ["--discard", "yes"]).code, 0);
  assert.equal(existsSync(W), false);
  assert.ok(existsSync(marker));
});

test("worktree-remove takes a base copy as it is, but only with a detached HEAD, and the tripwire stays quiet", (t) => {
  const { r, W } = treeRepo(t);
  const name = `${TASK}.base`;
  const token = trip(r).json.token;
  sh(r.dir, ["worktree", "add", "-q", "--detach", "--", cookTree(r, name), r.base]);
  write(cookTree(r, name), "a.txt", "changed by a check\n");
  assert.equal(trip(r, ["--against", token]).code, 0);
  assert.equal(removeTree(r, name).code, 0);
  assert.equal(existsSync(cookTree(r, name)), false);
  assert.ok(existsSync(W), "the task's own worktree stays");
  assert.equal(trip(r, ["--against", token]).code, 0);
  sh(r.dir, ["worktree", "add", "-q", "-b", "work", "--", cookTree(r, name), r.base]);
  const onBranch = removeTree(r, name);
  assert.equal(onBranch.code, 3);
  assert.match(onBranch.json.problems[0], /detached/);
  assert.ok(existsSync(cookTree(r, name)));
});

test("worktree-remove refuses other names, unregistered folders, links and locked worktrees", (t) => {
  const { r, W, marker, outside } = treeRepo(t);
  for (const name of ["..", ".base", "demo", `../${TASK}`, `${TASK}/..`, W, r.dir]) assert.equal(removeTree(r, name).code, 2, name);
  const plain = "261221-1431-plain";
  write(cookTree(r, plain), "file.txt", "x\n");
  const notRegistered = removeTree(r, plain, ["--discard", "yes"]);
  assert.equal(notRegistered.code, 3);
  assert.match(notRegistered.json.problems[0], /registered/);
  assert.ok(existsSync(join(cookTree(r, plain), "file.txt")));
  const link = "261221-1432-link";
  linkDir(outside, cookTree(r, link));
  const linked = removeTree(r, link, ["--discard", "yes"]);
  assert.equal(linked.code, 3);
  assert.match(linked.json.problems[0], /symlink/);
  assert.ok(existsSync(marker));
  sh(r.dir, ["worktree", "lock", W]);
  const locked = removeTree(r, TASK, ["--discard", "yes"]);
  assert.equal(locked.code, 3);
  assert.match(locked.json.problems[0], /locked/);
  assert.ok(existsSync(join(W, "a.txt")));
  sh(r.dir, ["worktree", "unlock", W]);
  const moved = join(outside, "worktrees");
  fs.renameSync(dirname(W), moved);
  linkDir(moved, dirname(W));
  const linkedParent = removeTree(r, TASK, ["--discard", "yes"]);
  assert.equal(linkedParent.code, 3);
  assert.match(linkedParent.json.problems[0], /symlink/);
  assert.ok(existsSync(join(moved, TASK, "a.txt")));
});

test("worktree-remove never deletes another repository that now lies in the folder", (t) => {
  const { r } = treeRepo(t);
  const copy = `${TASK}.base`;
  sh(r.dir, ["worktree", "add", "-q", "--detach", "--", cookTree(r, copy), r.base]);
  for (const name of [TASK, copy]) {
    const dir = cookTree(r, name);
    rmSync(dir, { recursive: true });
    write(dir, "other.txt", "x\n");
    init(dir);
    sh(dir, ["add", "-A"]);
    sh(dir, ["commit", "-q", "-m", "other"]);
    const res = removeTree(r, name, ["--discard", "yes"]);
    assert.equal(res.code, 3);
    assert.match(res.json.problems[0], /another repository/);
    assert.ok(existsSync(join(dir, "other.txt")));
  }
});

test("worktree-remove stops on submodules unless told to discard them", (t) => {
  const { r, W } = treeRepo(t);
  // Where git keeps the repositories of the submodules checked out in W.
  mkdirSync(join(sh(W, ["rev-parse", "--path-format=absolute", "--git-dir"]).trim(), "modules"));
  const res = removeTree(r, TASK);
  assert.equal(res.code, 3);
  assert.match(res.json.problems[0], /submodules/);
  assert.equal(removeTree(r, TASK, ["--discard", "yes"]).code, 0);
});

test("worktree-remove says when a removal was cut short, and can then be run again", { skip: POSIX ? "only Windows refuses to delete a folder in use" : false }, (t) => {
  const { r, W } = treeRepo(t);
  mkdirSync(join(W, "in-use"));
  const cut = cli(["worktree-remove", "--repo", r.dir, "--name", TASK], join(W, "in-use"));
  assert.equal(cut.code, 2);
  assert.match(cut.stderr, /not completely deleted/);
  assert.ok(existsSync(join(W, ".git")), ".git stays while files are left");
  assert.equal(removeTree(r, TASK).code, 3);
  assert.equal(removeTree(r, TASK, ["--discard", "yes"]).code, 0);
  assert.equal(existsSync(W), false);
});

test("worktree-remove can be run again without a flag when only the empty folder was held", { skip: POSIX ? "only Windows refuses to delete a folder in use" : false }, (t) => {
  const { r, W } = treeRepo(t);
  // The helper's own working directory is W, so Windows keeps W itself.
  const held = cli(["worktree-remove", "--repo", r.dir, "--name", TASK], W);
  assert.equal(held.code, 2);
  assert.match(held.stderr, /not completely deleted/);
  assert.deepEqual(readdirSync(W), [], "only the empty folder is left");
  assert.equal(removeTree(r, TASK).code, 0);
  assert.equal(existsSync(W), false);
  assert.ok(!listed(r).includes(`branch refs/heads/portolan/${TASK}`));
});

test("worktree-remove finishes with an empty or missing folder, and never deletes files of a folder that lost its .git", (t) => {
  const { r, W } = treeRepo(t);
  unlinkSync(join(W, ".git"));
  const lost = removeTree(r, TASK, ["--discard", "yes"]);
  assert.equal(lost.code, 2);
  assert.ok(existsSync(join(W, "a.txt")));
  for (const name of readdirSync(W)) rmSync(join(W, name), { recursive: true });
  assert.equal(removeTree(r, TASK).code, 0);
  sh(r.dir, ["worktree", "add", "-q", "--", W, `portolan/${TASK}`]);
  rmSync(W, { recursive: true });
  assert.equal(removeTree(r, TASK).code, 0);
  assert.equal(existsSync(W), false);
  assert.ok(!listed(r).includes(`branch refs/heads/portolan/${TASK}`));
});

const COOK_BRANCH = `portolan/${TASK}`;
const branchState = (dir, branch = COOK_BRANCH) => cli(["branch-state", "--repo", dir, "--branch", branch]);
const setupLine = (r, branch = COOK_BRANCH) => `setup: base ${r.base}, branch ${branch}, worktree ${cookTree(r, TASK)}, input set 0123456789abcdef, run 20261221-143000-ab12`;
const stepLog = (r, lines, task = TASK, eol = "\n") => write(r.dir, `.portolan/tasks/${task}/reports/step-log.md`, lines.map((l) => l + eol).join(""));

// Commits one new file in a checkout and returns the commit.
function commitFile(dir, name) {
  write(dir, name, `${name}\n`);
  sh(dir, ["add", "--", name]);
  sh(dir, ["commit", "-q", "-m", `add ${name}`]);
  return sh(dir, ["rev-parse", "HEAD"]).trim();
}

function expectState(res, state, fields = {}) {
  assert.equal(res.code, state === "finished" || state === "other" ? 0 : 3, res.stderr);
  assert.equal(res.json.ok, res.code === 0);
  assert.equal(res.json.state, state);
  for (const [k, v] of Object.entries(fields)) assert.deepEqual(res.json[k], v, k);
}

test("branch-state: working until the run has finished, then an ordinary branch whose later commits are counted", (t) => {
  const { r, W } = treeRepo(t);
  stepLog(r, [setupLine(r)]);
  expectState(branchState(r.dir), "working", { task: TASK, tip: r.base });
  const done = commitFile(W, "one.txt");
  stepLog(r, [setupLine(r), `phase 01 committed: ${done}`]);
  expectState(branchState(r.dir), "working");
  const result = "PARTIAL: only problems already on the base remain (T0-1 npm test: legacy fails)";
  stepLog(r, [setupLine(r), `phase 01 committed: ${done}`, `run finished: ${done}, ${result}`]);
  const seen = () => sh(r.dir, ["for-each-ref"]) + sh(r.dir, ["count-objects", "-v"]);
  const before = seen();
  expectState(branchState(r.dir), "finished", { task: TASK, commit: done, tip: done, after: 0, result, note: null });
  assert.equal(seen(), before, "nothing was written");
  const later = commitFile(W, "two.txt");
  // A copy of the log that a worktree holds does not count: the main checkout's log does.
  write(W, `.portolan/tasks/${TASK}/reports/step-log.md`, `${setupLine(r)}\n`);
  const own = branchState(W);
  expectState(own, "finished", { commit: done, tip: later, after: 1 });
  assert.equal(fs.realpathSync.native(own.json.checkout), fs.realpathSync.native(W));
});

test("branch-state: a date, a time or a list mark before cook's lines, and CRLF line endings, are fine", (t) => {
  const { r } = treeRepo(t);
  for (const prefix of ["- ", "2026-12-26 ", "08:29 ", "2026-12-26 08:30:19 ", "- 2026-12-26T15:54:26Z ", "2026-12-26T15:54:26.123+07:00 "]) {
    stepLog(r, [`${prefix}${setupLine(r)}`, `${prefix}run finished: ${r.base}, PASS`], TASK, "\r\n");
    expectState(branchState(r.dir), "finished", { commit: r.base, after: 0, result: "PASS" });
  }
  stepLog(r, [setupLine(r), `the owner asked what "run finished: ${r.base}, PASS" means`]);
  expectState(branchState(r.dir), "working");
});

test("branch-state: any prefix without a letter is fine before cook's lines", (t) => {
  const { r } = treeRepo(t);
  for (const prefix of ["10:00 \u2014 ", "10:00 \u2013 ", "10:00\t", "2026-12-26\t08:29\t"]) {
    stepLog(r, [`${prefix}${setupLine(r)}`, `${prefix}run finished: ${r.base}, PASS`]);
    expectState(branchState(r.dir), "finished", { commit: r.base, result: "PASS" });
  }
  // A letter outside ASCII is a letter too: a sentence that only quotes the line does not finish a run.
  stepLog(r, [setupLine(r), `\u0111\u00e3: run finished: ${r.base}, PASS`]);
  expectState(branchState(r.dir), "working");
});

test("branch-state: a line added in another encoding still counts, and a byte order mark does no harm", (t) => {
  const { r } = treeRepo(t);
  const finished = [setupLine(r), `run finished: ${r.base}, PASS`];
  stepLog(r, [`\uFEFF${finished[0]}`, finished[1]]);
  expectState(branchState(r.dir), "finished", { commit: r.base, result: "PASS" });
  const log = join(r.dir, ".portolan", "tasks", TASK, "reports", "step-log.md");
  const utf8 = readFileSync(log);
  for (const bom of ["", "\uFEFF"]) {
    writeFileSync(log, Buffer.concat([utf8, Buffer.from(`${bom}${setupLine(r)}\r\n`, "utf16le")]));
    expectState(branchState(r.dir), "working");
  }
});

test("branch-state: only the last run that names the branch counts", (t) => {
  const { r } = treeRepo(t);
  const finished = [setupLine(r), `run finished: ${r.base}, PASS`];
  stepLog(r, [...finished, setupLine(r)]);
  expectState(branchState(r.dir), "working");
  stepLog(r, [...finished, setupLine(r, "another-name")]);
  expectState(branchState(r.dir), "finished");
  stepLog(r, [setupLine(r), setupLine(r, "another-name"), `run finished: ${r.base}, PASS`]);
  expectState(branchState(r.dir), "working");
});

test("branch-state: whatever looks like a setup or a phase after the finish takes it away", (t) => {
  const { r } = treeRepo(t);
  const finished = [setupLine(r), `phase 01 committed: ${r.base}`, `run finished: ${r.base}, PASS`];
  const again = (line, state) => {
    stepLog(r, [...finished, line]);
    assert.equal(branchState(r.dir).json.state, state, line);
  };
  const line = setupLine(r);
  for (const same of [line.replace(COOK_BRANCH, `\`${COOK_BRANCH}\``), line.replace(r.base, `\`${r.base}\``), line.replace("setup:", "Setup:"), line.replace("setup:", "**setup:**"), `[2026-12-27 10:00] ${line}`]) again(same, "working");
  for (const odd of [line.replace("setup: base", "setup - base"), line.replace(", worktree", "; worktree"), `new ${line}`, "setup: base $B, branch $BR"]) again(odd, "unclear");
  for (const work of [`phase 03 committed: ${r.base}`, "- **Phase 02** reopened", "phases 01 and 02 dropped", "10:00 `phase-02`: builder dispatched", "setup again after a changed plan"]) again(work, "working");
  again("the owner asked how to push", "finished");
  stepLog(r, [...finished, "phase 01 dropped: kept in a branch", `phase 01 committed: ${r.base}`, `**Run finished:** \`${r.base}\`, PASS`]);
  expectState(branchState(r.dir), "finished", { commit: r.base, result: "PASS" });
});

test("branch-state: when cook's last commit is gone without a logged drop, the branch is the owner's, with a note", (t) => {
  const { r, W } = treeRepo(t);
  const done = commitFile(W, "one.txt");
  const finished = [setupLine(r), `phase 01 committed: ${done}`, `run finished: ${done}, PASS`];
  stepLog(r, finished);
  sh(W, ["commit", "-q", "--amend", "-m", "amended"]);
  const res = branchState(r.dir);
  expectState(res, "other", { task: TASK });
  assert.match(res.json.note, /not in the branch any more/);
  stepLog(r, [...finished, "phase 01 dropped: kept in a branch"]);
  expectState(branchState(r.dir), "working");
  stepLog(r, [setupLine(r), `run finished: ${"1".repeat(40)}, PASS`]);
  expectState(branchState(r.dir), "other", { task: TASK });
});

test("branch-state: the worktree may be gone, and a branch name chosen at setup is found", (t) => {
  const { r } = treeRepo(t);
  stepLog(r, [setupLine(r), `run finished: ${r.base}, PASS`]);
  assert.equal(removeTree(r, TASK).code, 0);
  expectState(branchState(r.dir), "finished", { checkout: null });
  sh(r.dir, ["branch", "feature/export", r.base]);
  stepLog(r, [setupLine(r, "feature/export")]);
  expectState(branchState(r.dir, "feature/export"), "working", { checkout: null });
  // Git on Windows finds a branch under another letter case; that must not be a way around the answer.
  if (!POSIX) expectState(branchState(r.dir, "Feature/Export"), "working");
});

test("branch-state: without a log line for the branch, only a cook worktree makes it unclear", (t) => {
  const { r, W } = treeRepo(t);
  expectState(branchState(r.dir, "main"), "other", { note: null });
  expectState(branchState(r.dir), "unclear");
  stepLog(r, ["12:00 plan approved by the owner"]);
  expectState(branchState(r.dir), "unclear");
  sh(W, ["switch", "-q", "-c", "follow-up"]);
  stepLog(r, [setupLine(r)]);
  expectState(branchState(r.dir, "follow-up"), "unclear");
  stepLog(r, [setupLine(r), `run finished: ${r.base}, PASS`]);
  expectState(branchState(r.dir, "follow-up"), "other", { note: null });
  rmSync(join(r.dir, ".portolan", "tasks"), { recursive: true });
  const named = branchState(r.dir);
  expectState(named, "other", { checkout: null });
  assert.match(named.json.note, /unknown/);
});

test("branch-state: two tasks, a garbled setup line, an unreadable log and a missing branch never pass", (t) => {
  const { r } = treeRepo(t);
  const finished = [setupLine(r), `run finished: ${r.base}, PASS`];
  stepLog(r, finished);
  stepLog(r, finished, "261222-0900-other");
  const two = branchState(r.dir);
  expectState(two, "unclear");
  assert.match(two.json.note, /261222-0900-other/);
  rmSync(join(r.dir, ".portolan", "tasks", "261222-0900-other"), { recursive: true });
  // A log left without a final line break: the next setup lands on the line that says finished.
  stepLog(r, [finished[0], finished[1] + setupLine(r)]);
  expectState(branchState(r.dir), "unclear");
  stepLog(r, [`setup: base ${r.base} (HEAD of main) on branch ${COOK_BRANCH}`]);
  expectState(branchState(r.dir), "unclear");
  // Also with no worktree left, where only the name in the line ties it to the branch.
  assert.equal(removeTree(r, TASK).code, 0);
  expectState(branchState(r.dir), "unclear", { checkout: null });
  for (const name of ["main", "portolan/261221"]) {
    if (name !== "main") sh(r.dir, ["branch", name, r.base]);
    expectState(branchState(r.dir, name), "other", { note: null });
  }
  assert.equal(branchState(r.dir, "no-such-branch").code, 2);
  const log = join(r.dir, ".portolan", "tasks", TASK, "reports", "step-log.md");
  unlinkSync(log);
  mkdirSync(log);
  const unread = branchState(r.dir);
  assert.equal(unread.code, 2);
  assert.ok(unread.stderr.includes(TASK));
});

test("branch-state: an odd setup line names a branch with regex characters as it stands", (t) => {
  const { r } = treeRepo(t);
  const name = "a.b+c(d)";
  sh(r.dir, ["branch", name, r.base]);
  stepLog(r, [`setup: base ${r.base} (HEAD of main) on branch ${name}`]);
  expectState(branchState(r.dir, name), "unclear", { task: TASK });
});

test("branch-state: a finish after an odd setup line does not clear a new branch in that worktree", (t) => {
  const { r, W } = treeRepo(t);
  sh(W, ["switch", "-q", "-c", "follow-up"]);
  stepLog(r, [setupLine(r), `setup: base ${r.base} (HEAD of main) on branch ${COOK_BRANCH}`, `run finished: ${r.base}, PASS`]);
  expectState(branchState(r.dir, "follow-up"), "unclear");
});

test("branch-state: worktrees of a bare repository, where cook does not run, have ordinary branches", (t) => {
  const r = mainRepo(t);
  const dir = tempDir(t, "portolan-bare-");
  const bare = join(dir, "bare.git");
  sh(dir, ["clone", "-q", "--bare", r.dir, bare]);
  sh(bare, ["worktree", "add", "-q", "-b", "feature", join(dir, "feature")]);
  expectState(branchState(join(dir, "feature"), "feature"), "other", { note: null });
});

// Files that a merge, a rebase or a reset would overwrite without a word (`files-in-way`).
const filesInWay = (dir, from, to) => cli(["files-in-way", "--repo", dir, "--from", from, "--to", to]);
const headOf = (dir) => sh(dir, ["rev-parse", "HEAD"]).trim();
const textOf = (dir, rel) => readFileSync(join(dir, rel), "utf8").trim();
function inWay(dir, from, to, expected) {
  const res = filesInWay(dir, from, to);
  assert.equal(res.code, expected.length === 0 ? 0 : 3, res.stderr + JSON.stringify(res.json));
  assert.deepEqual(res.json, { ok: expected.length === 0, from, to, count: expected.length, paths: expected });
}
// Commits exactly `files` on the branch that is checked out, ignored ones too; null deletes a file.
function commitFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) unlinkSync(join(dir, rel));
    else write(dir, rel, content);
  }
  sh(dir, ["add", "-f", "--", ...Object.keys(files)]);
  sh(dir, ["commit", "-q", "-m", "files"]);
  return headOf(dir);
}
// On top of a base with `files`, `main` commits `theirs`, and the branch `feature`, which is checked
// out, has one commit of its own.
function movedMain(t, theirs, ignore, files = {}) {
  const r = repo(t, { ".gitignore": `${ignore.join("\n")}\n` });
  sh(r.dir, ["branch", "-M", "main"]);
  const base = Object.keys(files).length > 0 ? commitFiles(r.dir, files) : r.base;
  const to = commitFiles(r.dir, theirs);
  sh(r.dir, ["switch", "-q", "-c", "feature", base]);
  return { dir: r.dir, to, from: commitFiles(r.dir, { "own.txt": "own\n" }) };
}

test("files-in-way: names each ignored file that a merge or a rebase would overwrite", (t) => {
  const odd = POSIX ? 'odd "é"\n name.txt' : "odd é name.txt";
  const m = movedMain(t, { "local.cfg": "theirs\n", data: "theirs\n", "conf/x.txt": "theirs\n", "free.txt": "theirs\n", [odd]: "theirs\n" }, ["local.cfg", "data", "conf", "odd*", "*.log"]);
  const mine = { "local.cfg": "mine\n", "data/keep.txt": "mine\n", conf: "mine\n", [odd]: "mine\n", "other.log": "mine\n" };
  const lay = () => {
    sh(m.dir, ["reset", "-q", "--hard", m.from]);
    for (const p of ["local.cfg", "data", "conf", odd]) rmSync(join(m.dir, p), { recursive: true, force: true });
    for (const [rel, content] of Object.entries(mine)) write(m.dir, rel, content);
  };
  lay();
  const before = sh(m.dir, ["status", "--porcelain", "--ignored"]);
  inWay(m.dir, m.from, m.to, ["conf", "data/", "local.cfg", odd]);
  assert.equal(sh(m.dir, ["status", "--porcelain", "--ignored"]), before, "nothing was changed");
  // What git does with them: no error, and the files are gone.
  for (const move of [["merge", "-q", "--no-ff", "-m", "m", m.to], ["rebase", "-q", "--merge", m.to]]) {
    lay();
    sh(m.dir, move);
    for (const p of ["local.cfg", "data", "conf/x.txt", odd]) assert.equal(textOf(m.dir, p), "theirs", `${move[0]}: ${p}`);
  }
});

test("files-in-way: names a file that one replayed commit adds and a later one deletes", (t) => {
  const m = movedMain(t, { "new.txt": "theirs\n" }, ["tmp.txt"]);
  commitFiles(m.dir, { "tmp.txt": "from a commit\n" });
  const from = commitFiles(m.dir, { "tmp.txt": null });
  write(m.dir, "tmp.txt", "mine\n");
  inWay(m.dir, from, m.to, ["tmp.txt"]);
  sh(m.dir, ["rebase", "-q", "--merge", m.to]);
  assert.equal(existsSync(join(m.dir, "tmp.txt")), false, "the rebase removed the owner's file");
});

test("files-in-way: names a file that `main` deleted and a replayed commit modifies", (t) => {
  const m = movedMain(t, { "gone.txt": null }, ["gone.txt"], { "gone.txt": "base\n" });
  commitFiles(m.dir, { "gone.txt": "changed by the branch\n" });
  const from = commitFiles(m.dir, { "gone.txt": null });
  write(m.dir, "gone.txt", "mine\n");
  inWay(m.dir, from, m.to, ["gone.txt"]);
  assert.throws(() => sh(m.dir, ["rebase", "-q", "--merge", m.to]), "the rebase stops at a conflict");
  assert.equal(textOf(m.dir, "gone.txt"), "changed by the branch", "and the owner's file is gone already");
});

test("files-in-way: names a file onto which `main` or the branch renames a tracked one, and the old name", (t) => {
  const text = "one\ntwo\nthree\nfour\n";
  const m = movedMain(t, { "a.cfg": null, "local.cfg": text }, ["*.cfg"], { "a.cfg": text, "b.cfg": text.toUpperCase() });
  write(m.dir, "local.cfg", "mine\n");
  inWay(m.dir, m.from, m.to, ["local.cfg"]);
  sh(m.dir, ["-c", "merge.directoryRenames=false", "rebase", "-q", "--merge", m.to]);
  // Git for Windows may write CRLF line endings.
  assert.equal(textOf(m.dir, "local.cfg").replace(/\r\n/g, "\n"), text.trim());
  // A commit of the branch that renames touches both names.
  commitFiles(m.dir, { "b.cfg": null, "c.cfg": text.toUpperCase() });
  const from = commitFiles(m.dir, { "c.cfg": null });
  sh(m.dir, ["switch", "-q", "main"]);
  const to = commitFiles(m.dir, { "b.cfg": null });
  sh(m.dir, ["switch", "-q", "feature"]);
  for (const p of ["b.cfg", "c.cfg"]) write(m.dir, p, "mine\n");
  inWay(m.dir, from, to, ["b.cfg", "c.cfg"]);
});

test("files-in-way: new files in a folder that `main` renamed stay in the old one with merge.directoryRenames=false", (t) => {
  const old = { "lib/a.js": "a\na\na\n", "lib/b.js": "b\nb\nb\n" };
  const m = movedMain(t, { "lib/a.js": null, "lib/b.js": null, "src/a.js": old["lib/a.js"], "src/b.js": old["lib/b.js"] }, ["src/new.js"], old);
  const from = commitFiles(m.dir, { "lib/new.js": "new\n" });
  write(m.dir, "src/new.js", "mine\n");
  inWay(m.dir, from, m.to, []);
  for (const move of [["merge", "-q", "--no-ff", "-m", "m", m.to], ["rebase", "-q", "--merge", m.to]]) {
    sh(m.dir, ["reset", "-q", "--hard", from]);
    sh(m.dir, ["-c", "merge.directoryRenames=false", ...move]);
    assert.equal(textOf(m.dir, "src/new.js"), "mine", move[0]);
    assert.equal(textOf(m.dir, "lib/new.js"), "new", move[0]);
  }
});

test("files-in-way: names an ignored link that lies above a path, not what it points to", (t) => {
  const m = movedMain(t, { "linked/x.txt": "theirs\n" }, ["linked"]);
  const outside = tempDir(t, "portolan-out-");
  write(outside, "x.txt", "mine\n");
  symlinkSync(outside, join(m.dir, "linked"), POSIX ? "dir" : "junction");
  inWay(m.dir, m.from, m.to, ["linked"]);
});

test("files-in-way: names a file that going back would overwrite", (t) => {
  const m = movedMain(t, { "new.txt": "theirs\n" }, ["local.cfg"]);
  const old = commitFiles(m.dir, { "local.cfg": "old\n" });
  const from = commitFiles(m.dir, { "local.cfg": null });
  write(m.dir, "local.cfg", "mine\n");
  inWay(m.dir, from, old, ["local.cfg"]);
  sh(m.dir, ["reset", "-q", "--keep", old]);
  assert.equal(textOf(m.dir, "local.cfg"), "old");
});

test("files-in-way: untracked files that nothing lands on, tracked files and empty folders are fine", (t) => {
  // `x` is a tracked file that `main` turns into a folder.
  const m = movedMain(t, { "src/new.txt": "theirs\n", "empty/x.txt": "theirs\n", spot: "theirs\n", x: null, "x/y": "theirs\n" }, ["node_modules", "*.log", ".portolan"], { x: "base\n" });
  for (const p of ["node_modules/p/index.js", "src/run.log", "note.log", ".portolan/tasks/task/plan.md"]) write(m.dir, p, "mine\n");
  mkdirSync(join(m.dir, "empty"));
  mkdirSync(join(m.dir, "spot"));
  sh(m.dir, ["worktree", "add", "-q", "--detach", join(m.dir, ".portolan", "worktrees", "t1"), m.to]);
  inWay(m.dir, m.from, m.to, []);
  sh(m.dir, ["merge", "-q", "--no-ff", "-m", "m", m.to]);
});

test("files-in-way: letter case counts as the file system says", (t) => {
  const m = movedMain(t, { "LOCAL.cfg": "theirs\n" }, ["local.cfg"]);
  write(m.dir, "local.cfg", "mine\n");
  inWay(m.dir, m.from, m.to, existsSync(join(m.dir, "LOCAL.cfg")) ? ["LOCAL.cfg"] : []);
});

test("files-in-way: a local folder counts against a file that differs in letter case, as the file system says", (t) => {
  const m = movedMain(t, { Data: "theirs\n", "conf/Sub": "theirs\n" }, ["data", "sub"], { "conf/t.txt": "t\n" });
  for (const p of ["data/keep", "conf/sub/keep"]) write(m.dir, p, "mine\n");
  const same = existsSync(join(m.dir, "DATA"));
  inWay(m.dir, m.from, m.to, same ? ["conf/sub/", "data/"] : []);
  sh(m.dir, ["merge", "-q", "--no-ff", "-m", "m", m.to]);
  for (const p of ["data/keep", "conf/sub/keep"]) assert.equal(existsSync(join(m.dir, p)), !same, p);
});

test("files-in-way: a tracked file that only changes its letter case is not in the way", (t) => {
  const m = movedMain(t, { "new.txt": "theirs\n" }, ["none"]);
  sh(m.dir, ["switch", "-q", "main"]);
  sh(m.dir, ["mv", "a.txt", "A.txt"]);
  sh(m.dir, ["commit", "-q", "-m", "case"]);
  const to = headOf(m.dir);
  sh(m.dir, ["switch", "-q", "feature"]);
  inWay(m.dir, m.from, to, []);
});

test("files-in-way: shows 50 paths and counts all", (t) => {
  const theirs = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`f${i}.gen`, "theirs\n"]));
  const m = movedMain(t, theirs, ["*.gen"]);
  for (const p of Object.keys(theirs)) write(m.dir, p, "mine\n");
  const res = filesInWay(m.dir, m.from, m.to);
  assert.equal(res.code, 3, res.stderr);
  assert.equal(res.json.count, 60);
  assert.equal(res.json.paths.length, 50);
});

test("files-in-way: an unknown commit, a checkout elsewhere or a subfolder is NOT RUN", (t) => {
  const m = movedMain(t, { "sub/new.txt": "theirs\n" }, ["none"]);
  mkdirSync(join(m.dir, "sub"));
  inWay(m.dir, m.from, m.to, []);
  for (const [dir, from, to] of [[m.dir, m.from, "1".repeat(40)], [m.dir, "no-such", m.to], [m.dir, "-x", m.to], [m.dir, m.to, m.from], [join(m.dir, "sub"), m.from, m.to]]) {
    const res = filesInWay(dir, from, to);
    assert.equal(res.code, 2, `${from} ${to}`);
    assert.equal(res.json, null);
  }
});
