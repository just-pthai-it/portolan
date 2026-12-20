// tests/scripts/candidate.test.mjs
// Real-git fixture tests for skills/cook/scripts/candidate.mjs. Each test gets its own temporary
// repository with a local identity, so the user's git config and home directory are never touched.
// Line-ending settings are left to git's defaults except in the tests that set them on purpose.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs, { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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
    rmSync(dir, { recursive: true, force: true });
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
  write(r.dir, "plans/demo/inputs.md", "answers\n");
  const before = sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]);
  const args = (branch) => ["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", branch, "--", "plan.md", "docs/dr.md", "plans/demo/inputs.md"];
  const res = cli(args("portolan/demo"));
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.inputs.map((i) => [i.path, i.inBase, i.read]), [["docs/dr.md", true, "worktree"], ["plan.md", false, "snapshot"], ["plans/demo/inputs.md", false, "main"]]);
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

const IGNORED = { ".gitignore": "/.portolan/\n/plans/\n" };

function reportsFor(r) {
  const res = cli(["reports-init", "--repo", r.dir, "--topic", "demo"]);
  assert.equal(res.code, 0, res.stderr);
  return res.json;
}

test("reports-init creates a fresh reports directory for each run", (t) => {
  const r = repo(t, IGNORED);
  const one = reportsFor(r);
  assert.match(one.runId, /^\d{8}-\d{6}-[0-9a-f]{4}$/);
  assert.equal(one.reports, join(r.dir, "plans", "demo", "reports", one.runId));
  assert.deepEqual(readdirSync(one.reports).sort(), ["inputs", "rounds"]);
  const two = reportsFor(r);
  assert.notEqual(two.runId, one.runId);
  assert.equal(cli(["reports-init", "--repo", r.dir, "--topic", "Bad_Topic"]).code, 2);
});

test("reports-init refuses a reports directory git does not ignore, before creating anything", (t) => {
  for (const gitignore of [null, "/plans/*/plan.md\n", "/plans/*\n!/plans/demo/\n"]) {
    const r = repo(t, gitignore ? { ".gitignore": gitignore } : {});
    const res = cli(["reports-init", "--repo", r.dir, "--topic", "demo"]);
    assert.equal(res.code, 3, String(gitignore));
    assert.match(res.json.problems.join("\n"), /not ignored by git/);
    assert.equal(existsSync(join(r.dir, "plans")), false);
  }
});

test("reports-init refuses a symlinked plans directory", (t) => {
  const r = repo(t, IGNORED);
  const outside = tempDir(t, "portolan-outside-");
  try {
    symlinkSync(outside, join(r.dir, "plans"), POSIX ? "dir" : "junction");
  } catch (err) {
    t.skip(`cannot create a symlink here (${err.code})`);
    return;
  }
  const res = cli(["reports-init", "--repo", r.dir, "--topic", "demo"]);
  assert.equal(res.code, 3);
  assert.deepEqual(readdirSync(outside), []);
});

test("path-check checks the actual paths: a partial rule or a negation that fools the probe is caught", (t) => {
  const actual = ["plans/demo/plan.md", "plans/demo/decisions.md", "plans/demo/reports/r1/", ".portolan/worktrees/demo/"];
  const r = repo(t, { ".gitignore": "/.portolan/\n/plans/*/plan.md\n" });
  assert.equal(cli(["ignore-check", "--repo", r.dir]).json.missing.length, 0, "the probes look ignored");
  const partial = cli(["path-check", "--repo", r.dir, "--", ...actual]);
  assert.equal(partial.code, 3);
  assert.deepEqual(partial.json.paths.filter((p) => !p.ok).map((p) => p.path), ["plans/demo/decisions.md", "plans/demo/reports/r1/"]);
  write(r.dir, ".gitignore", "/.portolan/\n/plans/*\n!/plans/demo/\n");
  assert.equal(cli(["ignore-check", "--repo", r.dir]).json.missing.length, 0, "the probes look ignored");
  const negated = cli(["path-check", "--repo", r.dir, "--", ...actual]);
  assert.equal(negated.code, 3);
  assert.deepEqual(negated.json.paths.filter((p) => !p.ok).map((p) => p.path), ["plans/demo/plan.md", "plans/demo/decisions.md", "plans/demo/reports/r1/"]);
  write(r.dir, ".gitignore", "/.portolan/\n/plans/\n");
  const ok = cli(["path-check", "--repo", r.dir, "--", ...actual.slice(0, 3), join(r.dir, ".portolan", "worktrees", "demo") + "/"]);
  assert.equal(ok.code, 0, ok.stderr);
  assert.equal(cli(["path-check", "--repo", r.dir, "--", "../outside/"]).code, 3);
});

test("path-check accepts a name inside the repository that starts with two dots", (t) => {
  const r = repo(t, { ".gitignore": "/..foo/\n" });
  const res = cli(["path-check", "--repo", r.dir, "--", "..foo/", join(r.dir, "..foo") + "/"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.paths.map((p) => p.path), ["..foo/", "..foo/"]);
  assert.equal(cli(["path-check", "--repo", r.dir, "--", "../foo/"]).code, 3);
});

test("path-check reads a leading colon literally, never as pathspec magic", { skip: POSIX ? false : "Windows does not allow a colon in a name" }, (t) => {
  const r = repo(t, IGNORED);
  const res = cli(["path-check", "--repo", r.dir, "--", ":/plans/demo/", ":(top)plans/demo/plan.md"]);
  assert.equal(res.code, 3);
  assert.deepEqual(res.json.paths.map((p) => [p.path, p.problem]), [[":/plans/demo/", "not ignored by git"], [":(top)plans/demo/plan.md", "not ignored by git"]]);
});

test("ignore-check reports tracked files under .portolan/ and plans/, and path-check refuses them", (t) => {
  const r = repo(t, { ".portolan/notes.md": "x\n", "plans/demo/plan.md": "# old\n" });
  write(r.dir, ".gitignore", "/.portolan/\n/plans/\n");
  const check = cli(["ignore-check", "--repo", r.dir]);
  assert.equal(check.code, 3);
  assert.deepEqual([check.json.missing, check.json.tracked], [[], { portolan: 1, plans: 1 }]);
  const pc = cli(["path-check", "--repo", r.dir, "--", "plans/demo/plan.md", ".portolan/"]);
  assert.equal(pc.code, 3);
  assert.deepEqual(pc.json.paths.map((p) => p.problem), ["1 tracked file(s) under it", "1 tracked file(s) under it"]);
  const add = cli(["ignore-add", "--repo", r.dir, "--lines", "none", "--expect-gitignore", check.json.gitignoreId]);
  assert.equal(add.code, 3);
  assert.match(add.json.problems.join("\n"), /tracked under \.portolan\/ or plans\//);
});

test("ignore-add writes exactly the confirmed lines against the confirmed .gitignore, and never commits", (t) => {
  const r = repo(t);
  const check = cli(["ignore-check", "--repo", r.dir]);
  assert.equal(check.code, 3);
  assert.deepEqual(check.json, { ok: false, missing: ["/.portolan/", "/plans/"], tracked: { portolan: 0, plans: 0 }, gitignore: "absent", gitignoreId: "absent", gitignoreDirty: false });
  const add = cli(["ignore-add", "--repo", r.dir, "--lines", "/.portolan/,/plans/", "--expect-gitignore", "absent"]);
  assert.equal(add.code, 0, add.stderr);
  assert.equal(add.json.created, true);
  assert.deepEqual(add.json.added, ["/.portolan/", "/plans/"]);
  assert.equal(readFileSync(join(r.dir, ".gitignore"), "utf8"), "# Portolan: local plans, reports and worktrees\n/.portolan/\n/plans/\n");
  assert.equal(add.json.after, cli(["ignore-check", "--repo", r.dir]).json.gitignoreId);
  assert.equal(cli(["ignore-check", "--repo", r.dir]).code, 0);
  assert.deepEqual(cli(["ignore-add", "--repo", r.dir, "--lines", "none", "--expect-gitignore", add.json.after]).json.added, []);
  assert.equal(sh(r.dir, ["rev-parse", "HEAD"]).trim(), r.base);
  assert.equal(sh(r.dir, ["diff", "--cached", "--name-only"]), "");
});

test("ignore-add refuses a stale plan: other lines missing, or a .gitignore changed since confirmation", (t) => {
  const r = repo(t, { ".gitignore": "node_modules\n" });
  const check = cli(["ignore-check", "--repo", r.dir]).json;
  const wrongLines = cli(["ignore-add", "--repo", r.dir, "--lines", "/plans/", "--expect-gitignore", check.gitignoreId]);
  assert.equal(wrongLines.code, 3);
  assert.match(wrongLines.json.problems.join("\n"), /reconfirm/);
  write(r.dir, ".gitignore", "node_modules\n/plans/\n");
  const stale = cli(["ignore-add", "--repo", r.dir, "--lines", "/.portolan/,/plans/", "--expect-gitignore", check.gitignoreId]);
  assert.equal(stale.code, 3);
  write(r.dir, ".gitignore", "node_modules\ndist\n");
  const changed = cli(["ignore-add", "--repo", r.dir, "--lines", "/.portolan/,/plans/", "--expect-gitignore", check.gitignoreId]);
  assert.equal(changed.code, 3);
  assert.match(changed.json.problems.join("\n"), /changed since the owner confirmed/);
  assert.equal(readFileSync(join(r.dir, ".gitignore"), "utf8"), "node_modules\ndist\n");
});

test("ignore-add refuses lines that Git Bash path conversion rewrote, and writes nothing", (t) => {
  const r = repo(t);
  for (const lines of ["C:/Program Files/Git/.portolan/,C:/Program Files/Git/plans/", "/.portolan/,C:\\Program Files\\Git\\plans\\"]) {
    const add = cli(["ignore-add", "--repo", r.dir, "--lines", lines, "--expect-gitignore", "absent"]);
    assert.equal(add.code, 2, add.stderr);
    assert.match(add.stderr, /converted to a Windows path.*MSYS_NO_PATHCONV=1/);
  }
  assert.equal(existsSync(join(r.dir, ".gitignore")), false);
});

test("ignore-add keeps local changes and CRLF line endings, and reports a dirty .gitignore", (t) => {
  const r = repo(t, { ".gitignore": "node_modules\r\n" });
  write(r.dir, ".gitignore", "node_modules\r\ndist");
  const check = cli(["ignore-check", "--repo", r.dir]).json;
  assert.equal(check.gitignoreDirty, true);
  const add = cli(["ignore-add", "--repo", r.dir, "--lines", check.missing.join(","), "--expect-gitignore", check.gitignoreId]);
  assert.equal(add.code, 0, add.stderr);
  assert.deepEqual([add.json.eol, add.json.dirtyBefore], ["crlf", true]);
  assert.equal(readFileSync(join(r.dir, ".gitignore"), "utf8"), "node_modules\r\ndist\r\n# Portolan: local plans, reports and worktrees\r\n/.portolan/\r\n/plans/\r\n");
  assert.equal(cli(["ignore-check", "--repo", r.dir]).code, 0);
});

test("ignore-add stops on a partial edit when git does not apply the appended lines", (t) => {
  const r = repo(t);
  // Recent git skips a pattern file over 100 MiB, so the appended lines have no effect there.
  writeFileSync(join(r.dir, ".gitignore"), Buffer.alloc(100 * 1024 * 1024 + 1, 0x0a));
  const check = cli(["ignore-check", "--repo", r.dir]).json;
  assert.deepEqual(check.missing, ["/.portolan/", "/plans/"]);
  const add = cli(["ignore-add", "--repo", r.dir, "--lines", check.missing.join(","), "--expect-gitignore", check.gitignoreId]);
  if (spawnSync("git", ["check-ignore", "-q", "--no-index", "--", "plans/probe/plan.md"], { cwd: r.dir }).status === 0) {
    t.skip("this git reads a .gitignore over 100 MiB, so the edit is complete");
    return;
  }
  assert.equal(add.code, 3, add.stderr);
  assert.match(add.json.problems.join("\n"), /partial edit: added \[\/\.portolan\/, \/plans\/\] but git still does not ignore/);
  assert.notEqual(statSync(join(r.dir, ".gitignore")).size, 100 * 1024 * 1024 + 1, "the lines were appended");
});

test("setup-check reports the ignore state and tells an absent branch from an existing one, creating nothing", (t) => {
  const r = repo(t);
  const before = sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]);
  const ok = cli(["setup-check", "--repo", r.dir, "--topic", "demo", "--branch", "portolan/demo"]);
  assert.equal(ok.code, 0, ok.stderr);
  assert.equal(ok.json.branchExists, false);
  assert.equal(ok.json.base, r.base);
  assert.equal(ok.json.worktreePath, join(r.dir, ".portolan", "worktrees", "demo"));
  assert.deepEqual(ok.json.ignore.missing, ["/.portolan/", "/plans/"]);
  sh(r.dir, ["branch", "portolan/demo"]);
  const taken = cli(["setup-check", "--repo", r.dir, "--topic", "demo", "--branch", "portolan/demo"]);
  assert.equal(taken.code, 3);
  assert.equal(taken.json.branchExists, true);
  assert.equal(cli(["setup-check", "--repo", r.dir, "--topic", "demo", "--branch", "bad..name"]).code, 3);
  assert.equal(cli(["setup-check", "--repo", r.dir, "--topic", "demo", "--branch", "portolan/x", "--base", "--all"]).json.base, null);
  mkdirSync(join(r.dir, ".portolan", "worktrees", "other"), { recursive: true });
  assert.match(cli(["setup-check", "--repo", r.dir, "--topic", "other", "--branch", "portolan/other"]).json.problems.join("\n"), /worktree directory already exists/);
  assert.equal(existsSync(join(r.dir, ".portolan", "worktrees", "other")), true, "a collision is never cleaned up");
  rmSync(join(r.dir, ".portolan"), { recursive: true });
  assert.equal(sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]), before);
  assert.equal(existsSync(join(r.dir, ".gitignore")), false);
});

test("setup-check reports a repository without commits", (t) => {
  const dir = tempDir(t, "portolan-empty-");
  sh(dir, ["init", "-q"]);
  const res = cli(["setup-check", "--repo", dir, "--topic", "demo", "--branch", "portolan/demo"]);
  assert.equal(res.code, 3);
  assert.equal(res.json.hasCommits, false);
});

// The cook layout: ignore lines committed in the base, the plan in plans/ (local), a decision record
// in the base, an edited tracked note (a snapshot input), and the worktree on portolan/demo.
function cookSetup(t, config = {}) {
  const r = repo(t, { ...IGNORED, "docs/dr.md": "# dr\n", "notes.md": "# notes\n" }, config);
  write(r.dir, "plans/demo/plan.md", "# plan\n");
  write(r.dir, "notes.md", "# notes, edited\n");
  const rep = reportsFor(r);
  const inputs = ["plans/demo/plan.md", "docs/dr.md", "notes.md"];
  const pin = cli(["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--", ...inputs]).json;
  const copy = cli(["copy-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--reports", rep.reports, "--expect-set", pin.setId, "--", ...inputs]);
  assert.equal(copy.code, 0, copy.stderr);
  const wt = join(r.dir, ".portolan", "worktrees", "demo");
  sh(r.dir, ["worktree", "add", "-q", "-b", "portolan/demo", "--", wt, r.base]);
  t.after(() => spawnSync("git", ["worktree", "remove", "--force", wt], { cwd: r.dir }));
  return { r, rep, pin, copy: copy.json, wt };
}

test("copy-inputs copies only inputs outside plans/ and the base, read-only, and verify-inputs catches drift", (t) => {
  const { r, rep, pin, copy, wt } = cookSetup(t);
  assert.deepEqual([copy.copied, copy.inWorktree, copy.inPlace], [1, 1, 1]);
  const files = join(rep.reports, "inputs", pin.setId, "files");
  assert.equal(readFileSync(join(files, "notes.md"), "utf8"), "# notes, edited\n");
  assert.equal(statSync(join(files, "notes.md")).mode & 0o222, 0);
  assert.equal(statSync(copy.manifest).mode & 0o222, 0);
  assert.equal(existsSync(join(files, "plans")), false);
  assert.equal(existsSync(join(files, "docs")), false);
  const verify = (set) => ["verify-inputs", "--manifest", copy.manifest, "--expect-set", set, "--repo", r.dir, "--worktree", wt];
  assert.equal(cli(verify(pin.setId)).code, 0);
  assert.equal(cli(verify("0000000000000000")).code, 3);
  write(r.dir, "plans/demo/plan.md", "# plan, edited during the run\n");
  const drift = cli(verify(pin.setId));
  assert.equal(drift.code, 3);
  assert.match(drift.json.problems.join("\n"), /plans\/demo\/plan\.md.*source/);
});

test("verify-inputs compares an input read in the worktree as git sees it, so core.autocrlf is no drift", (t) => {
  const { r, pin, copy, wt } = cookSetup(t, { "core.autocrlf": "true" });
  assert.deepEqual(pin.inputs.map((i) => [i.path, i.read]), [["docs/dr.md", "worktree"], ["notes.md", "snapshot"], ["plans/demo/plan.md", "main"]]);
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
  assert.match(cli(verify).json.problems.join("\n"), /HEAD is not the approved base/);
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
      madeBeforeFailure = readdirSync(join(rep.reports, "inputs"));
      throw Object.assign(new Error("simulated copy failure"), { code: "EIO" });
    }
    return realCopy(src, dest, mode);
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => copyInputs(r.dir, r.base, "portolan/demo", rep.reports, pin.setId, ["one.md", "two.md"]), /simulated copy failure/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
  assert.equal(calls, 2);
  assert.equal(madeBeforeFailure.length, 1, "the first copy was made before the failure");
  assert.deepEqual(readdirSync(join(rep.reports, "inputs")), []);
});

test("copy-inputs refuses inputs that changed since confirmation and writes nothing", (t) => {
  const r = repo(t, IGNORED);
  write(r.dir, "plan.md", "# v1\n");
  const rep = reportsFor(r);
  const pin = cli(["pin-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--", "plan.md"]).json;
  write(r.dir, "plan.md", "# v2\n");
  const copy = cli(["copy-inputs", "--repo", r.dir, "--base", r.base, "--branch", "portolan/demo", "--reports", rep.reports, "--expect-set", pin.setId, "--", "plan.md"]);
  assert.equal(copy.code, 3);
  assert.deepEqual(readdirSync(join(rep.reports, "inputs")), []);
});

const trip = (r, extra = []) => cli(["tripwire", "--repo", r.dir, ...extra]);

test("tripwire catches HEAD, the branch, staging, status and dirty-file edits, and writes nothing", (t) => {
  const r = repo(t);
  write(r.dir, "a.txt", "dirty\n");
  const before = sh(r.dir, ["status", "--porcelain", "--untracked-files=all", "--ignored"]);
  const { token } = trip(r).json;
  assert.match(token, /^t1(\.[0-9a-z]+){6}$/);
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

test("tripwire before and after setup allows only the authorized .gitignore change and the run's paths", (t) => {
  const r = repo(t, { "notes.md": "# notes\n" });
  write(r.dir, "notes.md", "# notes, dirty before cook\n");
  write(r.dir, "plans/demo/plan.md", "# plan\n");
  const check = cli(["ignore-check", "--repo", r.dir]).json;
  const pre = trip(r, ["--scope", "setup"]).json.token;
  assert.match(pre, /^t1s\./);
  const add = cli(["ignore-add", "--repo", r.dir, "--lines", check.missing.join(","), "--expect-gitignore", check.gitignoreId]);
  assert.equal(add.code, 0, add.stderr);
  const wt = join(r.dir, ".portolan", "worktrees", "demo");
  assert.equal(cli(["path-check", "--repo", r.dir, "--", "plans/demo/plan.md", "plans/demo/decisions.md", `${wt}/`]).code, 0);
  sh(r.dir, ["worktree", "add", "-q", "-b", "portolan/demo", "--", wt, r.base]);
  t.after(() => spawnSync("git", ["worktree", "remove", "--force", wt], { cwd: r.dir }));
  const rep = reportsFor(r);
  const skip = ["--worktree", wt, "--reports", rep.reports];
  const setup = ["--scope", "setup", ...skip];
  assert.deepEqual(trip(r, ["--against", pre, ...setup]).json.changed, ["gitignore"], "the edit is visible without authorization");
  assert.equal(trip(r, ["--against", pre, "--gitignore", add.json.after, ...setup]).code, 0);
  assert.equal(trip(r, ["--against", pre, "--gitignore", add.json.after, ...skip]).code, 2, "scopes cannot be mixed");
  write(r.dir, "notes.md", "# notes, edited during setup\n");
  assert.deepEqual(trip(r, ["--against", pre, "--gitignore", add.json.after, ...setup]).json.changed, ["files"]);
  write(r.dir, "notes.md", "# notes, dirty before cook\n");
  const baseline = trip(r, skip).json.token;
  assert.equal(trip(r, ["--against", baseline, ...skip]).code, 0);
});

test("tripwire catches a worker's main-checkout edit even when its report is malformed", (t) => {
  const r = repo(t, IGNORED);
  const rep = reportsFor(r);
  const skip = ["--reports", rep.reports];
  const baseline = trip(r, skip).json.token;
  writeFileSync(join(rep.reports, "r0-builder.md"), "garbage, not a builder report\n");
  assert.equal(trip(r, ["--against", baseline, ...skip]).code, 0, "a report in the reports directory is not a main-checkout change");
  write(r.dir, "b.txt", "changed by the worker\n");
  const res = trip(r, ["--against", baseline, ...skip]);
  assert.equal(res.code, 3);
  assert.deepEqual(res.json.changed, ["status", "files"]);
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
  const res = spawnSync(process.execPath, [join(link, "candidate.mjs"), "ignore-check", "--repo", r.dir], { encoding: "utf8" });
  assert.equal(res.status, 3, res.stderr);
  assert.deepEqual(JSON.parse(res.stdout).missing, ["/.portolan/", "/plans/"]);
});
