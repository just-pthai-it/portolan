#!/usr/bin/env node
// skills/cook/scripts/candidate.mjs
// Dependency-free helper for the cook skill (decision D13). It checks and sets up the ignore lines
// for `.portolan/` and `plans/`, checks that the actual paths Portolan writes are ignored and
// untracked, pins approved inputs, creates the run directory exclusively, builds and checks the
// reviewed candidate, computes a tripwire token of the main checkout, and, for the git skill
// (decision D14), checks the real index and a new commit against a reviewed candidate
// (`staged-check`). It never stages, commits or changes a branch. Layout, for a task folder
// `plans/<task>/` named `YYMMDD-HHMM-<slug>`: the worktree is `.portolan/worktrees/<task>/`, the run
// directory `plans/<task>/runs/<run-id>/` holds the machine data (input manifest and copies,
// candidates, handoff), and reports go to the task's flat folder `plans/<task>/reports/`, all in the
// main checkout. The `--reports` option of copy-inputs, tripwire and staged-check takes the run
// directory.
//
// Reports: every report is saved through `report-save`, which names it from this helper's clock,
// writes it without overwriting anything and then appends the save to the append-only
// `reports/order.log`. The time in a report's name is a label only; the order of the log's lines is
// what a gates-only re-entry reads, and `carry-list` checks the folder against it.
//
// The candidate is a git tree. Git itself computes it: a temporary index in the output directory
// is loaded from the base commit, `git add -A` records the final view of the worktree (tracked files
// plus untracked files git does not ignore, with git's own line-ending conversion, attributes,
// executable bit and symlinks), approved input paths are reset to the base, and `git write-tree`
// gives the tree id. The patch is a tree-to-tree diff, so it never depends on the worktree. The
// expected identity C is (base, tree, evidence id, patch sha256, file-list sha256): `build` prints
// it, the lead keeps it in its own state, and `check` compares against the C passed as arguments,
// never against `candidate.json` (which is informational and could be replaced).
//
// Trusted repository only. These are setup and runtime effects, not read-only sandbox operations:
// the temporary-index `git add -A` writes blob and tree objects into the repository's object store
// (unreferenced; `git gc` removes them later) and runs any clean filter configured for the
// repository, as every `git add` does; `git worktree add`, which cook runs, can run checkout hooks.
// No ref and no real index is changed by this helper.
//
// Git is started without a shell (argument arrays), never with the target checkout as its working
// directory (see NEUTRAL_CWD). Every git call uses literal pathspecs (paths
// given to check-ignore, which refuses that setting, start with "./" so a leading ":" is never read
// as pathspec magic), an explicit `--` before paths, `--end-of-options` before a user-supplied
// revision, NUL-delimited output decoded as strict UTF-8, no external diff drivers, no textconv, no
// optional index locks, and no colors. The patch is rendered with pinned diff settings, so the user's
// diff configuration cannot change its bytes between build and check. Paths are sorted by their UTF-8 bytes. Outputs are written to a fresh temporary
// directory and renamed into place, so a failed run never leaves output that looks complete.
//
// Supported paths: valid UTF-8; no empty, "." or ".." segment; nothing under .git; regular files,
// executable files and symlinks. A changed symlink (added, modified or turned into one) whose target
// is absolute or lexically leaves the worktree is NOT RUN; a symlink the candidate leaves as it is in
// the base is not checked. This lexical check is not real containment, so reviewers never follow
// symlinks and read the git tree or the patch text instead. On Windows, also no character Windows forbids (including
// the NTFS stream colon), no name ending in a dot or a space, and no reserved device name. A changed
// submodule or embedded repository (a gitlink) is not supported. Anything else is NOT RUN with an
// explicit reason.
//
// Exit codes: 0 OK; 3 STOP (drift, a mismatch, or a failed precondition, explained in the JSON on
// stdout); 2 NOT RUN (the operation could not run or the input is unsupported; the reason is on
// stderr). File contents are never printed, and git's diagnostics are cut to the first fatal or
// error line, at most 200 characters.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, closeSync, constants, copyFileSync, fsyncSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export class CandidateError extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}

const WINDOWS = process.platform === "win32";
// A task folder name: the local time the plan was created, then a kebab-case slug. An old-layout
// plans/<topic>/ folder does not match and is refused, never guessed at.
const TASK = /^[0-9]{6}-[0-9]{4}-[a-z0-9][a-z0-9-]*$/;
const TASK_RULE = "the task must be a task folder name, YYMMDD-HHMM-<slug> (lowercase letters, digits and hyphens); an old plans/<topic>/ folder is not supported";
const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const GIT_CONFIG = [
  "-c", "core.quotePath=false",
  "-c", "color.ui=never",
  "-c", "core.fsmonitor=false",
  "-c", "diff.noprefix=false",
  "-c", "diff.mnemonicPrefix=false",
  "-c", "diff.relative=false",
  "-c", "diff.suppressBlankEmpty=false",
  "-c", "advice.addEmbeddedRepo=false",
  ...(WINDOWS ? ["-c", "core.protectNTFS=true"] : []),
];
const STATUS = { A: "added", M: "modified", D: "deleted", T: "typechange", U: "unmerged" };
const FILE_MODES = new Set(["100644", "100755", "120000"]);
const NO_MODE = "000000";
const RESERVED = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]|conin\$|conout\$)$/i;

// Where git is started. On Windows a program started by name is looked for in its working directory
// before PATH, so a git.exe lying in the checkout would run instead of git. The checkout is therefore
// named with `git -C`, and git starts in the directory of the Node binary that runs this helper. A
// checkout that holds that Node is not supported, and PATH is used as it is.
const NEUTRAL_CWD = dirname(process.execPath);

function gitEnv(literal, index) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" };
  for (const k of ["GIT_EXTERNAL_DIFF", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_DIFF_OPTS", "GIT_GLOB_PATHSPECS", "GIT_ICASE_PATHSPECS", "GIT_NOGLOB_PATHSPECS", "GIT_LITERAL_PATHSPECS"]) {
    delete env[k];
  }
  if (literal) env.GIT_LITERAL_PATHSPECS = "1";
  if (index) env.GIT_INDEX_FILE = index;
  return env;
}

// Runs git on the checkout `cwd`; other exit codes than `allow` are NOT RUN. Pathspecs are literal
// unless `literal` is false (check-ignore rejects the literal magic; use ignoredByGit for it).
// `index` points git at a temporary index file.
export function git(cwd, args, allow = [0], { literal = true, index = null } = {}) {
  const r = spawnSync("git", ["-C", resolve(cwd), ...GIT_CONFIG, ...args], { cwd: NEUTRAL_CWD, env: gitEnv(literal, index), maxBuffer: 1024 * 1024 * 1024 });
  if (r.error) throw new CandidateError(`git could not run (${r.error.code ?? r.error.message})`);
  if (!allow.includes(r.status)) {
    const first = r.stderr.toString("utf8").split("\n").find((l) => /^(fatal|error):/.test(l)) ?? "";
    throw new CandidateError(`git ${args[0]} exited ${r.status}${first ? `: ${first.trim().slice(0, 200)}` : ""}`);
  }
  return r;
}

const strictUtf8 = new TextDecoder("utf-8", { fatal: true });
const out = (r) => r.stdout.toString("utf8");
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
const byPath = (a, b) => byBytes(a.path, b.path);
const show = (p) => JSON.stringify(p);

function splitNul(buf) {
  const parts = [];
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0) {
      if (i > start) parts.push(buf.subarray(start, i));
      start = i + 1;
    }
  }
  if (start < buf.length) parts.push(buf.subarray(start));
  return parts;
}

function decodePath(bytes) {
  try {
    return strictUtf8.decode(bytes);
  } catch {
    throw new CandidateError(`unsupported path: not valid UTF-8 (bytes ${bytes.toString("hex")})`);
  }
}


// Returns null for a path inside the supported subset, else the reason. The Windows rules apply on
// Windows only, where such a path cannot be checked out.
export function unsupportedPath(path, windows = WINDOWS) {
  if (typeof path !== "string" || path === "" || path.startsWith("/") || path.includes("\0")) return "not a relative path";
  const parts = path.split("/");
  if (parts.some((s) => s === "" || s === "." || s === "..")) return "empty, '.' or '..' segment";
  if (parts.some((s) => s.toLowerCase() === ".git")) return "inside .git";
  if (!windows) return null;
  for (const s of parts) {
    if (/[<>:"|?*\\\x00-\x1f]/.test(s)) return "a character Windows does not allow in a name (such as the NTFS stream colon)";
    if (/[. ]$/.test(s)) return "a name ending in a dot or a space";
    if (RESERVED.test(s.split(".")[0].trimEnd())) return "a reserved Windows device name";
  }
  return null;
}

// Whether git ignores a repository-relative path. check-ignore refuses literal pathspecs, so the
// path is given as "./<path>": magic is only read at the start of a pathspec, and check-ignore does
// not match pathspecs as globs.
function ignoredByGit(repo, rel) {
  return git(repo, ["check-ignore", "-q", "--no-index", "--", `./${rel}`], [0, 1], { literal: false }).status === 0;
}

function lstatOrNull(p) {
  try {
    return lstatSync(p);
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return null;
    throw new CandidateError(`cannot inspect a path (${e.code})`);
  }
}

function abs(root, rel) {
  return join(root, ...rel.split("/"));
}

function requireRoot(dir) {
  if (out(git(dir, ["rev-parse", "--show-prefix"])).trim() !== "") {
    throw new CandidateError("run against the top-level directory of the checkout");
  }
}

// `--end-of-options` keeps a revision that starts with "-" from being read as an option.
function resolveCommit(dir, ref) {
  const r = git(dir, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`], [0, 1]);
  if (r.status === 1) return null;
  return out(r).trim();
}

function commonDir(dir) {
  const p = resolve(out(git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim());
  return WINDOWS ? p.toLowerCase() : p;
}

function validBranch(dir, branch) {
  return typeof branch === "string" && branch !== "" && !branch.startsWith("-") && git(dir, ["check-ref-format", `refs/heads/${branch}`], [0, 1]).status === 0;
}

function parseNameStatus(buf) {
  const t = splitNul(buf);
  const entries = [];
  for (let i = 0; i < t.length; i += 2) {
    const letter = t[i].toString("latin1")[0];
    if (t[i + 1] === undefined) throw new CandidateError("unexpected git output");
    const path = decodePath(t[i + 1]);
    if (!STATUS[letter]) throw new CandidateError(`unsupported change status ${letter} for ${show(path)}`);
    entries.push({ status: STATUS[letter], path });
  }
  return entries.sort(byPath);
}

// A safe approved input: a supported repository-relative literal path with "/" separators, every
// component a real directory or file (no symlink), and a regular file at the end. Returns null when
// safe, else the reason.
export function unsafeInput(root, rel) {
  if (typeof rel !== "string" || rel === "" || rel.includes("\\")) return "not a plain relative path";
  if (rel.startsWith("/") || /^[A-Za-z]:/.test(rel)) return "absolute path";
  const why = unsupportedPath(rel);
  if (why) return why;
  const parts = rel.split("/");
  let cur = root;
  for (let i = 0; i < parts.length; i++) {
    cur = join(cur, parts[i]);
    const st = lstatOrNull(cur);
    if (!st) return "missing";
    if (st.isSymbolicLink()) return "goes through a symlink";
    if (i < parts.length - 1 && !st.isDirectory()) return "missing";
    if (i === parts.length - 1 && !st.isFile()) return "not a regular file";
  }
  return null;
}

const setIdOf = (m) => sha256(Buffer.from(JSON.stringify({ version: m.version, base: m.base, repo: m.repo, branch: m.branch, inputs: m.inputs }))).slice(0, 16);

// The blob id of a regular, non-executable file at exactly `path` in commit `sha`, or null.
function baseBlob(cwd, sha, path) {
  const listed = splitNul(git(cwd, ["ls-tree", "-z", "--full-tree", sha, "--", path]).stdout);
  const m = listed.length === 1 ? /^(\d+) (\w+) ([0-9a-f]+)\t/.exec(listed[0].toString("latin1")) : null;
  return m && m[1] === "100644" && m[2] === "blob" && decodePath(listed[0].subarray(m[0].length)) === path ? m[3] : null;
}

// Pins each approved input's content (sha256) and whether that exact content is in the base commit,
// together with the repository, the base and the branch the owner approves. Writes nothing. "In the
// base" means the approved bytes themselves are the base blob (no line-ending conversion or filter
// applied), so a main-checkout file that differs from the blob only by CRLF line endings is read from
// a snapshot of the bytes the owner approved.
export function pinInputs(repo, base, branch, paths) {
  if (paths.length === 0) throw new CandidateError("no input paths given");
  requireRoot(repo);
  if (!validBranch(repo, branch)) throw new CandidateError("the branch name is not valid", 3);
  const baseSha = resolveCommit(repo, base);
  if (!baseSha) throw new CandidateError("the base does not resolve to a commit");
  const inputs = [];
  for (const path of [...new Set(paths)].sort(byBytes)) {
    const why = unsafeInput(repo, path);
    if (why) throw new CandidateError(`input ${show(path)} rejected: ${why}`, 3);
    const hash = sha256(readFileSync(abs(repo, path)));
    const blob = baseBlob(repo, baseSha, path);
    const inBase = blob !== null && out(git(repo, ["hash-object", "--no-filters", "--", path])).trim() === blob;
    // Where workers read it: in the worktree (exact content in the base), in place in the main
    // checkout (under plans/, which is local), or from a read-only copy in the run directory.
    const read = inBase ? "worktree" : path.startsWith("plans/") ? "main" : "snapshot";
    inputs.push({ path, sha256: hash, inBase, read });
  }
  const manifest = { version: 2, base: baseSha, repo: commonDir(repo), branch, inputs };
  return { ...manifest, setId: setIdOf(manifest) };
}

// Reads an input manifest and checks it against its own set id and the set id the owner confirmed.
function loadManifest(path, expectSet) {
  if (!expectSet) throw new CandidateError("--manifest needs --expect-set (the set id the owner confirmed)");
  let m;
  try {
    m = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new CandidateError(`cannot read the input manifest (${e.code ?? "invalid JSON"})`);
  }
  if (m.version !== 2 || !Array.isArray(m.inputs) || typeof m.setId !== "string") throw new CandidateError("the input manifest is not a version-2 manifest");
  if (setIdOf(m) !== m.setId) throw new CandidateError("the input manifest does not match its own set id", 3);
  if (m.setId !== expectSet) throw new CandidateError(`the input manifest is set ${m.setId}, not the confirmed set ${expectSet}`, 3);
  return m;
}

// Windows refuses to rename a directory while another program, such as a virus scanner, has a file in
// it open. That usually passes at once, so there, and for these two codes only, the rename is tried
// again after short waits (about 1.5 seconds in all). Then the original error stands.
const RENAME_WAITS_MS = [50, 100, 200, 400, 800];
function renameIntoPlace(tmp, target) {
  for (let i = 0; ; i++) {
    try {
      return renameSync(tmp, target);
    } catch (e) {
      if (!WINDOWS || (e.code !== "EPERM" && e.code !== "EBUSY") || i === RENAME_WAITS_MS.length) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RENAME_WAITS_MS[i]);
    }
  }
}

// Creates a fresh output directory atomically: work happens in a temporary sibling that is renamed
// into place only on success, and removed on failure (the error says so when that fails too).
function atomicDir(target, fill) {
  const parent = dirname(resolve(target));
  const pst = lstatOrNull(parent);
  if (!pst || !pst.isDirectory() || pst.isSymbolicLink()) throw new CandidateError("the parent of the output directory must be an existing real directory");
  if (lstatOrNull(target)) throw new CandidateError("the output directory already exists; every result needs a fresh one", 3);
  const tmp = `${resolve(target)}.partial-${process.pid}-${randomBytes(4).toString("hex")}`;
  mkdirSync(tmp);
  try {
    const result = fill(tmp);
    renameIntoPlace(tmp, target);
    return result;
  } catch (e) {
    try {
      rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      e.message += "; a leftover partial directory may remain";
    }
    throw e;
  }
}

function writeReadOnly(path, data) {
  writeFileSync(path, data, { flag: "wx" });
  chmodSync(path, 0o444);
}

// Writes the confirmed input set into the run directory: the read-only manifest, plus read-only
// copies of the inputs that are neither in the base nor under plans/. Re-pins first: any change since
// the owner confirmed set `expectSet` is drift (exit 3).
export function copyInputs(repo, base, branch, reports, expectSet, paths) {
  const manifest = pinInputs(repo, base, branch, paths);
  if (manifest.setId !== expectSet) {
    throw new CandidateError(`inputs changed since the owner confirmed set ${expectSet} (now ${manifest.setId}); they need reapproval`, 3);
  }
  const target = join(reports, "inputs", manifest.setId);
  let copied = 0;
  atomicDir(target, (tmp) => {
    for (const input of manifest.inputs.filter((i) => i.read === "snapshot")) {
      const dest = abs(join(tmp, "files"), input.path);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(abs(repo, input.path), dest, constants.COPYFILE_EXCL);
      if (sha256(readFileSync(dest)) !== input.sha256) throw new CandidateError(`input ${show(input.path)} changed while it was copied`, 3);
      chmodSync(dest, 0o444);
      copied++;
    }
    writeReadOnly(join(tmp, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  });
  const count = (r) => manifest.inputs.filter((i) => i.read === r).length;
  return { setId: manifest.setId, manifest: join(target, "manifest.json"), copied, inWorktree: count("worktree"), inPlace: count("main") };
}

// Re-hashes every input (the source in the main checkout and the read-only copy for snapshot inputs,
// by their bytes; the worktree copy for inputs in the base, as git sees it) and checks that the
// worktree belongs to the approved repository, is on the approved branch and still has the base as
// HEAD. A worktree copy is checked out with the worktree's line-ending conversion (core.autocrlf,
// .gitattributes), so its bytes can differ from the blob: it is unchanged when the blob id git gives
// it there (`hash-object --path`, with that conversion and any clean filter) is the base blob.
export function verifyInputs(manifestPath, expectSet, repo, worktree) {
  const manifest = loadManifest(manifestPath, expectSet);
  const setDir = dirname(manifestPath);
  const problems = [];
  if (commonDir(repo) !== manifest.repo) problems.push("the main checkout is not the approved repository");
  if (commonDir(worktree) !== manifest.repo) problems.push("the worktree does not belong to the approved repository");
  const head = git(worktree, ["symbolic-ref", "-q", "HEAD"], [0, 1]);
  if (head.status !== 0 || out(head).trim() !== `refs/heads/${manifest.branch}`) problems.push("the worktree is not on the approved branch");
  if (resolveCommit(worktree, "HEAD") !== manifest.base) problems.push("the worktree HEAD is not the approved base");
  const check = (root, input, where, same) => {
    const why = unsafeInput(root, input.path);
    if (why) return problems.push(`${show(input.path)}: ${where} ${why}`);
    if (!same()) problems.push(`${show(input.path)}: ${where} changed`);
  };
  const bytesOf = (root, input) => () => sha256(readFileSync(abs(root, input.path))) === input.sha256;
  const asGitSees = (input) => () => {
    const blob = baseBlob(worktree, manifest.base, input.path);
    return blob !== null && out(git(worktree, ["hash-object", `--path=${input.path}`, "--", input.path])).trim() === blob;
  };
  for (const input of manifest.inputs) {
    check(repo, input, "source (needs reapproval if it changed)", bytesOf(repo, input));
    if (input.read === "worktree") check(worktree, input, "worktree copy", asGitSees(input));
    else if (input.read === "snapshot") check(join(setDir, "files"), input, "snapshot copy", bytesOf(join(setDir, "files"), input));
  }
  return { setId: manifest.setId, ok: problems.length === 0, problems };
}

// The repository-relative form of a path given relative to the repo or absolute inside it, with "/"
// separators, or null when it lies outside the repository.
function relInRepo(repo, p) {
  const full = resolve(repo, p);
  const r = relative(resolve(repo), full);
  if (r === "" || r === ".." || r.startsWith(`..${sep}`) || r.startsWith("../") || isAbsolute(r)) return null;
  return r.split(sep).join("/");
}

// Checks the actual paths Portolan will write (the plan, the decisions file, the reports folder, the
// run directory, the worktree), not a placeholder: each must be ignored by git and hold nothing tracked, and no
// existing component may be a symlink. A path given with a trailing "/" is a directory; git is asked
// about the directory and about a child inside it, because a partial rule or a negation can ignore one
// and not the other. Writes nothing.
export function pathCheck(repo, paths) {
  requireRoot(repo);
  if (paths.length === 0) throw new CandidateError("no paths given");
  const results = [];
  for (const p of paths) {
    const dir = /[\\/]$/.test(p);
    const rel = relInRepo(repo, p);
    if (!rel || unsupportedPath(rel)) {
      results.push({ path: p, ok: false, problem: "not a supported path inside the repository" });
      continue;
    }
    const st = lstatOrNull(abs(repo, rel));
    const isDir = dir || Boolean(st?.isDirectory());
    // A symlinked component is refused before git is asked (git refuses paths beyond a symlink).
    let link = null;
    let cur = repo;
    for (const seg of rel.split("/")) {
      cur = join(cur, seg);
      if (lstatOrNull(cur)?.isSymbolicLink()) {
        link = seg;
        break;
      }
    }
    if (link) {
      results.push({ path: rel + (isDir ? "/" : ""), ok: false, problem: `${show(link)} is a symlink` });
      continue;
    }
    const probes = isDir ? [`${rel}/`, `${rel}/portolan-probe`] : [rel];
    const ignored = probes.every((q) => ignoredByGit(repo, q));
    const tracked = splitNul(git(repo, ["ls-files", "-z", "--", rel]).stdout).length;
    const problem = !ignored ? "not ignored by git" : tracked ? `${tracked} tracked file(s) under it` : null;
    results.push({ path: rel + (isDir ? "/" : ""), ok: !problem, ignored, tracked, ...(problem ? { problem } : {}) });
  }
  return { ok: results.every((r) => r.ok), paths: results };
}

// Creates the run directory plans/<task>/runs/<run-id>/ exclusively, with inputs/ and candidates/,
// and the task's flat reports folder plans/<task>/reports/ when it is missing (every run of the task
// shares it; nothing in it is removed or reused). Before anything is created, both actual paths must
// pass pathCheck. Missing parents are created; none may be a symlink. A collision stops.
export function reportsInit(repo, task) {
  if (!TASK.test(task)) throw new CandidateError(TASK_RULE);
  requireRoot(repo);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
  const runId = `${stamp}-${randomBytes(2).toString("hex")}`;
  const pc = pathCheck(repo, [`plans/${task}/reports/`, `plans/${task}/runs/${runId}/`, `plans/${task}/drafts/`]);
  const unsafe = pc.paths.find((p) => !p.ok);
  if (unsafe) throw new CandidateError(`${show(unsafe.path)} is not safe to write: ${unsafe.problem}`, 3);
  const dirOf = (segs) => {
    let cur = repo;
    for (const seg of segs) {
      cur = join(cur, seg);
      const st = lstatOrNull(cur);
      if (st?.isSymbolicLink()) throw new CandidateError(`${show(seg)} in the task folder path is a symlink`, 3);
      if (st && !st.isDirectory()) throw new CandidateError(`${show(seg)} in the task folder path is not a directory`, 3);
      if (!st) mkdirSync(cur);
    }
    return cur;
  };
  const reports = dirOf(["plans", task, "reports"]);
  const run = join(dirOf(["plans", task, "runs"]), runId);
  try {
    mkdirSync(run);
  } catch (e) {
    throw new CandidateError(`cannot create the run directory (${e.code})`, e.code === "EEXIST" ? 3 : 2);
  }
  for (const d of ["inputs", "candidates"]) mkdirSync(join(run, d));
  return { run, reports, runId };
}

// Report saves and their order (owner decision, 2026-12-23). report-save writes the report file
// first (exclusive, flushed), then appends `\n<run id or none>\t<UTC time>\t<sha256>\t<name>\n` to
// `reports/order.log` with one write to a file opened for appending. The order of the lines is the
// save order; no sequence number is stored. Every append starts with a newline, so an append cut
// short stays a line of its own (a "cut line"); header and empty lines are skipped wherever they are,
// since simultaneous first saves can each write the header. Nothing here repairs, edits or deletes
// the log or a report.
const ORDER_LOG = "order.log";
const ORDER_HEADER = "# portolan report order v1";
const RUN_ID = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/;
const ROLE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SUBJECT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REPORT_NAME = /^[0-9]{6}-[0-9]{4}-[a-z0-9][a-z0-9-]*\.md$/;
const LEDGER_NAME = /^[0-9]{6}-[0-9]{4}-lead-findings-r[0-9]+(?:-[0-9]+)?\.md$/;
const ISO_SHAPE = "0000-00-00T00:00:00.000Z";
const SYSTEM_FILES = new Set(["thumbs.db", "desktop.ini"]);
const kindOf = (name) => (LEDGER_NAME.test(name) ? "ledger" : "report");
const pad2 = (n) => String(n).padStart(2, "0");
// The time label of a report name, from this helper's local clock.
const localStamp = (d) => `${pad2(d.getFullYear() % 100)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
const isoPrefix = (f) => f.length <= ISO_SHAPE.length && [...f].every((c, i) => (ISO_SHAPE[i] === "0" ? c >= "0" && c <= "9" : c === ISO_SHAPE[i]));
// For each field of a log entry: whether it is complete and valid, and whether it could be the start
// of a valid field (what an append cut short can leave).
const FIELDS = [
  { full: (f) => f === "none" || RUN_ID.test(f), part: (f) => "none".startsWith(f) || /^[0-9]{0,8}(?:-[0-9]{0,6}(?:-[0-9a-f]{0,4})?)?$/.test(f) },
  { full: (f) => f.length === ISO_SHAPE.length && isoPrefix(f), part: isoPrefix },
  { full: (f) => /^[0-9a-f]{64}$/.test(f), part: (f) => /^[0-9a-f]{0,64}$/.test(f) },
  { full: (f) => REPORT_NAME.test(f), part: (f) => /^[0-9a-z.-]*$/.test(f) },
];

// "entry", "cut" (the start of an entry or of the header, left by an append cut short) or null
// (malformed).
function lineKind(line) {
  if (ORDER_HEADER.startsWith(line)) return "cut";
  const f = line.split("\t");
  if (f.length === FIELDS.length && f.every((x, i) => FIELDS[i].full(x))) return "entry";
  if (f.length <= FIELDS.length && f.slice(0, -1).every((x, i) => FIELDS[i].full(x)) && FIELDS[f.length - 1].part(f[f.length - 1])) return "cut";
  return null;
}

// Returns the real directory plans/<task>/<segs...>, or stops. No component may be a symlink or a
// file; with `create`, a missing last component is created (a simultaneous creation is fine).
function taskSubdir(repo, task, segs, create = false) {
  const rel = ["plans", task, ...segs];
  let cur = repo;
  for (let i = 0; i < rel.length; i++) {
    cur = join(cur, rel[i]);
    let st = lstatOrNull(cur);
    if (!st && create && i === rel.length - 1) {
      try {
        mkdirSync(cur);
      } catch (e) {
        if (e.code !== "EEXIST") throw new CandidateError(`cannot create ${show(rel.join("/"))} (${e.code})`, 2);
      }
      st = lstatOrNull(cur);
    }
    if (!st || st.isSymbolicLink() || !st.isDirectory()) throw new CandidateError(`${show(rel.slice(0, i + 1).join("/"))} is not an existing real directory`, 3);
  }
  return cur;
}

// Reads reports/order.log without writing: the entries in line order, the line numbers of cut lines,
// and the problems that make the log malformed (a line that is neither, or a name logged twice).
function readOrder(reports) {
  const r = { exists: false, entries: [], cut: [], problems: [] };
  const path = join(reports, ORDER_LOG);
  const st = lstatOrNull(path);
  if (!st) return r;
  r.exists = true;
  if (st.isSymbolicLink() || !st.isFile()) {
    r.problems.push(`${ORDER_LOG} is not a regular file`);
    return r;
  }
  const names = new Set();
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line === "" || line === ORDER_HEADER) return;
      const kind = lineKind(line);
      if (kind === "cut") r.cut.push(i + 1);
      else if (kind === null) r.problems.push(`${ORDER_LOG} line ${i + 1} is not a save entry`);
      else {
        const [run, at, sha, name] = line.split("\t");
        if (names.has(name)) r.problems.push(`${show(name)} is logged twice in ${ORDER_LOG}`);
        names.add(name);
        r.entries.push({ line: i + 1, run, at, sha256: sha, name });
      }
    });
  return r;
}

// Appends text with one write to a file opened for appending, then flushes it. A write cut short is
// not continued, so what it left stays one line of its own.
function appendOnce(path, text) {
  const buf = Buffer.from(text);
  const fd = openSync(path, "a");
  try {
    if (writeSync(fd, buf, 0, buf.length) !== buf.length) throw Object.assign(new Error("short write"), { code: "ESHORT" });
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

// Saves the draft plans/<task>/drafts/<file> as a new report in the task's reports folder: it creates
// the file under a name the helper picks, never overwriting one, writes and flushes it, then appends
// the save to order.log. It refuses only a malformed log among the folder's states, never prints the
// content and never deletes the draft. `run` is a run id that reports-init printed, or "none"
// outside a run (a ledger needs a run).
export function reportSave(repo, task, run, role, subject, from) {
  if (!TASK.test(task)) throw new CandidateError(TASK_RULE);
  if (run !== "none" && !RUN_ID.test(run)) throw new CandidateError("--run is a run id that reports-init printed, or none outside a run");
  if (!ROLE.test(role) || role.length > 32) throw new CandidateError("--role is a short kebab-case role, such as code-reviewer");
  if (!SUBJECT.test(subject) || subject.length > 64) throw new CandidateError("--subject is a short kebab-case subject, such as r1-fixes or a tree's first 12 characters");
  const ledger = role === "lead" && /^findings-r[0-9]+$/.test(subject);
  if (!ledger && `-${role}-${subject}-`.includes("-lead-findings-")) throw new CandidateError("a ledger is role lead with subject findings-r<N>");
  if (ledger && run === "none") throw new CandidateError("a ledger is saved only inside a run");
  requireRoot(repo);
  const draft = relInRepo(repo, from);
  if (!draft || posix.dirname(draft) !== `plans/${task}/drafts` || unsupportedPath(draft)) throw new CandidateError(`--from is a draft file directly in plans/${task}/drafts/`);
  const pc = pathCheck(repo, [`plans/${task}/reports/`, draft]);
  const unsafe = pc.paths.find((p) => !p.ok);
  if (unsafe) return { ok: false, problems: [`${show(unsafe.path)} is not safe to use: ${unsafe.problem}`] };
  const dst = lstatOrNull(abs(repo, draft));
  if (!dst || !dst.isFile()) return { ok: false, problems: ["the draft is not a regular file"] };
  if (run !== "none") taskSubdir(repo, task, ["runs", run]);
  const reports = taskSubdir(repo, task, ["reports"], true);
  const order = readOrder(reports);
  if (order.problems.length) return { ok: false, problems: order.problems };
  const logged = new Set(order.entries.map((e) => e.name));
  const data = readFileSync(abs(repo, draft));
  const sha = sha256(data);
  const stamp = localStamp(new Date());
  let name = null;
  for (let k = 1; k <= 999 && !name; k++) {
    const n = `${stamp}-${role}-${subject}${k > 1 ? `-${k}` : ""}.md`;
    if (logged.has(n)) continue;
    let fd;
    try {
      fd = openSync(join(reports, n), "wx");
    } catch (e) {
      if (e.code === "EEXIST") continue;
      throw new CandidateError(`cannot create the report (${e.code}); nothing was saved`, 2);
    }
    name = n;
    try {
      let off = 0;
      while (off < data.length) off += writeSync(fd, data, off, data.length - off);
      fsyncSync(fd);
    } catch (e) {
      throw new CandidateError(`${show(n)} was created but not completely written (${e.code}); it is not in ${ORDER_LOG}, so the save-order check stops on it`, 2);
    } finally {
      closeSync(fd);
    }
  }
  if (!name) return { ok: false, problems: ["no free name for this role and subject in this minute"] };
  const at = new Date().toISOString();
  const entry = `\n${run}\t${at}\t${sha}\t${name}\n`;
  try {
    appendOnce(join(reports, ORDER_LOG), order.exists ? entry : `${ORDER_HEADER}\n${entry}`);
  } catch (e) {
    throw new CandidateError(`${show(name)} was written but its save was not logged (${e.code}); the save-order check stops on it`, 2);
  }
  return { ok: true, run, name, sha256: sha, at };
}

// Why a file in the reports folder that is not in the log cannot be a report, or null when it may
// be one (any .md file, in any letter case, that is not a dotfile).
function strayReason(name, st) {
  if (name.startsWith(".")) return "dotfile";
  if (SYSTEM_FILES.has(name.toLowerCase())) return "system file";
  if (st && !st.isSymbolicLink() && st.isDirectory()) return "directory";
  if (!name.toLowerCase().endsWith(".md")) return "not markdown";
  return null;
}

// Checks the task's reports folder against its save order and lists what a gates-only re-entry
// anchored on ledger `anchor` of run `anchorRun` reads: every other logged file, in line order
// (`read`). Not ok (exit 3) on a malformed log, a logged file missing or changed, a .md file not in
// the log (a save cut off before its line, possibly truncated, or a file written by hand), an anchor
// not in the log or saved by another run, or a ledger of the anchor's run saved after it. Cut lines
// (`cut`) are listed, not a stop: the file of a cut line is written before the line starts, so while
// no unlogged .md file exists, a cut line refers to no file present. Proven-harmless strays are
// ignored and listed (`ignored`). Writes nothing.
export function carryList(repo, task, anchorRun, anchor) {
  if (!TASK.test(task)) throw new CandidateError(TASK_RULE);
  if (!RUN_ID.test(anchorRun)) throw new CandidateError("--anchor-run is the run id of the record's run directory");
  if (!LEDGER_NAME.test(anchor)) throw new CandidateError("--anchor is a ledger name, YYMMDD-HHMM-lead-findings-r<N>.md");
  requireRoot(repo);
  const reports = taskSubdir(repo, task, ["reports"]);
  // List the folder before reading the log: a save that finishes between the two then has its line
  // in the log, so it cannot look unlogged.
  const listing = readdirSync(reports).sort(byBytes);
  const order = readOrder(reports);
  const problems = [...order.problems];
  const logged = new Map(order.entries.map((e) => [e.name, e]));
  const ignored = [];
  for (const name of listing) {
    if (name === ORDER_LOG || name === "step-log.md" || logged.has(name)) continue;
    const reason = strayReason(name, lstatOrNull(join(reports, name)));
    if (reason) ignored.push({ name, reason });
    else problems.push(`${show(name)} is not in ${ORDER_LOG}: a save cut off before its log line, or a file written without the helper; it may be incomplete`);
  }
  for (const e of order.entries) {
    const p = join(reports, e.name);
    const st = lstatOrNull(p);
    if (!st || st.isSymbolicLink() || !st.isFile()) problems.push(`${show(e.name)} is in ${ORDER_LOG} but missing or not a regular file`);
    else if (sha256(readFileSync(p)) !== e.sha256) problems.push(`${show(e.name)} changed after it was saved`);
  }
  const a = logged.get(anchor);
  if (!a) problems.push(`the anchor ${show(anchor)} is not in ${ORDER_LOG}, so what was saved after it cannot be told`);
  else if (a.run !== anchorRun) problems.push(`the anchor ${show(anchor)} was saved by run ${a.run}, not ${anchorRun}`);
  else if (order.entries.some((e) => e.line > a.line && e.run === a.run && kindOf(e.name) === "ledger")) problems.push("a ledger of the anchor's run was saved after the anchor");
  if (problems.length) return { ok: false, problems, cut: order.cut, ignored };
  const lastLedger = new Map();
  for (const e of order.entries) if (kindOf(e.name) === "ledger") lastLedger.set(e.run, e.name);
  const item = (e) => ({ run: e.run, name: e.name, kind: kindOf(e.name), ...(kindOf(e.name) === "ledger" ? { current: lastLedger.get(e.run) === e.name } : {}) });
  return { ok: true, anchor: { run: a.run, name: a.name }, read: order.entries.filter((e) => e !== a).map(item), cut: order.cut, ignored };
}

const IGNORE_COMMENT = "# Portolan: local plans, reports and worktrees";
const IGNORE_LINES = [
  { line: "/.portolan/", probe: ".portolan/worktrees/probe/" },
  { line: "/plans/", probe: "plans/probe/plan.md" },
];

// The identity of the root .gitignore: "absent", "symlink", "other", or the sha256 of its bytes.
export function gitignoreId(repo) {
  const path = join(repo, ".gitignore");
  const st = lstatOrNull(path);
  if (!st) return "absent";
  if (st.isSymbolicLink()) return "symlink";
  return st.isFile() ? sha256(readFileSync(path)) : "other";
}

// Which ignore lines are missing (checked with probe paths; the actual paths are checked later with
// pathCheck), what is already tracked under .portolan/ and plans/, and the identity of the root
// .gitignore and whether it has local changes. Writes nothing.
export function ignoreCheck(repo) {
  requireRoot(repo);
  const missing = IGNORE_LINES.filter((e) => !ignoredByGit(repo, e.probe)).map((e) => e.line);
  const tracked = {
    portolan: splitNul(git(repo, ["ls-files", "-z", "--", ".portolan"]).stdout).length,
    plans: splitNul(git(repo, ["ls-files", "-z", "--", "plans"]).stdout).length,
  };
  const id = gitignoreId(repo);
  const gitignore = id === "absent" || id === "symlink" || id === "other" ? id : "file";
  const gitignoreDirty = splitNul(git(repo, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", ".gitignore"]).stdout).length > 0;
  return { ok: missing.length === 0 && tracked.portolan === 0 && tracked.plans === 0, missing, tracked, gitignore, gitignoreId: id, gitignoreDirty };
}

// Appends exactly the confirmed missing lines to the root .gitignore (creating it if absent), under
// one comment line, IGNORE_COMMENT, that the owner is shown with them. The owner confirmed a line
// set and the file's identity at that moment; if either differs now, nothing is written and the
// owner must reconfirm. A line that Git Bash path conversion rewrote (MSYS turns "/plans/" into a
// Windows path such as "C:/Program Files/Git/plans/") cannot run and is refused before anything
// else. Existing content, including local changes, is kept, and the file's line endings are
// followed. Nothing is written while anything is tracked under .portolan/ or plans/. Never commits.
// A partial result is reported as a stop.
export function ignoreAdd(repo, lines, expectId) {
  const converted = lines.find((l) => /^[A-Za-z]:|:[\\/]|\\/.test(l));
  if (converted !== undefined) throw new CandidateError(`the line ${show(converted)} looks converted to a Windows path by Git Bash; run the helper with MSYS_NO_PATHCONV=1 in Git Bash`);
  const before = ignoreCheck(repo);
  if (before.tracked.portolan || before.tracked.plans) throw new CandidateError("files are tracked under .portolan/ or plans/; ignoring does not untrack them; resolve this with the owner first", 3);
  const want = [...new Set(lines)].sort().join("\n");
  if (want !== [...before.missing].sort().join("\n")) throw new CandidateError(`the missing lines are now [${before.missing.join(", ")}], not the confirmed [${lines.join(", ")}]; reconfirm with the owner`, 3);
  if (before.gitignoreId !== expectId) throw new CandidateError("the root .gitignore changed since the owner confirmed it; reconfirm with the owner", 3);
  if (before.missing.length === 0) return { added: [], created: false, eol: null, before: expectId, after: expectId, dirtyBefore: before.gitignoreDirty };
  if (before.gitignore === "symlink" || before.gitignore === "other") throw new CandidateError("the root .gitignore is not a regular file", 3);
  const path = join(repo, ".gitignore");
  const current = before.gitignore === "file" ? readFileSync(path) : Buffer.alloc(0);
  const eol = current.includes("\r\n") ? "\r\n" : "\n";
  const lead = current.length && current[current.length - 1] !== 0x0a ? eol : "";
  appendFileSync(path, [lead, IGNORE_COMMENT, eol, ...before.missing.flatMap((l) => [l, eol])].join(""));
  const after = ignoreCheck(repo);
  if (after.missing.length) throw new CandidateError(`partial edit: added [${before.missing.join(", ")}] but git still does not ignore [${after.missing.join(", ")}]; the .gitignore now differs from what the owner confirmed`, 3);
  return { added: before.missing, created: before.gitignore === "absent", eol: eol === "\r\n" ? "crlf" : "lf", before: expectId, after: after.gitignoreId, dirtyBefore: before.gitignoreDirty };
}

// Read-only setup checks before the owner confirms anything.
export function setupCheck(repo, task, branch, baseRef) {
  const problems = [];
  if (!TASK.test(task)) problems.push(TASK_RULE);
  requireRoot(repo);
  const [gitDir, common] = out(git(repo, ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"])).trim().split("\n");
  if (resolve(gitDir) !== resolve(common)) problems.push("this checkout is a linked worktree; run cook from the main checkout");
  const hasCommits = resolveCommit(repo, "HEAD") !== null;
  if (!hasCommits) problems.push("the repository has no commits: worktree setup NOT RUN");
  const base = hasCommits ? resolveCommit(repo, baseRef) : null;
  if (hasCommits && !base) problems.push("the base does not resolve to a commit");
  let branchExists = null;
  if (!validBranch(repo, branch)) {
    problems.push("the branch name is not valid");
  } else {
    branchExists = git(repo, ["rev-parse", "--verify", "--quiet", "--end-of-options", `refs/heads/${branch}`], [0, 1]).status === 0;
    if (branchExists) problems.push("the branch already exists");
  }
  for (const rel of [".portolan", ".portolan/worktrees", "plans"]) {
    if (lstatOrNull(abs(repo, rel))?.isSymbolicLink()) problems.push(`${rel} is a symlink`);
  }
  const worktreePath = abs(repo, `.portolan/worktrees/${task}`);
  if (lstatOrNull(worktreePath)) problems.push("the worktree directory already exists");
  const norm = (p) => (WINDOWS ? resolve(p).toLowerCase() : resolve(p));
  // Line-based porcelain (git before 2.36 has no -z here); cook's worktree path has no newline.
  const registered = out(git(repo, ["worktree", "list", "--porcelain"]))
    .split("\n")
    .filter((l) => l.startsWith("worktree "))
    .some((l) => norm(l.slice("worktree ".length)) === norm(worktreePath));
  if (registered) problems.push("a worktree is already registered at that path");
  return { ok: problems.length === 0, problems, hasCommits, base, branchExists, worktreePath, reports: abs(repo, `plans/${task}/reports`), runsParent: abs(repo, `plans/${task}/runs`), ignore: ignoreCheck(repo) };
}

// The index audit: cook expects HEAD at the base and nothing staged.
function indexAudit(worktree, baseSha) {
  const head = resolveCommit(worktree, "HEAD");
  const staged = parseNameStatus(git(worktree, ["diff-index", "--cached", "--no-renames", "--name-status", "-z", baseSha, "--"]).stdout);
  return { head, headIsBase: head === baseSha, indexClean: head === baseSha && staged.length === 0, staged };
}

// Records the final view of the worktree as a tree, with approved input paths reset to the base.
function writeCandidateTree(worktree, baseSha, exclusions, index) {
  const opts = { index };
  git(worktree, ["read-tree", baseSha], [0], opts);
  git(worktree, ["add", "-A"], [0], opts);
  let excluded = [];
  if (exclusions.length) {
    excluded = parseNameStatus(git(worktree, ["diff-index", "--cached", "--no-renames", "--name-status", "-z", baseSha, "--", ...exclusions], [0], opts).stdout);
    git(worktree, ["reset", "-q", baseSha, "--", ...exclusions], [0], opts);
  }
  return { tree: out(git(worktree, ["write-tree"], [0], opts)).trim(), excluded };
}

// The changed files between base and tree, checked against the supported path subset, plus a check
// of the target of every changed symlink. Symlinks the candidate leaves as they are in the base are
// not checked: they are not part of the change.
function describeTree(dir, baseSha, tree) {
  const parts = splitNul(git(dir, ["diff-tree", "-r", "-z", "--raw", "--no-abbrev", "--no-renames", baseSha, tree, "--"]).stdout);
  const files = [];
  for (let i = 0; i < parts.length; i += 2) {
    const m = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])/.exec(parts[i].toString("latin1"));
    if (!m || parts[i + 1] === undefined) throw new CandidateError("unexpected git output");
    const path = decodePath(parts[i + 1]);
    const why = unsupportedPath(path);
    if (why) throw new CandidateError(`unsupported path ${show(path)}: ${why}`);
    const [, oldMode, newMode, , newOid, letter] = m;
    if (oldMode === "160000" || newMode === "160000") throw new CandidateError(`unsupported path ${show(path)}: a submodule or embedded repository (cook does not review nested repositories)`);
    if (newMode !== NO_MODE && !FILE_MODES.has(newMode)) throw new CandidateError(`unsupported path ${show(path)}: mode ${newMode}`);
    if (!STATUS[letter]) throw new CandidateError(`unsupported change status ${letter} for ${show(path)}`);
    files.push({ status: STATUS[letter], path, oldMode, newMode, blob: newMode === NO_MODE ? null : newOid });
  }
  for (const f of files.filter((x) => x.newMode === "120000")) {
    const target = decodePath(git(dir, ["cat-file", "blob", f.blob]).stdout);
    const joined = posix.normalize(posix.join(posix.dirname(f.path), target));
    if (target.startsWith("/") || target.includes("\\") || /^[A-Za-z]:/.test(target) || joined === ".." || joined.startsWith("../") || joined.split("/")[0].toLowerCase() === ".git") {
      throw new CandidateError(`unsupported path ${show(f.path)}: a symlink whose target resolves outside the worktree (reviewers must not follow it)`);
    }
  }
  return files.sort(byPath);
}

const listLine = (f) => `${f.status}\t${f.newMode === NO_MODE ? f.oldMode : f.newMode}\t${/[\t\n\r"\\]/.test(f.path) ? show(f.path) : f.path}`;

function renderEvidence(dir, baseSha, tree, files) {
  const filesTxt = Buffer.from(files.map(listLine).join("\n") + (files.length ? "\n" : ""));
  const patch = git(dir, ["diff", "--binary", "--no-ext-diff", "--no-textconv", "--no-renames", "--full-index", "--no-color", "-U3", "--inter-hunk-context=0", "--diff-algorithm=myers", "--indent-heuristic", "-O/dev/null", "--src-prefix=a/", "--dst-prefix=b/", baseSha, tree, "--"]).stdout;
  return { filesTxt, patch };
}

function ignoredList(worktree) {
  return splitNul(git(worktree, ["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"]).stdout)
    .map((b) => b.toString("utf8"))
    .sort(byBytes);
}

function collectCandidate(worktree, base, exclusions, tmpDir) {
  requireRoot(worktree);
  const baseSha = resolveCommit(worktree, base);
  if (!baseSha) throw new CandidateError("the base does not resolve to a commit");
  const audit = indexAudit(worktree, baseSha);
  const { tree, excluded } = writeCandidateTree(worktree, baseSha, exclusions, join(resolve(tmpDir), "index"));
  rmSync(join(tmpDir, "index"), { force: true });
  return { base: baseSha, tree, ...audit, excluded, files: describeTree(worktree, baseSha, tree) };
}

// The evidence id binds base, tree, input set and the two evidence hashes.
const evidenceIdOf = (base, tree, inputSet, patch, files) => sha256(Buffer.from(JSON.stringify({ base, tree, inputSet, patch, files }))).slice(0, 16);

// Writes candidate.json (informational), files.txt and candidate.patch, all read-only, into a fresh
// directory, and prints the expected identity C for the lead to keep.
export function buildCandidate(worktree, base, manifestPath, expectSet, outDir) {
  const manifest = manifestPath ? loadManifest(manifestPath, expectSet) : null;
  return atomicDir(outDir, (tmp) => {
    const cand = collectCandidate(worktree, base, manifest ? manifest.inputs.map((i) => i.path) : [], tmp);
    const { filesTxt, patch } = renderEvidence(worktree, cand.base, cand.tree, cand.files);
    const inputSet = manifest ? manifest.setId : null;
    const C = { base: cand.base, tree: cand.tree, evidence: null, patch: sha256(patch), files: sha256(filesTxt) };
    C.evidence = evidenceIdOf(C.base, C.tree, inputSet, C.patch, C.files);
    const record = { version: 3, ...cand, inputSet, C, ignoredNotInIdentity: ignoredList(worktree) };
    writeReadOnly(join(tmp, "files.txt"), filesTxt);
    writeReadOnly(join(tmp, "candidate.patch"), patch);
    writeReadOnly(join(tmp, "candidate.json"), `${JSON.stringify(record, null, 2)}\n`);
    return {
      C,
      id: `${C.tree.slice(0, 12)}/${C.evidence}`,
      files: cand.files.length,
      inputSet,
      indexClean: cand.indexClean,
      headIsBase: cand.headIsBase,
      staged: cand.staged,
      excluded: cand.excluded,
      ignoredNotInIdentity: record.ignoredNotInIdentity,
      out: outDir,
    };
  });
}

// Checks the expected identity C that the lead holds (passed as arguments, never read from
// candidate.json): the evidence id follows from C and the input set; the file list and patch
// recomputed from (base, tree) have C's hashes; the evidence files on disk have C's hashes; and the
// worktree now gives C's tree with a clean index and unchanged inputs.
export function checkCandidate(worktree, manifestPath, expectSet, dir, C) {
  for (const [k, re] of [["base", OID], ["tree", OID], ["patch", /^[0-9a-f]{64}$/], ["files", /^[0-9a-f]{64}$/], ["evidence", /^[0-9a-f]{16}$/]]) {
    if (!re.test(C[k] ?? "")) throw new CandidateError(`the expected identity needs a valid --${k === "patch" || k === "files" ? `${k}-sha256` : k}`);
  }
  const manifest = manifestPath ? loadManifest(manifestPath, expectSet) : null;
  const inputSet = manifest ? manifest.setId : null;
  if (resolveCommit(worktree, C.base) !== C.base) throw new CandidateError("the expected base is not a commit in this repository");
  const problems = [];
  if (evidenceIdOf(C.base, C.tree, inputSet, C.patch, C.files) !== C.evidence) problems.push("the evidence id does not follow from the expected identity and the input set");
  const files = describeTree(worktree, C.base, C.tree);
  const recomputed = renderEvidence(worktree, C.base, C.tree, files);
  if (sha256(recomputed.filesTxt) !== C.files) problems.push("files.txt: the expected hash does not match the tree");
  if (sha256(recomputed.patch) !== C.patch) problems.push("candidate.patch: the expected hash does not match the tree");
  for (const [name, want] of [["files.txt", C.files], ["candidate.patch", C.patch]]) {
    let disk;
    try {
      disk = readFileSync(join(dir, name));
    } catch (e) {
      throw new CandidateError(`cannot read the evidence file ${name} (${e.code})`);
    }
    if (sha256(disk) !== want) problems.push(`${name}: the file on disk is not the expected evidence`);
  }
  const tmp = mkdtempSync(join(dirname(resolve(dir)), ".check-"));
  let now;
  try {
    now = collectCandidate(worktree, C.base, manifest ? manifest.inputs.map((i) => i.path) : [], tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const key = (f) => `${f.status}\0${f.newMode}\0${f.blob}`;
  const before = new Map(files.map((f) => [f.path, key(f)]));
  const after = new Map(now.files.map((f) => [f.path, key(f)]));
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((p) => before.get(p) !== after.get(p)).sort(byBytes);
  return {
    same: now.tree === C.tree,
    expected: C.tree,
    actual: now.tree,
    changed,
    evidenceOk: problems.length === 0,
    problems,
    indexClean: now.indexClean,
    staged: now.staged,
    excluded: now.excluded,
    ignoredNow: ignoredList(worktree),
  };
}

// Lists the paths whose content, mode or presence differs between a tree or commit (`since`) and the
// worktree's candidate view now, built as `build` builds it (approved inputs reset to the base). Cook
// takes a view before a parallel group of builders and compares after it, to see every path the group
// changed. Like build, it writes unreferenced git objects and runs clean filters; it writes no file in
// the repository and changes no ref and no real index. The temporary index lives in the system's
// temporary directory and is removed.
export function changedSince(worktree, base, manifestPath, expectSet, since) {
  const manifest = loadManifest(manifestPath, expectSet);
  requireRoot(worktree);
  const r = git(worktree, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${since}^{tree}`], [0, 1, 128]);
  const sinceTree = r.status === 0 ? out(r).trim() : "";
  if (!OID.test(sinceTree)) throw new CandidateError("--since does not resolve to a tree");
  const tmp = mkdtempSync(join(tmpdir(), "portolan-changed-"));
  let now;
  try {
    now = collectCandidate(worktree, base, manifest.inputs.map((i) => i.path), tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const changed = now.tree === sinceTree ? [] : parseNameStatus(git(worktree, ["diff-tree", "-r", "-z", "--no-renames", "--name-status", sinceTree, now.tree, "--"]).stdout);
  return { since: sinceTree, tree: now.tree, changed, indexClean: now.indexClean, staged: now.staged, excluded: now.excluded };
}

// Content digest of a status entry: a file's sha256, a symlink's target, or a marker.
function entryDigest(path) {
  const st = lstatOrNull(path);
  if (!st) return "absent";
  if (st.isSymbolicLink()) return `link:${sha256(Buffer.from(readlinkSync(path)))}`;
  if (st.isDirectory()) return "directory";
  return st.isFile() ? sha256(readFileSync(path)) : "other";
}

const h32 = (buf) => sha256(buf).slice(0, 32);

// The tripwire of the main checkout, as a token the lead keeps in its own state: the HEAD commit, the
// symbolic HEAD (the branch ref, or detached), a hash of the logical `git ls-files --stage` entries,
// the status entries, a hash of every changed or untracked file's content, and the identity of the
// root .gitignore (kept apart so that the one authorized setup edit can be allowed exactly). Entries
// under the given skip paths (the current worktree and run directory) are left out. The setup
// scope also leaves out untracked entries under .portolan/ and plans/, because the authorized ignore
// edit hides exactly those; it is used only for the snapshot before setup and the check right after
// it, and its tokens start with "t1s" so the two scopes cannot be mixed. It reads the
// main checkout only and writes nothing. It is a tripwire, not enforcement: it does not see ignored
// files, `.portolan/` or `plans/`, changes made and reverted between two checks,
// sibling worktrees, ref changes other than HEAD, other sessions, or some submodule internals.
export function tripwireState(repo, skipPaths = [], setup = false) {
  requireRoot(repo);
  const skips = skipPaths.map((p) => relInRepo(repo, p)).filter(Boolean).map((p) => p.replace(/\/?$/, "/"));
  const skip = (e) => e.path === ".gitignore" || skips.some((s) => e.path.startsWith(s)) || (setup && e.xy === "??" && /^(\.portolan|plans)\//.test(e.path));
  const entries = splitNul(git(repo, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--ignored=no"]).stdout)
    .map((e) => ({ raw: e, xy: e.subarray(0, 2).toString("latin1"), path: decodePath(e.subarray(3)) }))
    .filter((e) => !skip(e));
  const sym = git(repo, ["symbolic-ref", "-q", "HEAD"], [0, 1]);
  const gi = gitignoreId(repo);
  const parts = {
    head: resolveCommit(repo, "HEAD") ?? "none",
    branch: h32(Buffer.from(sym.status === 0 ? out(sym).trim() : "detached")),
    index: h32(git(repo, ["ls-files", "--stage", "-z"]).stdout),
    status: h32(Buffer.concat(entries.flatMap((e) => [e.raw, Buffer.from([0])]))),
    files: h32(Buffer.from(entries.map((e) => `${e.xy} ${entryDigest(abs(repo, e.path))} ${e.path}`).join("\0"))),
    gitignore: gitignoreToken(gi),
  };
  return { token: `${setup ? "t1s" : "t1"}.${TRIP.map((k) => parts[k]).join(".")}`, scope: setup ? "setup" : "run", ...parts, entries: entries.length };
}

const TRIP = ["head", "branch", "index", "status", "files", "gitignore"];
const gitignoreToken = (id) => (/^[0-9a-f]{64}$/.test(id) ? id.slice(0, 32) : id);

// Compares a token with the main checkout now. `gitignore`, when given, is the authorized identity of
// the root .gitignore after the setup edit, and replaces the token's .gitignore part.
export function compareTripwire(token, now, gitignore = null) {
  const parts = typeof token === "string" ? token.split(".") : [];
  const prefix = now.scope === "setup" ? "t1s" : "t1";
  if (parts.length !== TRIP.length + 1 || parts[0] !== prefix) throw new CandidateError(`the tripwire token is not a ${prefix} token (scope ${now.scope})`);
  const saved = Object.fromEntries(TRIP.map((k, i) => [k, parts[i + 1]]));
  if (gitignore !== null) saved.gitignore = gitignoreToken(gitignore);
  const changed = TRIP.filter((k) => saved[k] !== now[k]);
  return { same: changed.length === 0, changed };
}

// Git state files that mean a merge, cherry-pick, revert or rebase is in progress.
const IN_PROGRESS = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"];

// Differences between the real index and a tree, as sorted { status, path } entries.
function indexDiff(worktree, tree) {
  return parseNameStatus(git(worktree, ["diff-index", "--cached", "--no-renames", "--name-status", "-z", tree, "--"]).stdout);
}

// Checks the real index of a worktree, and then a new commit, against a pinned change (base B, tree
// T) on branch BR: a reviewed cook candidate for the git skill's commit from a handoff (D14), or the
// index tree the owner approved for another commit. `expect` is the stage:
//   base       HEAD is B on BR and nothing is staged (the index tree is B's tree);
//   candidate  HEAD is B on BR and the full tree of the index (`git write-tree`) is T;
//   commit     HEAD on BR is a new commit whose only parent is B, whose tree is T, and the index is T.
// Every stage also needs no unmerged entries and no merge, cherry-pick, revert or rebase in progress.
// The real index is used: an inherited GIT_INDEX_FILE is dropped (gitEnv). This is not a read-only
// check: `write-tree` writes tree objects into the object store (it changes no ref and no index
// entry). An empty change (T is B's tree) is a stop: there is nothing to commit. Every result lists
// the changes from B to T (`changes`, JSON-escaped, so odd names display safely) and the sha256 of
// their NUL-terminated path list (`pathsSha256`), which is deterministic for (B, T). With `pathsOut`,
// a passing check also writes that list, deletions included and sorted by bytes, to a new read-only
// file for literal staging with `git --literal-pathspecs add --pathspec-from-file=<file>
// --pathspec-file-nul`. The file must lie directly in `reports` (the run directory, an
// existing real directory, not a symlink, outside the worktree by its real path), must not exist yet,
// and is created exclusively and made read-only (if that fails, it is removed and the result is NOT RUN); the list comes from B and T, never from the display-oriented files.txt.
export function stagedCheck(worktree, base, tree, branch, expect, pathsOut = null, reports = null) {
  if (!["base", "candidate", "commit"].includes(expect)) throw new CandidateError("--expect is base, candidate or commit");
  if (!OID.test(base ?? "")) throw new CandidateError("--base needs a full commit id");
  if (!OID.test(tree ?? "")) throw new CandidateError("--tree needs a full tree id");
  if (pathsOut !== null && !isAbsolute(pathsOut)) throw new CandidateError("--paths-out needs an absolute path");
  if (pathsOut !== null && (reports === null || !isAbsolute(reports))) throw new CandidateError("--paths-out needs --reports, the absolute path of the run directory");
  requireRoot(worktree);
  if (pathsOut !== null) {
    if (relInRepo(worktree, reports) !== null || relInRepo(worktree, pathsOut) !== null) throw new CandidateError("--paths-out and --reports must be outside the worktree");
    const st = lstatOrNull(reports);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) throw new CandidateError("--reports must be an existing real directory, not a symlink");
    // The lexical check above misses an ancestor that is a symlink or junction into the worktree, so
    // compare the real paths too.
    const fold = (p) => (WINDOWS ? p.toLowerCase() : p);
    const realW = fold(realpathSync(worktree));
    const realReports = fold(realpathSync(reports));
    if (realReports === realW || relInRepo(realW, realReports) !== null) throw new CandidateError("--paths-out and --reports must be outside the worktree");
    const same = (a, b) => fold(resolve(a)) === fold(resolve(b));
    if (!same(dirname(resolve(pathsOut)), reports)) throw new CandidateError("--paths-out must be a file directly in --reports");
  }
  if (!validBranch(worktree, branch)) throw new CandidateError("the branch name is not valid");
  if (resolveCommit(worktree, base) !== base) throw new CandidateError("the base is not a commit in this repository");
  if (out(git(worktree, ["cat-file", "-t", tree], [0, 1, 128])).trim() !== "tree") throw new CandidateError("the tree is not a tree object in this repository");
  const files = describeTree(worktree, base, tree);
  if (files.length === 0) throw new CandidateError("the candidate is empty (its tree is the base tree): nothing to stage or commit", 3);
  const inCandidate = new Set(files.map((f) => f.path));
  const problems = [];
  const sym = git(worktree, ["symbolic-ref", "-q", "HEAD"], [0, 1]);
  const headRef = sym.status === 0 ? out(sym).trim() : null;
  if (headRef !== `refs/heads/${branch}`) problems.push(`HEAD is not on the branch ${branch}`);
  const head = resolveCommit(worktree, "HEAD");
  const inProgress = IN_PROGRESS.filter((name) => lstatOrNull(out(git(worktree, ["rev-parse", "--path-format=absolute", "--git-path", name])).trim()) !== null);
  if (inProgress.length) problems.push(`an operation is in progress (${inProgress.join(", ")})`);
  const baseTree = out(git(worktree, ["rev-parse", `${base}^{tree}`])).trim();
  let commit = null;
  if (expect === "commit") {
    if (head === null || head === base) {
      problems.push("HEAD is still the base: there is no new commit");
    } else {
      const parents = out(git(worktree, ["rev-list", "--parents", "-n", "1", head])).trim().split(" ").slice(1);
      const commitTree = out(git(worktree, ["rev-parse", `${head}^{tree}`])).trim();
      const changed = commitTree === tree ? [] : parseNameStatus(git(worktree, ["diff-tree", "-r", "-z", "--no-renames", "--name-status", tree, commitTree, "--"]).stdout);
      commit = { sha: head, parents, tree: commitTree, changed };
      if (parents.length !== 1 || parents[0] !== base) problems.push("the commit's parent is not the base (exactly one parent, the base, is expected)");
      if (commitTree !== tree) problems.push("the commit's tree is not the candidate tree");
    }
  } else if (head !== base) {
    problems.push("HEAD is not the base");
  }
  const want = expect === "base" ? baseTree : tree;
  const unmerged = splitNul(git(worktree, ["ls-files", "-u", "-z"]).stdout).length;
  let indexTree = null;
  let differs = [];
  if (unmerged) {
    problems.push("the index has unmerged entries");
  } else {
    indexTree = out(git(worktree, ["write-tree"])).trim();
    if (indexTree !== want) {
      differs = indexDiff(worktree, want);
      problems.push(expect === "base" ? "something is staged: the index is not the base tree" : "the index is not the candidate tree");
    }
  }
  const ok = problems.length === 0;
  const data = Buffer.concat(files.flatMap((f) => [Buffer.from(f.path), Buffer.from([0])]));
  let pathsFile = null;
  if (ok && pathsOut !== null) {
    try {
      writeFileSync(pathsOut, data, { flag: "wx" });
    } catch (e) {
      throw new CandidateError(`cannot write the path list (${e.code})`, e.code === "EEXIST" ? 3 : 2);
    }
    try {
      chmodSync(pathsOut, 0o444);
    } catch (e) {
      try {
        rmSync(pathsOut, { force: true });
      } catch {
        // Best effort: the error below says the list is unusable either way.
      }
      throw new CandidateError(`cannot make the path list read-only (${e.code}); the list was removed`);
    }
    pathsFile = { path: pathsOut, count: files.length, sha256: sha256(data) };
  }
  return {
    ok,
    expect,
    problems,
    head,
    headRef,
    base,
    tree,
    baseTree,
    indexTree,
    paths: files.length,
    deletions: files.filter((f) => f.status === "deleted").length,
    pathsSha256: sha256(data),
    changes: files.map((f) => ({ status: f.status, mode: f.newMode === NO_MODE ? f.oldMode : f.newMode, path: f.path })),
    staged: expect === "base" ? differs : [],
    extra: expect === "base" ? [] : differs.filter((d) => !inCandidate.has(d.path)),
    mismatched: expect === "base" ? [] : differs.filter((d) => inCandidate.has(d.path)),
    commit,
    pathsFile,
  };
}

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = {};
  const paths = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--") {
      paths.push(...rest.slice(i + 1));
      break;
    }
    if (!a.startsWith("--") || rest[i + 1] === undefined) throw new CandidateError(`bad argument ${show(a)}`);
    opts[a.slice(2)] = rest[i + 1];
    i++;
  }
  return { cmd, opts, paths };
}

export function run(argv) {
  const { cmd, opts, paths } = parseArgs(argv);
  const need = (k) => {
    if (opts[k] === undefined) throw new CandidateError(`missing --${k}`);
    return opts[k];
  };
  switch (cmd) {
    case "setup-check": {
      const r = setupCheck(need("repo"), need("task"), need("branch"), opts.base ?? "HEAD");
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "pin-inputs":
      return { result: pinInputs(need("repo"), need("base"), need("branch"), paths), code: 0 };
    case "ignore-check": {
      const r = ignoreCheck(need("repo"));
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "ignore-add": {
      const lines = need("lines");
      return { result: ignoreAdd(need("repo"), lines === "none" ? [] : lines.split(","), need("expect-gitignore")), code: 0 };
    }
    case "path-check": {
      const r = pathCheck(need("repo"), paths);
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "reports-init":
      return { result: reportsInit(need("repo"), need("task")), code: 0 };
    case "report-save": {
      const r = reportSave(need("repo"), need("task"), need("run"), need("role"), need("subject"), need("from"));
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "carry-list": {
      const r = carryList(need("repo"), need("task"), need("anchor-run"), need("anchor"));
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "copy-inputs":
      return { result: copyInputs(need("repo"), need("base"), need("branch"), need("reports"), need("expect-set"), paths), code: 0 };
    case "verify-inputs": {
      const r = verifyInputs(need("manifest"), need("expect-set"), need("repo"), need("worktree"));
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "build":
      return { result: buildCandidate(need("worktree"), need("base"), opts.manifest, opts["expect-set"], need("out")), code: 0 };
    case "check": {
      const C = { base: need("base"), tree: need("tree"), evidence: need("evidence"), patch: need("patch-sha256"), files: need("files-sha256") };
      const r = checkCandidate(need("worktree"), opts.manifest, opts["expect-set"], need("dir"), C);
      return { result: r, code: r.same && r.evidenceOk && r.indexClean && r.excluded.length === 0 ? 0 : 3 };
    }
    case "changed": {
      const r = changedSince(need("worktree"), need("base"), need("manifest"), need("expect-set"), need("since"));
      return { result: r, code: r.indexClean && r.excluded.length === 0 ? 0 : 3 };
    }
    case "tripwire": {
      const skip = [opts.worktree, opts.reports].filter(Boolean);
      if (opts.scope !== undefined && opts.scope !== "setup" && opts.scope !== "run") throw new CandidateError("--scope is setup or run");
      const now = tripwireState(need("repo"), skip, opts.scope === "setup");
      if (opts.against === undefined) return { result: now, code: 0 };
      const r = compareTripwire(opts.against, now, opts.gitignore ?? null);
      return { result: { ...r, token: now.token }, code: r.same ? 0 : 3 };
    }
    case "staged-check": {
      const r = stagedCheck(need("worktree"), need("base"), need("tree"), need("branch"), need("expect"), opts["paths-out"] ?? null, opts.reports ?? null);
      return { result: r, code: r.ok ? 0 : 3 };
    }
    default:
      throw new CandidateError(`unknown command ${show(cmd ?? "")}`);
  }
}

function main() {
  try {
    const { result, code } = run(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exitCode = code;
  } catch (e) {
    const known = e instanceof CandidateError;
    process.stderr.write(`candidate: ${known ? e.message : `internal error: ${e.message}`}\n`);
    if (known && e.code === 3) process.stdout.write(`${JSON.stringify({ ok: false, problems: [e.message] }, null, 2)}\n`);
    process.exitCode = known ? e.code : 2;
  }
}

// Runs main() when this file is the script node was started with. Node resolves symlinks and
// junctions in import.meta.url but not in process.argv[1], so both are compared as real paths.
function realOrResolved(p) {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
}
const self = realOrResolved(fileURLToPath(import.meta.url));
const invoked = process.argv[1] ? realOrResolved(process.argv[1]) : "";
if (WINDOWS ? invoked.toLowerCase() === self.toLowerCase() : invoked === self) main();
