// tests/scripts/git-url.test.mjs
// Runs the git skill's documented commands for showing remote URLs, as written in the skill, on
// made-up URLs in a temporary repository. Nothing contacts a remote. A URL is printed only when all of
// it has a known plain form; everything else becomes one fixed line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const skill = readFileSync(join(root, "skills", "git", "SKILL.md"), "utf8");
const WINDOWS = process.platform === "win32";
const WITHHELD = "URL withheld";
const BASH = /- Git Bash: `(u=\$\(git remote get-url <args>[^`]*)`/.exec(skill)?.[1];
const POWERSHELL = /- PowerShell: `(\$u = @?\(?git remote get-url <args>[^`]*)`/.exec(skill)?.[1];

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
  "user:TOKEN@example.com:owner/repo.git",
  "u:/TOKEN@example.com:owner/repo.git",
  "/srv/git/r.git?access_token=TOKEN",
  "https://example.com/r.git\tTOKEN",
  "https://example.com/r.git\nhttps://u:TOKEN@example.com/r.git",
  "https://example.com/one.git\nhttps://example.com/two.git", // no secret, but one URL with a line break
];

// Git for Windows' own Bash: a bare `bash` on Windows can be the one of the Linux subsystem.
function findBash() {
  if (!WINDOWS) return "bash";
  const exec = spawnSync("git", ["--exec-path"], { encoding: "utf8" }).stdout.trim();
  const path = resolve(exec, "..", "..", "..", "bin", "bash.exe");
  return existsSync(path) ? path : null;
}

function findPowerShell() {
  const works = (exe) => spawnSync(exe, ["-NoProfile", "-NonInteractive", "-Command", "exit 0"]).status === 0;
  return ["pwsh", ...(WINDOWS ? ["powershell"] : [])].find(works) ?? null;
}

// Runs one shell over a repository with one remote per URL (r0, r1 and so on), for fetch and for push
// URLs, and over a remote that does not exist. Returns the lines printed for each `<args>`. The user's
// git configuration is left out, so that no rewrite rule changes a URL.
function show(t, runShell) {
  const dir = mkdtempSync(join(tmpdir(), "portolan-url-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(dir, "no-such-file") };
  const git = (...args) => assert.equal(spawnSync("git", args, { cwd: dir, env }).status, 0, args[0]);
  git("init", "-q");
  const urls = [...PLAIN, ...SECRET];
  urls.forEach((url, i) => git("config", `remote.r${i}.url`, url));
  git("config", "remote.several.url", PLAIN[0]);
  git("config", "--add", "remote.several.url", PLAIN[3]);
  const args = [...urls.flatMap((_, i) => [`--all r${i}`, `--push --all r${i}`]), "--all several", "--all missing"];
  const res = runShell(args, "", { cwd: dir, env, encoding: "utf8" });
  const shown = {};
  let name = null;
  for (const line of linesOf(res.stdout)) {
    if (line.startsWith("== ")) shown[(name = line.slice(3))] = [];
    else if (name !== null) shown[name].push(line);
  }
  return shown;
}

const linesOf = (text) => text.split(/\r?\n/).filter(Boolean);

// The shell's `git` replaced by a program that writes a token to both streams and then fails. Its first
// line has a plain form, so only the exit status can keep it from being shown.
function showFailing(t, runShell, define) {
  const dir = mkdtempSync(join(tmpdir(), "portolan-url-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const program = join(dir, "fail.mjs");
  writeFileSync(program, 'console.log("https://example.com/TOKEN.git\\nhttps://u:TOKEN@example.com/r.git");\nconsole.error("fatal: TOKEN");\nprocess.exitCode = 3;\n');
  const res = runShell(["--all r0"], define(`'${process.execPath}' '${program}'`), { encoding: "utf8" });
  assert.ok(!res.stderr.includes("TOKEN"), "a token reached stderr");
  assert.deepEqual(linesOf(res.stdout), ["== --all r0", "URL not read", "git exit 3"]);
}

function verify(shown) {
  const urls = [...PLAIN, ...SECRET];
  const leaked = urls.filter((_, i) => [`--all r${i}`, `--push --all r${i}`].some((args) => shown[args].join("\n").includes("TOKEN")));
  assert.deepEqual(leaked, [], "a token was printed");
  urls.forEach((url, i) => {
    for (const args of [`--all r${i}`, `--push --all r${i}`]) {
      const lines = shown[args];
      assert.deepEqual(lines, [i < PLAIN.length ? url : WITHHELD, "git exit 0"], JSON.stringify(url));
    }
  });
  assert.deepEqual(shown["--all several"], [WITHHELD, "git exit 0"], "two plain URLs are withheld");
  assert.equal(shown["--all missing"][0], "URL not read");
  assert.match(shown["--all missing"][1], /^git exit [1-9]/, "git's own exit status stays readable");
}

test("the skill holds one display command per shell, both with the same pattern", () => {
  assert.ok(BASH && POWERSHELL);
  const inBash = /grep -cE '(\^.*\$)'\)/.exec(BASH)?.[1];
  assert.ok(inBash);
  assert.equal(inBash, /-cmatch '(\^.*\$)'\)/.exec(POWERSHELL)?.[1]);
});

const bash = findBash();
const runBash = (list, prelude, opts) =>
  spawnSync(bash, [], { ...opts, input: [prelude, ...list.map((a) => `echo '== ${a}'\n${BASH.replace("<args>", a)}`)].join("\n") });
const noBash = bash ? false : "no Git Bash next to git";

test("Git Bash: only plain remote URLs are printed", { skip: noBash }, (t) => verify(show(t, runBash)));

test("Git Bash: a failing git shows only its exit status", { skip: noBash }, (t) => showFailing(t, runBash, (fail) => `git() { ${fail}; }`));

const powershell = findPowerShell();
const runPowerShell = (list, prelude, opts) => {
  const loop = `foreach ($a in ${list.map((a) => `'${a}'`).join(",")}) { "== $a"; $x = $a -split ' '; ${POWERSHELL.replace("<args>", "@x")} }`;
  const encoded = Buffer.from(`${prelude}\n${loop}`, "utf16le").toString("base64");
  return spawnSync(powershell, ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], opts);
};
const noPowerShell = powershell ? false : "no PowerShell here";

test("PowerShell: only plain remote URLs are printed", { skip: noPowerShell }, (t) => verify(show(t, runPowerShell)));

test("PowerShell: a failing git shows only its exit status", { skip: noPowerShell }, (t) => showFailing(t, runPowerShell, (fail) => `function git { & ${fail} }`));
