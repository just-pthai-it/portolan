// tests/scripts/drawing-id.test.mjs
// The fingerprint of a drawing's folder (`drawing-id` in skills/cook/scripts/candidate.mjs), on
// made-up folders and temporary repositories.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const helper = join(root, "skills", "cook", "scripts", "candidate.mjs");
// "img-2.css" sorts before "img/logo.png", but a walk through the folder meets it later.
const PICTURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x0d, 0x0a, 0xff]);
const DRAWING = { "design.md": "# Shop\n", "index.html": "<h1>Shop</h1>\n<p>x</p>\n", "shop.css": "p {}\n", "img/logo.png": PICTURE, "img-2.css": "a {}\n" };

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "portolan-draw-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return dir;
}

function write(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  return dir;
}

function cli(...args) {
  const r = spawnSync(process.execPath, [helper, "drawing-id", ...args], { encoding: "utf8" });
  return { code: r.status, json: r.stdout === "" ? null : JSON.parse(r.stdout), stderr: r.stderr };
}

function idOf(dir) {
  const r = cli("--dir", dir);
  assert.equal(r.code, 0, r.stderr);
  return r.json.id;
}

function git(cwd, ...args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

test("drawing-id: gives one fixed value on every system", (t) => {
  const r = cli("--dir", write(tempDir(t), DRAWING));
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.json, { ok: true, id: "d1-afa9b20a49009f97", files: 4 });
});

test("drawing-id: design.md, line endings, system files, .git and another drawing in a subfolder do not count", (t) => {
  const dir = write(tempDir(t), DRAWING);
  const id = idOf(dir);
  write(dir, { "design.md": "# Shop\n\n- State: approved\n", "index.html": "<h1>Shop</h1>\r\n<p>x</p>\r\n", ".DS_Store": "x", "img/Thumbs.db": "x", ".git/config": "x", "admin/design.md": "x", "admin/index.html": "x" });
  assert.equal(idOf(dir), id);
});

test("drawing-id: an edited, new, hidden, renamed or deleted file and a changed picture count", (t) => {
  const id = idOf(write(tempDir(t), DRAWING));
  const changes = {
    edited: (dir) => write(dir, { "index.html": "<h1>Shop</h1>\n<p>y</p>\n" }),
    new: (dir) => write(dir, { "new.html": "" }),
    hidden: (dir) => write(dir, { ".hidden": "x" }),
    "new in a subfolder": (dir) => write(dir, { "sub/new.html": "x" }),
    renamed: (dir) => renameSync(join(dir, "shop.css"), join(dir, "Shop.css")),
    deleted: (dir) => rmSync(join(dir, "shop.css")),
    "line ending in a picture": (dir) => write(dir, { "img/logo.png": Buffer.from(PICTURE.toString("latin1").replace("\r\n", "\n"), "latin1") }),
  };
  for (const [what, change] of Object.entries(changes)) {
    const dir = write(tempDir(t), DRAWING);
    change(dir);
    assert.notEqual(idOf(dir), id, what);
  }
});

test("drawing-id: an accented name counts the same in both of its forms", (t) => {
  const [composed, split] = ["NFC", "NFD"].map((form) => write(tempDir(t), { ...DRAWING, ["trả đồ.html".normalize(form)]: "x\n" }));
  assert.equal(idOf(composed), idOf(split));
});

test("drawing-id: a clone with core.autocrlf=true has the fingerprint of the original", (t) => {
  const home = tempDir(t);
  git(home, "init", "-q");
  for (const [k, v] of [["user.name", "Portolan Test"], ["user.email", "test@example.invalid"], ["commit.gpgsign", "false"], ["core.autocrlf", "false"]]) git(home, "config", k, v);
  write(join(home, "docs", "design"), DRAWING);
  git(home, "add", "-A");
  git(home, "commit", "-q", "-m", "drawing");
  const clone = join(tempDir(t), "clone");
  git(home, "clone", "-q", "-c", "core.autocrlf=true", home, clone);
  assert.ok(readFileSync(join(clone, "docs", "design", "index.html"), "utf8").includes("\r\n"), "the clone has no CRLF, so this proves nothing");
  assert.equal(idOf(join(clone, "docs", "design")), idOf(join(home, "docs", "design")));
});

test("drawing-id: a link in the folder stops, and is not followed", (t) => {
  const outside = write(tempDir(t), { "secret.txt": "x" });
  const dir = write(tempDir(t), DRAWING);
  symlinkSync(outside, join(dir, "linked"), "junction");
  const r = cli("--dir", dir);
  assert.equal(r.code, 3);
  assert.match(r.json.problems[0], /"linked" is a link/);
  const self = join(tempDir(t), "self");
  symlinkSync(write(tempDir(t), DRAWING), self, "junction");
  assert.equal(cli("--dir", self).code, 2);
});

test("drawing-id: a folder that holds no drawing and bad arguments are NOT RUN", (t) => {
  const dir = write(tempDir(t), DRAWING);
  const only = write(tempDir(t), { "design.md": "x" });
  for (const args of [[], ["--dir", join(dir, "none")], ["--dir", join(dir, "index.html")], ["--dir", join(dir, "img")], ["--dir", only], ["--dir", dir, "--force", "yes"], ["--dir", dir, "--", "index.html"]]) {
    const r = cli(...args);
    assert.equal(r.code, 2, args.join(" "));
    assert.equal(r.json, null);
  }
});
