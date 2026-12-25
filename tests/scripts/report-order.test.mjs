// tests/scripts/report-order.test.mjs
// Tests for the report save and order commands of skills/cook/scripts/candidate.mjs (report-save and
// carry-list) in real temporary repositories. Order must come from the save, never from the time in
// a name or the start of a run, and anything that may be incomplete or unregistered evidence must
// stop the check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

// A repository that ignores plans/, with the task's drafts folder. `save` writes a new draft and
// saves it through the helper; `carry` runs carry-list; `entries` are the log's entry lines.
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "portolan-order-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(spawnSync("git", ["init", "-q", dir]).status, 0);
  writeFileSync(join(dir, ".gitignore"), "/.portolan/\n/plans/\n");
  const task = join(dir, "plans", TASK);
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
  const carry = (anchorRun, anchor) => cli(["carry-list", "--repo", dir, "--task", TASK, "--anchor-run", anchorRun, "--anchor", anchor]);
  const log = () => readFileSync(join(reports, "order.log"), "utf8");
  const entries = () => log().split("\n").filter((l) => l.includes("\t"));
  const stops = (r, expect) => {
    assert.equal(r.code, 3, JSON.stringify(r.json));
    assert.equal(r.json.ok, false);
    assert.ok(r.json.problems.some((p) => p.includes(expect)), JSON.stringify(r.json.problems));
  };
  return { dir, task, reports, runInit, saveArgs, trySave, save, carry, log, entries, stops };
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

test("a malformed log is refused by report-save and stops carry-list, and is left as it is", (t) => {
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
    assert.equal(s.carry(run, anchor).code, 3, JSON.stringify(bad));
    assert.equal(s.log(), bad, "nothing is appended to a malformed log");
    assert.deepEqual(readdirSync(s.reports).sort(), files, "a refused save writes no file");
  }
});

test("a cut log line is a line of its own: saves go on, and it is listed while no unlogged file exists, else carry-list stops", (t) => {
  const s = setup(t);
  const run = s.runInit();
  writeFileSync(join(s.reports, "order.log"), "# portolan rep"); // a first save cut inside the header
  const first = s.save(run, "tester", "aaaaaaaaaaaa", "t\n");
  appendFileSync(join(s.reports, "order.log"), `\n${run}\t2026-12-23T04:0`); // an append cut inside the time
  const second = s.save(run, "code-reviewer", "aaaaaaaaaaaa", "r\n");
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  const r = s.carry(run, anchor);
  assert.equal(r.code, 0, JSON.stringify(r.json));
  assert.deepEqual(r.json.read.map((e) => e.name), [first, second]);
  assert.equal(r.json.cut.length, 2);
  // With an unlogged report beside it, the cut line may be that report's save: stop.
  writeFileSync(join(s.reports, "261223-1200-code-reviewer-bbbbbbbbbbbb.md"), "cut off\n");
  s.stops(s.carry(run, anchor), '"261223-1200-code-reviewer-bbbbbbbbbbbb.md" is not in order.log');
});

test("cut after the file and before its log line: carry-list stops and names the file; saves still work", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  writeFileSync(join(s.reports, "261223-1100-tester-bbbbbbbbbbbb.md"), "a complete report whose line was never written\n");
  s.stops(s.carry(run, anchor), '"261223-1100-tester-bbbbbbbbbbbb.md" is not in order.log');
  assert.equal(s.trySave(run, "tester", "cccccccccccc", "t\n").code, 0, "only a malformed log refuses a save");
  writeFileSync(join(s.reports, "LATE-NOTE.MD"), "upper-case extension\n");
  s.stops(s.carry(run, anchor), '"LATE-NOTE.MD" is not in order.log');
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

test("a truncated ledger that was never logged stops carry-list and is named", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  writeFileSync(join(s.reports, "261223-1101-lead-findings-r2.md"), "| Id | Gat");
  const r = s.carry(run, anchor);
  s.stops(r, '"261223-1101-lead-findings-r2.md" is not in order.log');
  assert.ok(!("read" in r.json), "nothing is listed to read");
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
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  const r = s.carry(run, anchor);
  assert.equal(r.code, 0, JSON.stringify(r.json));
  assert.equal(r.json.read.length, count);
  assert.deepEqual(r.json.cut, []);
});

test("a saved file changed or missing does not refuse a save but stops carry-list until it is restored", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const tester = s.save(run, "tester", "aaaaaaaaaaaa", "tester\n");
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  const backup = readFileSync(join(s.reports, tester));
  appendFileSync(join(s.reports, tester), "edited\n");
  assert.equal(s.trySave(run, "code-reviewer", "aaaaaaaaaaaa", "r\n").code, 0);
  s.stops(s.carry(run, anchor), "changed after it was saved");
  writeFileSync(join(s.reports, tester), backup);
  assert.equal(s.carry(run, anchor).code, 0, "the restored file passes again");
  renameSync(join(s.reports, tester), join(s.task, "moved.md"));
  s.stops(s.carry(run, anchor), "missing or not a regular file");
  renameSync(join(s.task, "moved.md"), join(s.reports, tester));
  assert.equal(s.carry(run, anchor).code, 0);
});

test("a checkout that turns the log and the reports into CRLF changes nothing, and a real change still stops", (t) => {
  const s = setup(t);
  const run = s.runInit();
  const tester = s.save(run, "tester", "aaaaaaaaaaaa", "line one\nline two\n");
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  for (const name of ["order.log", tester, anchor]) {
    const file = join(s.reports, name);
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("\n", "\r\n"));
  }
  const later = s.save(run, "code-reviewer", "aaaaaaaaaaaa", "saved after the checkout\n");
  const r = s.carry(run, anchor);
  assert.equal(r.code, 0, JSON.stringify(r.json));
  assert.deepEqual(r.json.read.map((e) => e.name), [tester, later]);
  appendFileSync(join(s.reports, tester), "edited\r\n");
  s.stops(s.carry(run, anchor), "changed after it was saved");
});

test("a review saved after the end-of-run check is read at the next re-entry, whenever its run started and whatever its name's time", (t) => {
  const s = setup(t);
  const review = s.runInit(); // a standalone review whose run starts first
  const run1 = s.runInit();
  const tester = s.save(run1, "tester", "aaaaaaaaaaaa", "fail\n");
  const r0 = s.save(run1, "lead", "findings-r0", "| r0 |\n");
  const anchor = s.save(run1, "lead", "findings-r1", "| r1 |\n");
  assert.equal(s.carry(run1, anchor).code, 0, "the check before the commit passes");
  // Saved later from a clock twelve hours behind: its name's time sorts before the anchor's.
  const late = s.save(review, "code-reviewer", "bbbbbbbbbbbb", "a new High finding\n", { TZ: "Etc/GMT+12" });
  assert.ok(late < anchor, `${late} sorts before ${anchor}`);
  const run2 = s.runInit(); // the next re-entry
  const r = s.carry(run1, anchor);
  assert.equal(r.code, 0, JSON.stringify(r.json));
  assert.deepEqual(r.json.read.map((e) => [e.run, e.name, e.kind, e.current]), [
    [run1, tester, "report", undefined],
    [run1, r0, "ledger", false],
    [review, late, "report", undefined],
  ]);
  s.stops(s.carry(run2, anchor), "was saved by run");
  s.save(run1, "lead", "findings-r2", "| later |\n");
  s.stops(s.carry(run1, anchor), "saved after the anchor");
});

test("a normally planned task re-enters: reports saved with --run none are read, and stray files are ignored but listed", (t) => {
  const s = setup(t);
  const planning = [
    s.save("none", "lead", "owner-answers", "answers\n"),
    s.save("none", "scout", "code-map", "map\n"),
    s.save("none", "planner", "plan", "plan report\n"),
    s.save("none", "plan-audit", "plan", "audit\n"),
  ];
  const run = s.runInit();
  const built = [s.save(run, "builder", "r1", "built\n"), s.save(run, "tester", "aaaaaaaaaaaa", "pass\n"), s.save(run, "code-reviewer", "aaaaaaaaaaaa", "review\n")];
  const anchor = s.save(run, "lead", "findings-r1", "| ledger |\n");
  writeFileSync(join(s.reports, "step-log.md"), "log\n");
  for (const f of ["Thumbs.db", "desktop.ini", ".DS_Store", ".hidden.md", "notes.txt", "v1.2-notes"]) writeFileSync(join(s.reports, f), "x\n");
  mkdirSync(join(s.reports, "sub"));
  const r = s.carry(run, anchor);
  assert.equal(r.code, 0, JSON.stringify(r.json));
  assert.deepEqual(r.json.read.map((e) => [e.run, e.name]), [...planning.map((n) => ["none", n]), ...built.map((n) => [run, n])]);
  assert.deepEqual(
    r.json.ignored.map((e) => `${e.name}: ${e.reason}`).sort(),
    [".DS_Store: dotfile", ".hidden.md: dotfile", "Thumbs.db: system file", "desktop.ini: system file", "notes.txt: not markdown", "sub: directory", "v1.2-notes: not markdown"].sort(),
  );
});

test("an old-form folder stops at the re-entry, naming its unlogged files, and nothing is written", (t) => {
  const s = setup(t);
  const run = s.runInit();
  writeFileSync(join(s.reports, "261223-1100-tester-aaaaaaaaaaaa.md"), "old report\n");
  writeFileSync(join(s.reports, "261223-1108-lead-findings-r1.md"), "| old ledger |\n");
  const before = readdirSync(s.reports).sort();
  const r = s.carry(run, "261223-1108-lead-findings-r1.md");
  s.stops(r, "the anchor \"261223-1108-lead-findings-r1.md\" is not in order.log");
  s.stops(r, '"261223-1100-tester-aaaaaaaaaaaa.md" is not in order.log');
  assert.deepEqual(readdirSync(s.reports).sort(), before);
});
