// tests/scripts/report-order.test.mjs
// Tests for report-save, a command of skills/cook/scripts/candidate.mjs, in real temporary
// repositories: it never overwrites a report, and the order of the log's lines is the order of the
// saves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const helper = join(root, "skills", "cook", "scripts", "candidate.mjs");
const TASK = "261221-1430-demo";
const HEADER = "# portolan report order v1";
const sha = (text) => createHash("sha256").update(text).digest("hex");

function parse(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

function cli(args, env = {}) {
  const r = spawnSync(process.execPath, [helper, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
  return { code: r.status, json: parse(r.stdout), stdout: r.stdout, stderr: r.stderr };
}

function cliAsync(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [helper, ...args]);
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code, json: parse(out) }));
  });
}

// A repository that ignores .portolan/, with the task's drafts folder. `save` writes a new draft and
// saves it through the helper; `entries` are the log's entry lines.
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "portolan-order-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(spawnSync("git", ["init", "-q", dir]).status, 0);
  writeFileSync(join(dir, ".gitignore"), "/.portolan/\n");
  const task = join(dir, ".portolan", "tasks", TASK);
  mkdirSync(join(task, "drafts"), { recursive: true });
  const reports = join(task, "reports");
  let n = 0;
  const runInit = () => {
    const r = cli(["reports-init", "--repo", dir, "--task", TASK]);
    assert.equal(r.code, 0, r.stderr);
    return r.json.runId;
  };
  const saveArgs = (run, role, subject, draft) => ["report-save", "--repo", dir, "--task", TASK, "--run", run, "--role", role, "--subject", subject, "--from", draft];
  const trySave = (run, role, subject, text, env) => {
    const draft = join(task, "drafts", `d${++n}.md`);
    writeFileSync(draft, text);
    return cli(saveArgs(run, role, subject, draft), env);
  };
  const save = (run, role, subject, text, env) => {
    const r = trySave(run, role, subject, text, env);
    assert.equal(r.code, 0, `${r.stderr}${r.stdout}`);
    return r.json.name;
  };
  const log = () => readFileSync(join(reports, "order.log"), "utf8");
  const entries = () => log().split("\n").filter((l) => l.includes("\t"));
  return { dir, task, reports, runInit, saveArgs, trySave, save, log, entries };
}

test("report-save names and writes each report itself, then logs it; it never overwrites and prints no content", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const secret = "finding text that must never be printed";
  const r = s.trySave(run, "code-reviewer", "aaaaaaaaaaaa", `${secret}\n`);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.json.name, /^[0-9]{6}-[0-9]{4}-code-reviewer-aaaaaaaaaaaa\.md$/);
  assert.deepEqual([r.json.run, r.json.sha256], [run, sha(`${secret}\n`)]);
  assert.ok(!r.stdout.includes(secret) && !r.stderr.includes(secret), "no content in the output");
  assert.equal(readFileSync(join(s.reports, r.json.name), "utf8"), `${secret}\n`);
  assert.equal(existsSync(join(s.task, "drafts", "d1.md")), false, "the draft is gone once the report is saved");
  const second = s.save(run, "code-reviewer", "aaaaaaaaaaaa", "second\n");
  assert.notEqual(second, r.json.name);
  if (second.slice(0, 11) === r.json.name.slice(0, 11)) assert.equal(second, r.json.name.replace(/\.md$/, "-2.md"), "a taken name gets -2");
  assert.equal(readFileSync(join(s.reports, r.json.name), "utf8"), `${secret}\n`, "the first file is unchanged");
  assert.equal(s.log().split("\n")[0], HEADER);
  const lines = s.entries();
  assert.equal(lines.length, 2);
  assert.match(lines[1], new RegExp(`^${run}\\t\\d{4}-\\d\\d-\\d\\dT[0-9:.]+Z\\t${sha("second\n")}\\t${second.replace(/\./g, "\\.")}$`));
});

test("report-save refuses bad names, drafts outside drafts/, a missing run and a ledger outside a run, and writes nothing", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const first = s.save(run, "tester", "aaaaaaaaaaaa", "first\n");
  const before = s.log();
  const draft = join(s.task, "drafts", "x.md");
  writeFileSync(draft, "x\n");
  const outside = join(s.task, "plan-draft.md");
  writeFileSync(outside, "x\n");
  for (const [runId, role, subject, from] of [
    [run, "Tester", "x", draft],
    [run, "tester", "a.b", draft],
    [run, "tester", "x/y", draft],
    [run, "scout", "lead-findings-r1", draft],
    [run, "lead", "findings-x", draft],
    ["none", "lead", "findings-r1", draft],
    ["20261223-110000-abcd", "tester", "x", draft],
    ["2026-bad", "tester", "x", draft],
    [run, "tester", "x", outside],
    [run, "tester", "x", join(s.reports, first)],
    [run, "tester", "x", join(s.task, "drafts", "missing.md")],
  ]) {
    assert.notEqual(cli(s.saveArgs(runId, role, subject, from)).code, 0, `${runId} ${role} ${subject} ${from}`);
  }
  assert.ok(existsSync(draft), "a refused save keeps the draft");
  assert.equal(s.log(), before, "refusals append nothing");
  assert.deepEqual(readdirSync(s.reports).sort(), [first, "order.log"].sort());
});

test("a malformed log is refused by report-save, and is left as it is", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  const logPath = join(s.reports, "order.log");
  const good = s.log();
  const entry = s.entries()[0];
  for (const bad of [
    `${good}not a save entry\n`,
    `${good}\n${entry}\n`,
    `${good}\n${run}\t2026-12-23T04:00:00.000Z\tzz\t${anchor}\n`,
  ]) {
    writeFileSync(logPath, bad);
    const files = readdirSync(s.reports).sort();
    assert.equal(s.trySave(run, "tester", "aaaaaaaaaaaa", "x\n").code, 3, JSON.stringify(bad));
    assert.equal(s.log(), bad, "nothing is appended to a malformed log");
    assert.deepEqual(readdirSync(s.reports).sort(), files, "a refused save writes no file");
  }
});

test("saves go on after a cut log line, which stays a line of its own, and after a checkout with CRLF endings", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const logPath = join(s.reports, "order.log");
  writeFileSync(logPath, "# portolan rep"); // a first save cut inside the header
  const names = [s.save(run, "tester", "aaaaaaaaaaaa", "t\n")];
  appendFileSync(logPath, `\n${run}\t2026-12-23T04:0`); // an append cut inside the time
  names.push(s.save(run, "code-reviewer", "aaaaaaaaaaaa", "r\n"));
  writeFileSync(logPath, s.log().replaceAll("\n", "\r\n"));
  names.push(s.save(run, "lead", "findings-r1", "| ledger |\n"));
  const logged = s.log().split(/\r?\n/).map((l) => l.split("\t")).filter((f) => f.length === 4);
  assert.deepEqual(logged.map((f) => f[3]), names);
});

test("reports-init refuses a symlinked drafts folder before it writes anything", (t) => {
  const s = setup(t);
  const elsewhere = mkdtempSync(join(tmpdir(), "portolan-elsewhere-"));
  t.after(() => rmSync(elsewhere, { recursive: true, force: true }));
  rmSync(join(s.task, "drafts"), { recursive: true });
  // A junction needs no extra rights on Windows; the helper sees it as a symlink, as on other systems.
  symlinkSync(elsewhere, join(s.task, "drafts"), process.platform === "win32" ? "junction" : "dir");
  const r = cli(["reports-init", "--repo", s.dir, "--task", TASK]);
  assert.equal(r.code, 3, r.stderr);
  assert.ok(!existsSync(join(s.task, "runs")) && !existsSync(s.reports), "nothing was created");
});

test("parallel saves each get their own file and one whole log line", async (t) => {
  const s = setup(t);
  const run = s.runInit();
  const count = 12;
  const jobs = [];
  for (let i = 0; i < count; i++) {
    const draft = join(s.task, "drafts", `p${i}.md`);
    writeFileSync(draft, `report ${i}\n`);
    jobs.push(cliAsync(s.saveArgs(run, "tester", "aaaaaaaaaaaa", draft)));
  }
  const results = await Promise.all(jobs);
  assert.deepEqual(results.map((r) => r.code), Array(count).fill(0));
  const names = results.map((r) => r.json.name);
  assert.equal(new Set(names).size, count, "no name twice");
  const lines = s.entries();
  assert.equal(lines.length, count);
  assert.deepEqual(lines.map((l) => l.split("\t")[3]).sort(), [...names].sort());
  for (const l of lines) {
    const [, , hash, name] = l.split("\t");
    assert.equal(sha(readFileSync(join(s.reports, name), "utf8")), hash);
  }
});
