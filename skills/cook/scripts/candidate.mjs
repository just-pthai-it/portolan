#!/usr/bin/env node
// skills/cook/scripts/candidate.mjs
// Dependency-free helper for the cook skill. It checks that the paths Portolan writes
// lie in the repository with no symlink on the way, whether or not git ignores or tracks them, pins
// approved inputs, creates the run directory exclusively, builds and checks the
// reviewed candidate (for a review outside cook, `build --secrets stop` first stops on file names that
// look secret), computes a tripwire token of the main checkout, and, for cook's
// commits and the git skill, checks the real index and a new commit against a reviewed candidate
// (`staged-check`). It never stages, commits or changes a branch. `worktree-remove` deletes one of
// cook's worktrees without following links, `remote-url` shows the URLs of a remote to the git
// skill without a credential, `branch-state` tells it whether cook has finished with a branch, and
// `files-in-way` names the local files that a merge, a rebase or a reset could overwrite.
// `drawing-id` gives the fingerprint of the folder that holds a drawing.
// Layout, for a task folder
// `.portolan/tasks/<task>/` named `YYMMDD-HHMM-<slug>`: the worktree is `.portolan/worktrees/<task>/`,
// the run directory `.portolan/tasks/<task>/runs/<run-id>/` holds the machine data (input manifest and
// copies, candidates), and reports go to the task's flat folder `.portolan/tasks/<task>/reports/`, all
// in the main checkout. The `--reports` option of copy-inputs and staged-check takes the run directory.
//
// Reports: every report is saved through `report-save`, which names it from this helper's clock,
// writes it without overwriting anything and then appends the save to the append-only
// `reports/order.log`. The time in a report's name is a label only; the order of the log's lines is
// the order of the saves.
//
// The candidate is a git tree. Git itself computes it: a temporary index outside the repository
// is loaded from the checkout's HEAD commit, `git add -A` records the final view of the worktree (tracked files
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
// directory (see NEUTRAL_CWD). Every git call uses literal pathspecs,
// an explicit `--` before paths, `--end-of-options` before a user-supplied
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
// error line, at most 200 characters; `remote-url` shows nothing of them, because they can hold a URL.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, closeSync, constants, copyFileSync, fsyncSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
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
// A task folder name: the local time the plan was created, then a kebab-case slug. Any other name is
// refused, never guessed at. The task folders stand in TASKS.
const TASK = /^[0-9]{6}-[0-9]{4}-[a-z0-9][a-z0-9-]*$/;
const TASKS = ".portolan/tasks";
const TASK_RULE = "the task must be a task folder name, YYMMDD-HHMM-<slug> (lowercase letters, digits and hyphens)";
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

function gitEnv(index) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" };
  for (const k of ["GIT_EXTERNAL_DIFF", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_DIFF_OPTS", "GIT_GLOB_PATHSPECS", "GIT_ICASE_PATHSPECS", "GIT_NOGLOB_PATHSPECS", "GIT_LITERAL_PATHSPECS"]) {
    delete env[k];
  }
  env.GIT_LITERAL_PATHSPECS = "1";
  if (index) env.GIT_INDEX_FILE = index;
  return env;
}

// Runs git on the checkout `cwd`; other exit codes than `allow` are NOT RUN. `index` points git at a
// temporary index file.
export function git(cwd, args, allow = [0], { index = null } = {}) {
  const r = spawnSync("git", ["-C", resolve(cwd), ...GIT_CONFIG, ...args], { cwd: NEUTRAL_CWD, env: gitEnv(index), maxBuffer: 1024 * 1024 * 1024 });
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

// The commit the worktree's HEAD must be: `head`, a full commit id, once cook has committed phases,
// otherwise the base.
function expectedHead(dir, head, baseSha) {
  if (head === null) return baseSha;
  if (!OID.test(head) || resolveCommit(dir, head) !== head) throw new CandidateError("--head needs the full id of a commit in this repository");
  return head;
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
    // checkout (under .portolan/tasks/), or from a read-only copy in the run directory.
    const read = inBase ? "worktree" : path.startsWith(`${TASKS}/`) ? "main" : "snapshot";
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
// copies of the inputs that are neither in the base nor under .portolan/tasks/. Re-pins first: any change since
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
// worktree belongs to the approved repository, is on the approved branch and has the expected HEAD
// (`head`, or the base). A worktree copy is checked out with the worktree's line-ending conversion (core.autocrlf,
// .gitattributes), so its bytes can differ from the blob: it is unchanged when the blob id git gives
// it there (`hash-object --path`, with that conversion and any clean filter) is the base blob.
export function verifyInputs(manifestPath, expectSet, repo, worktree, head = null) {
  const manifest = loadManifest(manifestPath, expectSet);
  const setDir = dirname(manifestPath);
  const problems = [];
  if (commonDir(repo) !== manifest.repo) problems.push("the main checkout is not the approved repository");
  if (commonDir(worktree) !== manifest.repo) problems.push("the worktree does not belong to the approved repository");
  const sym = git(worktree, ["symbolic-ref", "-q", "HEAD"], [0, 1]);
  if (sym.status !== 0 || out(sym).trim() !== `refs/heads/${manifest.branch}`) problems.push("the worktree is not on the approved branch");
  if (resolveCommit(worktree, "HEAD") !== expectedHead(worktree, head, manifest.base)) problems.push("the worktree HEAD is not the expected commit");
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

// Checks paths Portolan will write: each must be a supported path inside the repository with no
// symlink among its existing components. Writes nothing.
export function pathCheck(repo, paths) {
  requireRoot(repo);
  if (paths.length === 0) throw new CandidateError("no paths given");
  const results = paths.map((p) => {
    const rel = relInRepo(repo, p);
    if (!rel || unsupportedPath(rel)) return { path: p, ok: false, problem: "not a supported path inside the repository" };
    const path = rel + (/[\\/]$/.test(p) ? "/" : "");
    let cur = repo;
    for (const seg of rel.split("/")) {
      cur = join(cur, seg);
      if (lstatOrNull(cur)?.isSymbolicLink()) return { path, ok: false, problem: `${show(seg)} is a symlink` };
    }
    return { path, ok: true };
  });
  return { ok: results.every((r) => r.ok), paths: results };
}

// Creates the run directory .portolan/tasks/<task>/runs/<run-id>/ exclusively, with inputs/ and candidates/,
// and the task's flat reports folder .portolan/tasks/<task>/reports/ when it is missing (every run of the task
// shares it; nothing in it is removed or reused). Before anything is created, every path
// must pass pathCheck. Missing parents are created; none may be a symlink. A collision stops.
export function reportsInit(repo, task) {
  if (!TASK.test(task)) throw new CandidateError(TASK_RULE);
  requireRoot(repo);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
  const runId = `${stamp}-${randomBytes(2).toString("hex")}`;
  const pc = pathCheck(repo, [`${TASKS}/${task}/reports/`, `${TASKS}/${task}/runs/${runId}/`, `${TASKS}/${task}/drafts/`]);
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
  const reports = dirOf([...TASKS.split("/"), task, "reports"]);
  const run = join(dirOf([...TASKS.split("/"), task, "runs"]), runId);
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
//
// The reports folder may be committed, and git may then check it out with CRLF line endings
// (core.autocrlf), so the log is read with either ending.
const ORDER_LOG = "order.log";
const ORDER_HEADER = "# portolan report order v1";
const RUN_ID = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/;
const ROLE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SUBJECT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REPORT_NAME = /^[0-9]{6}-[0-9]{4}-[a-z0-9][a-z0-9-]*\.md$/;
const ISO_SHAPE = "0000-00-00T00:00:00.000Z";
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

// Returns the real directory .portolan/tasks/<task>/<segs...>, or stops. No component may be a symlink or a
// file; with `create`, a missing last component is created (a simultaneous creation is fine).
function taskSubdir(repo, task, segs, create = false) {
  const rel = [...TASKS.split("/"), task, ...segs];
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

// Reads reports/order.log without writing: the names logged, and the problems that make the log
// malformed (a line that is neither an entry nor a cut one, or a name logged twice).
function readOrder(reports) {
  const r = { exists: false, names: new Set(), problems: [] };
  const path = join(reports, ORDER_LOG);
  const st = lstatOrNull(path);
  if (!st) return r;
  r.exists = true;
  if (st.isSymbolicLink() || !st.isFile()) {
    r.problems.push(`${ORDER_LOG} is not a regular file`);
    return r;
  }
  readFileSync(path, "utf8")
    .split(/\r?\n/)
    .forEach((line, i) => {
      if (line === "" || line === ORDER_HEADER) return;
      const kind = lineKind(line);
      if (kind === null) r.problems.push(`${ORDER_LOG} line ${i + 1} is not a save entry`);
      else if (kind === "entry") {
        const name = line.split("\t")[3];
        if (r.names.has(name)) r.problems.push(`${show(name)} is logged twice in ${ORDER_LOG}`);
        r.names.add(name);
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

// Saves the draft .portolan/tasks/<task>/drafts/<file> as a new report in the task's reports folder: it creates
// the file under a name the helper picks, never overwriting one, writes and flushes it, then appends
// the save to order.log. It refuses only a malformed log among the folder's states, never prints the
// content, and deletes the draft once the save is logged (one it cannot delete stays). `run` is a run id that reports-init printed, or "none"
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
  if (!draft || posix.dirname(draft) !== `${TASKS}/${task}/drafts` || unsupportedPath(draft)) throw new CandidateError(`--from is a draft file directly in ${TASKS}/${task}/drafts/`);
  const pc = pathCheck(repo, [`${TASKS}/${task}/reports/`, draft]);
  const unsafe = pc.paths.find((p) => !p.ok);
  if (unsafe) return { ok: false, problems: [`${show(unsafe.path)} is not safe to use: ${unsafe.problem}`] };
  const dst = lstatOrNull(abs(repo, draft));
  if (!dst || !dst.isFile()) return { ok: false, problems: ["the draft is not a regular file"] };
  if (run !== "none") taskSubdir(repo, task, ["runs", run]);
  const reports = taskSubdir(repo, task, ["reports"], true);
  const order = readOrder(reports);
  if (order.problems.length) return { ok: false, problems: order.problems };
  const data = readFileSync(abs(repo, draft));
  const sha = sha256(data);
  const stamp = localStamp(new Date());
  let name = null;
  for (let k = 1; k <= 999 && !name; k++) {
    const n = `${stamp}-${role}-${subject}${k > 1 ? `-${k}` : ""}.md`;
    if (order.names.has(n)) continue;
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
      throw new CandidateError(`${show(n)} was created but not completely written (${e.code}); it is not in ${ORDER_LOG}, so it is incomplete`, 2);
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
    throw new CandidateError(`${show(name)} was written but its save was not logged (${e.code})`, 2);
  }
  try {
    rmSync(abs(repo, draft), { force: true });
  } catch {
    // The report is saved; a leftover draft does no harm.
  }
  return { ok: true, run, name, sha256: sha, at };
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
  for (const rel of [".portolan", ".portolan/worktrees", TASKS]) {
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
  return { ok: problems.length === 0, problems, hasCommits, base, branchExists, worktreePath, reports: abs(repo, `${TASKS}/${task}/reports`), runsParent: abs(repo, `${TASKS}/${task}/runs`) };
}

// The index audit: cook expects HEAD at `headSha` and nothing staged there.
function indexAudit(worktree, headSha) {
  const head = resolveCommit(worktree, "HEAD");
  const staged = parseNameStatus(git(worktree, ["diff-index", "--cached", "--no-renames", "--name-status", "-z", headSha, "--"]).stdout);
  return { head, headOk: head === headSha, indexClean: head === headSha && staged.length === 0, staged };
}

// Records the final view of the worktree as a tree, with approved input paths reset to the base and,
// with `noOwn`, everything under .portolan/ too. `secrets`, when given, is
// { isSecret, allow }: a changed path whose name looks secret and is not allowed stops the build before
// `git add` stores any content. The temporary index holds the checkout's HEAD commit, so that a committed
// file git ignores stays in, without the real index's flags (skip-worktree, assume-unchanged) and without
// what is only staged. The names are what differs from the base there, plus the untracked files.
function writeCandidateTree(worktree, baseSha, exclusions, noOwn, index, secrets = null) {
  const opts = { index };
  git(worktree, ["read-tree", "HEAD"], [0], opts);
  if (secrets) {
    git(worktree, ["update-index", "-q", "--refresh"], [0], opts);
    const list = (args) => splitNul(git(worktree, args, [0], opts).stdout).map((b) => b.toString("utf8"));
    const names = [...new Set([...list(["diff-index", "--no-renames", "--name-only", "-z", baseSha, "--"]), ...list(["ls-files", "-z", "--others", "--exclude-standard"])])];
    const found = names.filter((p) => secrets.isSecret(p) && !secrets.allow.includes(p) && !(noOwn && p.startsWith(".portolan/")));
    if (found.length) throw new CandidateError(`names that look secret: ${found.sort(byBytes).map(show).join(", ")}`, 3);
  }
  git(worktree, ["add", "-A"], [0], opts);
  if (noOwn) git(worktree, ["reset", "-q", baseSha, "--", ".portolan"], [0], opts);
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

// Collects the candidate view through a temporary index in the system's temporary directory, which is
// removed. `evidence` is the directory of the evidence files, or null. When it lies in the checkout
// itself (a review outside cook), .portolan/ is left out: the review's own run data and reports
// would otherwise be part of what it reviews and change with every save, and a cook worktree would
// be an unsupported embedded repository.
function collectCandidate(worktree, base, exclusions, evidence = null, head = null, secrets = null) {
  requireRoot(worktree);
  const baseSha = resolveCommit(worktree, base);
  if (!baseSha) throw new CandidateError("the base does not resolve to a commit");
  const audit = indexAudit(worktree, expectedHead(worktree, head, baseSha));
  const noOwn = evidence !== null && relInRepo(worktree, resolve(evidence)) !== null;
  const tmp = mkdtempSync(join(tmpdir(), "portolan-index-"));
  let view;
  try {
    view = writeCandidateTree(worktree, baseSha, exclusions, noOwn, join(tmp, "index"), secrets);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const { tree, excluded } = view;
  return { base: baseSha, tree, ...audit, excluded, files: describeTree(worktree, baseSha, tree) };
}

// The evidence id binds base, tree, input set and the two evidence hashes.
const evidenceIdOf = (base, tree, inputSet, patch, files) => sha256(Buffer.from(JSON.stringify({ base, tree, inputSet, patch, files }))).slice(0, 16);

// Writes candidate.json (informational), files.txt and candidate.patch, all read-only, into a fresh
// directory, and prints the expected identity C for the lead to keep. `head` is where HEAD must be
// when it is not the base: the whole change of a run whose earlier phases are committed.
export function buildCandidate(worktree, base, manifestPath, expectSet, outDir, head = null, secrets = null) {
  const manifest = manifestPath ? loadManifest(manifestPath, expectSet) : null;
  return atomicDir(outDir, (tmp) => {
    const cand = collectCandidate(worktree, base, manifest ? manifest.inputs.map((i) => i.path) : [], outDir, head, secrets);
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
      headOk: cand.headOk,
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
export function checkCandidate(worktree, manifestPath, expectSet, dir, C, head = null) {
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
  const now = collectCandidate(worktree, C.base, manifest ? manifest.inputs.map((i) => i.path) : [], dir, head);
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
// the repository and changes no ref and no real index.
export function changedSince(worktree, base, manifestPath, expectSet, since) {
  const manifest = loadManifest(manifestPath, expectSet);
  requireRoot(worktree);
  const r = git(worktree, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${since}^{tree}`], [0, 1, 128]);
  const sinceTree = r.status === 0 ? out(r).trim() : "";
  if (!OID.test(sinceTree)) throw new CandidateError("--since does not resolve to a tree");
  const now = collectCandidate(worktree, base, manifest.inputs.map((i) => i.path));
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
// the status entries, and a hash of every changed or untracked file's content. Status entries in the
// task's own folder `.portolan/tasks/<task>/`, and under `.portolan/` outside `.portolan/tasks/`, are
// left out: cook writes there during a run, so one token, taken before setup, serves the whole run. It
// reads the main checkout only and writes nothing. It is a tripwire, not enforcement: it does not see
// file changes in the task's own folder or in `.portolan/` apart from other tasks' folders, ignored
// files, changes made and reverted between two checks, sibling worktrees, ref changes other than HEAD,
// other sessions, or some submodule internals.
export function tripwireState(repo, task) {
  if (!TASK.test(task)) throw new CandidateError(TASK_RULE);
  requireRoot(repo);
  const own = (p) => p.startsWith(`${TASKS}/${task}/`) || (p.startsWith(".portolan/") && !p.startsWith(`${TASKS}/`));
  const entries = splitNul(git(repo, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--ignored=no"]).stdout)
    .map((e) => ({ raw: e, xy: e.subarray(0, 2).toString("latin1"), path: decodePath(e.subarray(3)) }))
    .filter((e) => !own(e.path));
  const sym = git(repo, ["symbolic-ref", "-q", "HEAD"], [0, 1]);
  const parts = {
    head: resolveCommit(repo, "HEAD") ?? "none",
    branch: h32(Buffer.from(sym.status === 0 ? out(sym).trim() : "detached")),
    index: h32(git(repo, ["ls-files", "--stage", "-z"]).stdout),
    status: h32(Buffer.concat(entries.flatMap((e) => [e.raw, Buffer.from([0])]))),
    files: h32(Buffer.from(entries.map((e) => `${e.xy} ${entryDigest(abs(repo, e.path))} ${e.path}`).join("\0"))),
  };
  return { token: `t1.${TRIP.map((k) => parts[k]).join(".")}`, ...parts, entries: entries.length };
}

const TRIP = ["head", "branch", "index", "status", "files"];

// Compares a token with the main checkout now.
export function compareTripwire(token, now) {
  const parts = typeof token === "string" ? token.split(".") : [];
  if (parts.length !== TRIP.length + 1 || parts[0] !== "t1") throw new CandidateError("the tripwire token is not a t1 token");
  const changed = TRIP.filter((k, i) => parts[i + 1] !== now[k]);
  return { same: changed.length === 0, changed };
}

// Git state files that mean a merge, cherry-pick, revert or rebase is in progress.
const IN_PROGRESS = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"];

// Differences between the real index and a tree, as sorted { status, path } entries.
function indexDiff(worktree, tree) {
  return parseNameStatus(git(worktree, ["diff-index", "--cached", "--no-renames", "--name-status", "-z", tree, "--"]).stdout);
}

// Checks the real index of a worktree, and then a new commit, against a pinned change (base B, tree
// T) on branch BR: a reviewed candidate for cook's commit, or the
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

// Removes cook's worktree `.portolan/worktrees/<name>`: a task's own, or its temporary copy of the
// base (`<task>.base`). `git worktree remove` is not used on the folder, because on Windows it follows
// a junction, such as a linked node_modules, and deletes the files behind it; Node's rmSync removes
// the link itself. Once the folder is gone, `git worktree remove` only drops this worktree's entry;
// `git worktree prune` would also drop the entries of other worktrees whose folder is missing. As with
// git, a locked worktree stops it, and so does uncommitted work, unless `discard` is set. A base copy
// holds no work, so it is removed as it is, but only with a detached HEAD. The branch stays.
export function worktreeRemove(repo, name, discard = false) {
  const copy = name.endsWith(".base");
  if (!TASK.test(copy ? name.slice(0, -".base".length) : name)) throw new CandidateError("--name is a task folder name, or that name followed by .base");
  requireRoot(repo);
  const rel = `.portolan/worktrees/${name}`;
  const stop = (problem) => ({ ok: false, problems: [`${rel}: ${problem}`] });
  const safe = pathCheck(repo, [rel]).paths[0];
  if (!safe.ok) return stop(safe.problem);
  // git lists real paths. `native` also expands Windows short names (RUNNER~1).
  const key = (p) => (WINDOWS ? resolve(p).toLowerCase() : resolve(p));
  const want = key(abs(realpathSync.native(repo), rel));
  const entry = out(git(repo, ["worktree", "list", "--porcelain"]))
    .split("\n\n")
    .map((block) => block.split("\n"))
    .find((lines) => lines[0].startsWith("worktree ") && key(lines[0].slice("worktree ".length)) === want);
  if (!entry) return stop("no worktree of this repository is registered there");
  if (entry.some((l) => l === "locked" || l.startsWith("locked "))) return stop("the worktree is locked");
  if (copy && !entry.includes("detached")) return stop("a base copy must have a detached HEAD");
  const dir = abs(repo, rel);
  // An empty or missing folder is what an earlier removal cut short can leave: only the entry is left.
  const names = lstatOrNull(dir) ? readdirSync(dir) : [];
  if (names.length) {
    // Without its own .git, git would answer for the main checkout around it.
    requireRoot(dir);
    if (commonDir(dir) !== commonDir(repo)) return stop("the folder now holds another repository");
    if (!copy && !discard) {
      if (git(dir, ["status", "--porcelain", "--untracked-files=normal", "--ignore-submodules=none"]).stdout.length) return stop("it holds uncommitted work");
      if (lstatOrNull(out(git(dir, ["rev-parse", "--path-format=absolute", "--git-path", "modules"])).trim())) return stop("it holds submodules, whose commits would be lost");
    }
  }
  const remove = (p) => rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  try {
    // .git goes after everything else in the folder: while files are left, the checks above still work.
    // It goes before the folder, because Windows refuses to delete a folder in use without touching
    // what it holds: then only an empty folder is left, and the next run needs no flag.
    for (const n of names) if (n !== ".git") remove(join(dir, n));
    remove(join(dir, ".git"));
    remove(dir);
  } catch (e) {
    throw new CandidateError(`${rel} is not completely deleted (${e.code}); run it again once nothing uses the folder (if anything is left in it, a task's own worktree shows the deleted files as uncommitted work and needs --discard yes)`);
  }
  git(repo, ["worktree", "remove", "--", entry[0].slice("worktree ".length)]);
  return { ok: true, problems: [], removed: rel };
}

// The only forms in which a remote URL is printed: http(s), ssh, [user@]host:path and a local path, with
// no other "@", no query, no fragment and no unusual character. Anything else may hold a credential.
const PLAIN_URLS = [
  /^[Hh][Tt][Tt][Pp][Ss]?:\/\/[A-Za-z0-9][A-Za-z0-9._-]*(:[0-9]+)?(\/[A-Za-z0-9._~%/+-]*)?$/,
  /^[Ss][Ss][Hh]:\/\/([A-Za-z0-9][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9._-]*(:[0-9]+)?(\/[A-Za-z0-9._~%/+-]*)?$/,
  /^([A-Za-z0-9][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9._-]*:[A-Za-z0-9._~%/+-]+$/,
  /^(file:\/\/)?(\/?[A-Za-z]:|[.][.]?)?[\\/][A-Za-z0-9 ._~%/\\()+,-]*$/,
];
const WITHHELD = "URL withheld";

// The push and the fetch URL of one remote, as `git remote get-url` gives them, with the user's
// `insteadOf` and `pushInsteadOf` rules applied. Several URLs of one kind hold a line break, so they are
// withheld too. The error of a failed call is dropped, because git can name a URL in it.
export function remoteUrl(repo, remote) {
  const read = (kind, options) => {
    let url;
    try {
      url = out(git(repo, ["remote", "get-url", ...options, "--all", "--", remote])).replace(/\n$/, "");
    } catch {
      throw new CandidateError(`${kind} URL not read`);
    }
    return PLAIN_URLS.some((form) => form.test(url)) ? url : WITHHELD;
  };
  const push = read("push", ["--push"]);
  const fetch = read("fetch", []);
  return { ok: push !== WITHHELD && fetch !== WITHHELD, push, fetch };
}

// The two lines of cook's `reports/step-log.md` that say which branch a run works on and that it has
// finished. Cook's SKILL.md (steps 3.3 and 5.6) owns their form. The lead writes the log by hand, so
// whatever has no letter (a list mark, a date, a time, a dash, a tab; T and Z of a timestamp too) may
// stand before them, and backticks, asterisks and letter case do not count. Only these two forms can
// make a run finished; whatever looks like a setup or a phase in any other form can only take that away.
const BEFORE = "^(?:[^\\p{L}]|[TZ])*";
const SETUP_LINE = new RegExp(`${BEFORE}setup: base [0-9a-f]{7,64}, branch (\\S+), worktree `, "iu");
const FINISHED_LINE = new RegExp(`${BEFORE}run finished: ([0-9a-f]{7,64}), (.+)$`, "iu");
const ODD_SETUP = /setup\W+base\W+(?:[0-9a-f]{7}|\$)/i;
const WORK_AGAIN = /\bsetup\b|\bphases?[\W_]*[0-9]/i;
// NUL, U+FEFF and U+FFFD are what a line added in another encoding, or a byte order mark, leaves behind.
const unmarked = (s) => s.replace(/[`*\0\uFEFF\uFFFD]/g, "");
// Git on Windows and macOS usually finds a branch under another letter case too.
const fold = (s) => s.toLowerCase();

// The last run in a step log that names `branch` (null: any branch), or null. It is finished when no
// later line looks like a setup or a phase. A setup line in another form (`readable` false) could be a
// new run on this branch, so it counts as one: always after a run on this branch, before that only when
// it names the branch. A readable setup line for another branch ends the part that is read.
function lastRun(text, branch) {
  const name = branch === null ? "" : unmarked(branch);
  const named = new RegExp(`\\bbranch\\W{1,3}${name.replace(/\W/g, "\\$&")}(?![\\w/-]|\\.\\w)`, "i");
  let run = null;
  let open = false;
  for (const raw of text.split(/[\r\n]+/)) {
    const line = unmarked(raw);
    const setup = SETUP_LINE.exec(line);
    if (setup) {
      open = branch === null || fold(setup[1]) === fold(name);
      if (open) run = { readable: true, finished: null };
    } else if (ODD_SETUP.test(line)) {
      if (run || branch === null || named.test(line)) {
        run = { readable: false, finished: null };
        open = true;
      }
    } else if (open) {
      const end = FINISHED_LINE.exec(line);
      if (end) run.finished = { commit: end[1], result: end[2].trim() };
      else if (WORK_AGAIN.test(line)) run.finished = null;
    }
  }
  return run;
}

// Reads with `read`, or gives `none` when the file or folder is not there. Anything else that keeps it
// from being read is NOT RUN, because the answer could be in it.
function readIfThere(read, path, none, shown) {
  try {
    return read(path);
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return none;
    throw new CandidateError(`cannot read ${shown} (${e.code})`);
  }
}

// Whether cook is still working on a branch, has finished with it, or never had it. The answer comes
// from the step logs in the main checkout and from git, with read-only commands. States: `working` (the
// last run that names the branch has not finished), `finished` (it has, and its last commit is in the
// branch; `after` counts the commits since), `other` (not cook's, or no longer: `note` says so when that
// needs saying) and `unclear` (`note` says why). Only `finished` and `other` are an ordinary branch.
// `repo` is any checkout of the repository. Cook runs in main checkouts only, so worktrees of a bare
// repository have no logs.
export function branchState(repo, branch) {
  if (!validBranch(repo, branch)) throw new CandidateError("the branch name is not valid");
  const tip = resolveCommit(repo, `refs/heads/${branch}`);
  if (!tip) throw new CandidateError("there is no local branch of that name");
  const top = (dir) => out(git(dir, ["rev-parse", "--show-toplevel"])).trim();
  const trees = out(git(repo, ["worktree", "list", "--porcelain"])).trim().split("\n\n").map((block) => block.split("\n"));
  const folder = (lines) => lines[0].slice("worktree ".length);
  const [gitDir, common] = out(git(repo, ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"])).trim().split("\n");
  const main = resolve(gitDir) === resolve(common) ? top(repo) : trees[0].includes("bare") ? null : top(folder(trees[0]));
  const on = trees.find((lines) => lines.some((l) => fold(l) === fold(`branch refs/heads/${branch}`)));
  const checkout = !on ? null : on === trees[0] ? main : folder(on);
  const answer = (state, more = {}) => ({ ok: state === "finished" || state === "other", state, branch, tip, checkout, note: null, ...more });

  const logOf = (task) => readIfThere((p) => readFileSync(p, "utf8"), abs(main, `${TASKS}/${task}/reports/step-log.md`), "", `the step log of ${task}`);
  const tasks = main === null ? [] : readIfThere((p) => readdirSync(p), abs(main, TASKS), [], `${TASKS}/`).filter((name) => TASK.test(name));
  const runs = tasks.map((task) => ({ task, run: lastRun(logOf(task), branch) })).filter((x) => x.run);
  if (runs.length > 1) return answer("unclear", { note: `the step logs of several tasks name this branch: ${runs.map((x) => x.task).join(", ")}` });
  if (runs.length === 0) {
    const parts = main === null || checkout === null ? [] : (relInRepo(main, checkout) ?? "").split("/");
    if (parts[0] === ".portolan" && parts[1] === "worktrees") {
      // A branch the owner made in the worktree of a finished run is an ordinary one.
      const run = TASK.test(parts[2] ?? "") ? lastRun(logOf(parts[2]), null) : null;
      if (!run?.readable || !run.finished) return answer("unclear", { note: "it is checked out in a cook worktree, but no step log names it and no finished run is recorded for that worktree" });
    }
    const named = /^portolan\/[0-9]{6}-[0-9]{4}-/i.test(branch);
    return answer("other", { note: named ? "the name is one that cook gives, but no step log here names the branch: whether cook finished it is unknown" : null });
  }
  const [{ task, run }] = runs;
  if (!run.readable) return answer("unclear", { task, note: "a setup line in the step log that may be for this branch cannot be read" });
  if (!run.finished) return answer("working", { task });
  const commit = resolveCommit(repo, run.finished.commit);
  // Cook logs a phase it drops, which makes the run unfinished. Without such a line the owner did this.
  if (!commit || git(repo, ["merge-base", "--is-ancestor", commit, tip], [0, 1]).status !== 0) {
    return answer("other", { task, note: "cook's last commit is not in the branch any more; none of it went through cook's gates in this form" });
  }
  return answer("finished", { task, commit, result: run.finished.result, after: Number(out(git(repo, ["rev-list", "--count", `${commit}..${tip}`])).trim()) });
}

const SHOWN_FILES = 50;

// The untracked files, ignored ones included, that a merge, a rebase or `reset --keep` from `from` to
// `to` could overwrite. Git protects an untracked file only when it is not ignored; it replaces ignored
// ones without a word. Looked at is every path of the tree of `to` and every path that a commit in
// `to..from` touches: a rebase replays those commits, and a file that only passes through one of them, or
// a conflict about it, lands on disk too. This can name a file that git would have left alone. It does
// not know the paths git makes up when it carries a renamed folder over to new files, so the merge and
// the rebase run with `merge.directoryRenames=false`. Each path is looked up on disk, so large ignored
// folders are not walked. In the way is an untracked file or link at the path or at a folder above it,
// and whatever is untracked in a folder that lies at the path. Git's pathspecs mind letter case even
// with `core.ignorecase`, so that folder is then asked for with `icase`.
export function filesInWay(repo, from, to) {
  requireRoot(repo);
  const [a, b] = [from, to].map((ref) => resolveCommit(repo, ref));
  if (!a || !b) throw new CandidateError("--from and --to need commits of this repository");
  if (resolveCommit(repo, "HEAD") !== a) throw new CandidateError("the checkout is not at --from");
  const names = (args) => splitNul(git(repo, args).stdout).map(decodePath);
  const ignoreCase = out(git(repo, ["config", "--type=bool", "--get", "core.ignorecase"], [0, 1])).trim() === "true";
  const key = (p) => (ignoreCase ? fold(p) : p);
  const tracked = new Set(names(["ls-files", "-z"]).map(key));
  const paths = new Set([
    ...names(["ls-tree", "-r", "-z", "--name-only", b]),
    ...names(["log", "-z", "--format=", "--no-show-signature", "--name-only", "--no-renames", `${b}..${a}`, "--"]),
  ]);
  const found = new Set();
  for (const path of paths) {
    if (tracked.has(key(path))) continue;
    const [top, ...rest] = path.split("/");
    let at = top;
    let st = lstatOrNull(abs(repo, at));
    while (st?.isDirectory() && rest.length > 0) {
      at += `/${rest.shift()}`;
      st = lstatOrNull(abs(repo, at));
    }
    if (st?.isDirectory()) for (const p of names(["--no-literal-pathspecs", "ls-files", "-z", "--others", "--directory", "--no-empty-directory", "--", `:(${ignoreCase ? "icase," : ""}literal)${at}`])) found.add(p);
    else if (st && !tracked.has(key(at))) found.add(at);
  }
  const all = [...found].sort(byBytes);
  return { ok: all.length === 0, from: a, to: b, count: all.length, paths: all.slice(0, SHOWN_FILES) };
}

// Not part of a drawing: git's own folder, and files that a system puts into a folder when somebody
// only opens it.
const NOT_DRAWN = new Set([".git", ".ds_store", "thumbs.db", "desktop.ini"]);

// The fingerprint of a drawing's folder: the same for the same files on every machine, in a checkout,
// a plain folder or an archive taken out of git. It covers the relative path and the content of every
// file, hidden ones included, but not the folder's own `design.md`, which holds the fingerprint, nor
// NOT_DRAWN. A subfolder with a `design.md` of its own is another drawing. Dates and modes do not
// count. A name counts in its composed form, because macOS may split accented letters. In a file
// without a NUL byte CRLF counts as LF, as git may have converted it. A link is never followed: with
// one in the folder there is no fingerprint.
export function drawingId(dir) {
  const top = resolve(dir);
  if (!lstatOrNull(top)?.isDirectory()) throw new CandidateError("--dir is no folder, or it is a link");
  if (!lstatOrNull(join(top, "design.md"))?.isFile()) throw new CandidateError("--dir holds no design.md");
  const files = [];
  const read = (fn, path) => {
    try {
      return fn(abs(top, path));
    } catch (e) {
      throw new CandidateError(`cannot read ${show(path)} (${e.code})`);
    }
  };
  const walk = (names, prefix) => {
    for (const name of names) {
      const path = prefix + name;
      if (path.toLowerCase() === "design.md" || NOT_DRAWN.has(name.toLowerCase())) continue;
      const st = lstatOrNull(abs(top, path));
      if (st?.isDirectory()) {
        if (!lstatOrNull(abs(top, `${path}/design.md`))?.isFile()) walk(read(readdirSync, path), `${path}/`);
      } else if (st?.isFile()) {
        const bytes = read(readFileSync, path);
        const content = bytes.includes(0) ? bytes : Buffer.from(bytes.toString("latin1").replaceAll("\r\n", "\n"), "latin1");
        files.push(`${path.normalize("NFC")}\0${sha256(content)}\0`);
      } else throw new CandidateError(`${show(path)} is a link or no regular file`, 3);
    }
  };
  walk(read(readdirSync, ""), "");
  if (files.length === 0) throw new CandidateError("--dir holds nothing but design.md");
  return { ok: true, id: `d1-${sha256(Buffer.from(files.sort(byBytes).join(""))).slice(0, 16)}`, files: files.length };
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

export async function run(argv) {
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
    case "copy-inputs":
      return { result: copyInputs(need("repo"), need("base"), need("branch"), need("reports"), need("expect-set"), paths), code: 0 };
    case "verify-inputs": {
      const r = verifyInputs(need("manifest"), need("expect-set"), need("repo"), need("worktree"), opts.head ?? null);
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "build": {
      const unknown = Object.keys(opts).find((name) => !["worktree", "base", "manifest", "expect-set", "out", "head", "secrets"].includes(name));
      if (unknown !== undefined) throw new CandidateError(`unknown option ${show(`--${unknown}`)}`);
      let secrets = null;
      if (opts.secrets !== undefined) {
        if (opts.secrets !== "stop") throw new CandidateError('--secrets takes only "stop"');
        // Loaded only here, so that every other command works without the rest of the plugin.
        const { isProtectedPath } = await import("../../../hooks/lib/secret-paths.mjs");
        secrets = { isSecret: (p) => isProtectedPath(p), allow: paths };
      }
      return { result: buildCandidate(need("worktree"), need("base"), opts.manifest, opts["expect-set"], need("out"), opts.head ?? null, secrets), code: 0 };
    }
    case "check": {
      const C = { base: need("base"), tree: need("tree"), evidence: need("evidence"), patch: need("patch-sha256"), files: need("files-sha256") };
      const r = checkCandidate(need("worktree"), opts.manifest, opts["expect-set"], need("dir"), C, opts.head ?? null);
      return { result: r, code: r.same && r.evidenceOk && r.indexClean && r.excluded.length === 0 ? 0 : 3 };
    }
    case "changed": {
      const r = changedSince(need("worktree"), need("base"), need("manifest"), need("expect-set"), need("since"));
      return { result: r, code: r.indexClean && r.excluded.length === 0 ? 0 : 3 };
    }
    case "tripwire": {
      const now = tripwireState(need("repo"), need("task"));
      if (opts.against === undefined) return { result: now, code: 0 };
      const r = compareTripwire(opts.against, now);
      return { result: { ...r, token: now.token }, code: r.same ? 0 : 3 };
    }
    case "staged-check": {
      const r = stagedCheck(need("worktree"), need("base"), need("tree"), need("branch"), need("expect"), opts["paths-out"] ?? null, opts.reports ?? null);
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "worktree-remove": {
      const r = worktreeRemove(need("repo"), need("name"), opts.discard === "yes");
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "remote-url": {
      const r = remoteUrl(need("repo"), need("remote"));
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "branch-state": {
      const r = branchState(need("repo"), need("branch"));
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "files-in-way": {
      const r = filesInWay(need("repo"), need("from"), need("to"));
      return { result: r, code: r.ok ? 0 : 3 };
    }
    case "drawing-id": {
      const unknown = Object.keys(opts).find((name) => name !== "dir");
      if (unknown !== undefined) throw new CandidateError(`unknown option ${show(`--${unknown}`)}`);
      if (paths.length > 0) throw new CandidateError(`bad argument ${show(paths[0])}`);
      return { result: drawingId(need("dir")), code: 0 };
    }
    default:
      throw new CandidateError(`unknown command ${show(cmd ?? "")}`);
  }
}

async function main() {
  try {
    const { result, code } = await run(process.argv.slice(2));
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
