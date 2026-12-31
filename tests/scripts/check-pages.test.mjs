// tests/scripts/check-pages.test.mjs
// The check of a drawing's pages (skills/design/scripts/check-pages.mjs): its arguments, sizes and
// report without a browser, how it ends a program with Node standing in for the browser, and, where
// Chrome or Edge is installed, what it finds on made-up pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LIMITS, browserPlaces, checkPages, findBrowser, firstAnswer, formatReport, parseArgs, sizesFor, splitAddress, startBrowser } from "../../skills/design/scripts/check-pages.mjs";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "design", "scripts", "check-pages.mjs");
const installed = findBrowser();
const withBrowser = { skip: installed ? false : "no Chrome or Edge installed", timeout: 150_000 };

function tempDir(t, prefix = "portolan-pagetest-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return dir;
}

function write(dir, files) {
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
}

// ---------------------------------------------------------------------------- without a browser

test("check-pages: an address is split after its .html, so a # in a folder name does no harm", () => {
  assert.deepEqual(splitAddress("a #1/orders.html#empty"), { path: "a #1/orders.html", state: "empty" });
  assert.deepEqual(splitAddress("a.html.bak/form.htm#x#y"), { path: "a.html.bak/form.htm", state: "x#y" });
  assert.deepEqual(splitAddress("form.HTM"), { path: "form.HTM", state: "" });
});

test("check-pages: pages with spaces, accents and # are read with their state", (t) => {
  const folder = join(tempDir(t), "bản vẽ #2");
  mkdirSync(folder);
  write(folder, { "trả đồ.html": "x" });
  const address = `${join(folder, "trả đồ.html")}#đã xong`;
  const { pages, level, frame } = parseArgs(["--level", "full", "--frame", ".phone", address]);
  assert.equal(level, "full");
  assert.equal(frame, ".phone");
  assert.equal(pages[0].address, address);
  assert.equal(pages[0].file, "trả đồ.html");
  assert.equal(pages[0].url, `${pathToFileURL(join(folder, "trả đồ.html")).href}#${encodeURI("đã xong")}`);
});

test("check-pages: a bad call is refused and named", (t) => {
  const dir = write(tempDir(t), { "a.html": "x" });
  const page = join(dir, "a.html");
  const refusals = [
    [["--level", "full", "--fast", page], /unknown option: --fast/],
    [["--level", "full", page, "--frame"], /--frame needs a value/],
    [["--level", "--frame", ".p", page], /--level needs a value/],
    [[page], /--level must be/],
    [["--level", "half", page], /--level must be/],
    [["--level", "full"], /no page/],
    [["--level", "full", join(dir, "none.html")], /no such page: .*none\.html/],
    [["--level", "full", dir], /no such page/],
  ];
  for (const [args, reason] of refusals) assert.throws(() => parseArgs(args), reason, args.join(" "));
});

test("check-pages: where the browser is looked for on each system, Chrome before Edge", () => {
  const windows = { ProgramFiles: "C:\\PF", "ProgramFiles(x86)": "C:\\PF86", LOCALAPPDATA: "C:\\Local" };
  const edge = "C:\\PF86\\Microsoft\\Edge\\Application\\msedge.exe";
  const chrome = "C:\\Local\\Google\\Chrome\\Application\\chrome.exe";
  const among = (...there) => (p) => there.includes(p);
  assert.equal(findBrowser("win32", windows, "", among(edge, chrome)), chrome);
  assert.equal(findBrowser("win32", windows, "", among(edge)), edge);
  const mac = "/Users/x/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  assert.equal(findBrowser("darwin", {}, "/Users/x", among("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", mac)), mac);
  assert.equal(findBrowser("linux", { PATH: "/usr/bin:/snap/bin" }, "", among("/usr/bin/microsoft-edge", "/snap/bin/chromium")), "/snap/bin/chromium");
  assert.equal(findBrowser("linux", { PATH: "/usr/bin" }, "", among()), null);
  assert.equal(browserPlaces("win32", {}, "").length, 0);
});

test("check-pages: the sizes for each level, with a frame and for the owner's pages", () => {
  const of = (...args) => {
    const { sizes, tab } = sizesFor(...args);
    return [sizes.map((s) => s.name).join(" "), tab.join(" ")];
  };
  assert.deepEqual(of("full", null, "a.html"), ["320 390 768 1280 390-text200", "390 1280"]);
  assert.deepEqual(of("wireframe", null, "a.html"), ["320 390 768 1280", ""]);
  assert.deepEqual(of("full", ".phone", "a.html"), ["1280 1280-text200", "1280"]);
  assert.deepEqual(of("wireframe", ".phone", "a.html"), ["1280", ""]);
  assert.deepEqual(of("full", null, "index.html"), ["1280", ""]);
  assert.deepEqual(of("full", ".phone", "looks.html"), ["1280", ""]);
});

test("check-pages: one line for several sizes, at most 5 elements, and the exit code", () => {
  const result = (address, findings = [], more = {}) => ({ address, error: null, findings, tabs: [], tall: [], ...more });
  const cut = (text, size) => ({ kind: "cut text", text, size });
  const found = result("orders.html#empty", [cut("h1", "320"), cut("h1", "390"), ...["a", "b", "c", "d", "e", "f", "g"].map((x) => cut(x, "768")), { kind: "script error", text: "boom", size: null }], {
    tabs: [{ size: "390", order: ["a", "b"], capped: false }, { size: "1280", order: ["a", "b"], capped: false }],
    tall: ["320"],
  });
  const report = formatReport([found, result("form.html")], "C:\\temp\\pictures");
  assert.equal(report.code, 3);
  assert.equal(
    report.text,
    [
      "orders.html#empty",
      "  script error: boom",
      "  cut text: h1 [320, 390]",
      ...["a", "b", "c", "d", "e"].map((x) => `  cut text: ${x} [768]`),
      "  cut text: and 2 more [768]",
      "  Tab at 390: a -> b",
      "  Tab at 1280: the same order",
      "  picture shows the first 4000 px [320]",
      "form.html",
      "  nothing found",
      "Pictures: C:/temp/pictures",
      "Checked: 2 of 2 addresses. Something found on 1.",
      "",
    ].join("\n"),
  );
  assert.equal(formatReport([result("a.html")], null).code, 0);
  const stuck = result("c.html", [], { tabs: [{ size: "390", order: ["a"], capped: false, stuck: "iframe#f" }] });
  assert.match(formatReport([stuck], null).text, /  Tab at 390: a -> \(stopped: the focus stays on iframe#f\)\n/);
  const outside = result("d.html", [], { tabs: [{ size: "1280", order: ["a"], capped: false, stuck: true }] });
  assert.match(formatReport([outside], null).text, /  Tab at 1280: a -> \(stopped\)\n/);
  const missed = formatReport([found, result("b.html", [], { error: "time is up" })], null);
  assert.equal(missed.code, 2);
  assert.match(missed.text, /b\.html\n  not checked: time is up\nChecked: 1 of 2 addresses\./);
});

// --------------------------------------------------------------------- Node as the "browser"

const quick = { ...LIMITS, first: 1_000, close: 300 };
const asBrowser = (code, ...args) => startBrowser(process.execPath, ["-e", code, "--", ...args], quick);
const gone = (child) => child.exitCode !== null || child.signalCode !== null;

test("check-pages: a browser that ends at once is NOT RUN with its reason", async () => {
  const browser = asBrowser("process.stderr.write('no display here'); process.exit(1)");
  await assert.rejects(firstAnswer(browser, quick), /did not start: the browser ended: no display here/);
  assert.equal(existsSync(browser.profile), false);
});

test("check-pages: a browser that never answers is ended, and its profile deleted", async () => {
  const browser = asBrowser("setInterval(() => {}, 1000)");
  await assert.rejects(firstAnswer(browser, quick), /did not start: no answer to Browser\.getVersion within 1 s/);
  assert.equal(gone(browser.child), true);
  assert.equal(existsSync(browser.profile), false);
});

test("check-pages: a helper that still holds the error pipe does not hold up the end", { timeout: 30_000 }, async (t) => {
  // Hooks run in the order they were added: this one reads the note before its folder goes.
  let note = null;
  t.after(() => {
    if (note && existsSync(note)) process.kill(Number(readFileSync(note, "utf8")));
  });
  note = join(tempDir(t), "helper.pid");
  const code = `const helper = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: ["ignore", "ignore", "inherit"] });
    require("node:fs").writeFileSync(process.argv[1], String(helper.pid)); helper.unref(); process.exit(0);`;
  const browser = asBrowser(code, note);
  await assert.rejects(firstAnswer(browser, { ...quick, first: 20_000 }), /did not start: the browser ended/);
  assert.equal(browser.child.stdio.slice(2).every((pipe) => pipe.destroyed), true);
  assert.equal(existsSync(browser.profile), false);
});

test("check-pages: the script exits 2 for a browser or a page that is not there", (t) => {
  const dir = write(tempDir(t), { "a.html": "x" });
  for (const [args, reason] of [
    [["--level", "full", "--browser", join(dir, "no-browser"), join(dir, "a.html")], /NOT RUN: no browser at .*no-browser/],
    [["--level", "full", join(dir, "none.html")], /NOT RUN: no such page: .*none\.html/],
  ]) {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, reason);
  }
});

// -------------------------------------------------------------------------- with a real browser

const html = (body, css = "") => `<!doctype html><meta charset="utf-8"><title>t</title><style>body { margin: 0; font: 16px sans-serif } ${css}</style><body>${body}</body>`;

const PAGES = {
  "faulty.html": html(
    `<a href="#m" id="menu">Menu</a>
     <div class="wide">Wide row</div>
     <div style="height: 0"><div id="floating" style="position: absolute; width: 1400px">Floating</div></div>
     <div id="cutpx" style="height: 24px; overflow: hidden; font-size: 16px">Sized in px</div>
     <div id="cutrem" style="height: 24px; overflow: hidden; font-size: 1rem">Sized in rem</div>
     <span id="long" style="display: block; width: 150px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis">Nguyen Thi Minh Khai of the long name</span>
     <a href="#h" id="help" style="outline: none">Help</a>
     <button id="save" style="position: fixed; bottom: 10px; left: 10px">Save</button>
     <nav id="bar" style="position: fixed; bottom: 0; left: 0; width: 100%; height: 60px; background: #ccc">Home Orders</nav>
     <button id="early" tabindex="1">Early</button>
     <a href="#l" id="lost" style="position: absolute; left: -500px">Lost</a>
     <div id="phonecut" style="transform: translateZ(0); width: 100px; height: 40px; overflow: hidden"><div style="position: fixed; top: 0; left: 0; white-space: nowrap">Fixed words that run on</div></div>
     <div id="card" style="height: 44px; overflow: hidden"><div style="line-height: 1.5">Title</div><p style="position: relative; margin: 0; line-height: 1">Pushed below</p></div>
     <div id="slider" style="width: 200px; overflow: hidden"><div style="display: flex; transform: translateX(-100%)"><div style="flex: 0 0 100%">One</div><div style="flex: 0 0 100%; white-space: nowrap">Second slide words that run far past the slider edge</div></div></div>`,
    ".wide { width: 1500px }",
  ),
  "clipped.html": html(`<div id="hiddenwide" style="width: 1500px">Cut off</div>`, "html, body { overflow-x: hidden }"),
  "tall.html": html(`<div style="overflow: auto; height: 200px"><div style="height: 6000px">Long list</div></div>`),
  "auto.html": html(`<a href="#f" id="first" style="outline: none">First</a><input id="q" autofocus aria-label="Search"><button id="b">Go</button>`),
  "datetime.html": html(`<input type="datetime-local" id="when" aria-label="When"><button id="after">After</button>`),
  "buttons.html": html(`<iframe id="frame" srcdoc="${"<button>x</button>".repeat(8)}"></iframe><button id="after">After</button>`),
  "trap.html": html(`<input id="trap" aria-label="Trap" onkeydown="event.preventDefault()"><button id="after">After</button>`),
  "switched.html": html(`<div class="phone" style="display: none; width: 390px">Hidden phone</div><div class="phone" style="width: 390px"><div style="width: 600px">Shown phone</div></div>`),
  "area.html": html(
    `<main style="overflow-y: auto; height: 300px"><table style="width: 1600px"><tr><td>Order</td></tr></table></main>
     <div id="both" style="overflow: auto; height: 60px"><div id="big" style="width: 1600px; height: 300px">Both ways</div></div>`,
  ),
  "good.html": html(
    `<span style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap">Words for screen readers only</span>
     <div style="display: flex; gap: 8px; overflow-x: auto"><div style="flex: 0 0 600px">Card one</div><div style="flex: 0 0 600px">Card two</div><div style="flex: 0 0 600px">Card three</div></div>
     <dialog style="width: 3000px">A closed dialog</dialog>
     <div style="width: 100px; height: 60px; overflow: hidden"><img alt="Photo" width="300" height="200" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"></div>
     <label style="position: relative; display: inline-block; padding: 10px"><input type="checkbox" id="agree" style="position: absolute; opacity: 0">Agree</label>
     <input type="date" id="when" aria-label="When">
     <button id="go">Go</button>
     <div style="overflow: hidden; position: relative; height: 40px"><nav style="position: absolute; top: 0; left: 0; width: 100px; transform: translateX(-100%)">Parked menu</nav></div>`,
    "#go { outline: none; background: #eee; transition: background-color 5s } #go:focus { background: #fc0 }",
  ),
  "states.html": html(
    `<div id="place"></div><script>addEventListener("load", () => {
       document.getElementById("place").innerHTML = location.hash === "#wide"
         ? '<div id="toowide" style="width: 1500px">Too wide</div>'
         : '<div id="clipped" style="width: 40px; overflow: hidden; white-space: nowrap">Clipped words here</div>';
     });</script>`,
  ),
  "broken.html": `<!doctype html><link rel="stylesheet" href="missing.css"><img alt="p" src="http://drawing.invalid/p.png"><script>nothing.here();</script><div id="still" style="width: 1500px">Still measured</div>`,
  "framed.html": html(
    `<a href="#o">Outside link</a>
     <div style="width: 2000px">Outside wide</div>
     <div style="width: 50px; overflow: hidden; white-space: nowrap">Outside cut words</div>
     <div class="phone" style="width: 390px; height: 700px"><div id="inwide" style="width: 600px">Inside wide</div><a href="#i">Inside link</a></div>`,
  ),
  "parked.html": html(`<nav style="transform: translateX(100%)"><div>Parked drawer</div></nav>`, "html, body { overflow-x: hidden }"),
  "held.html": html(`<div class="phone" style="width: 390px"><a href="#i">Inside link</a></div><input aria-label="Outside trap" onkeydown="event.preventDefault()">`),
  "hang.html": html(`<script>for (;;) {}</script>`),
};

// The pages lie in a folder with a space and an accent; the script's temporary folder is short.
function site(t) {
  const dir = join(tempDir(t), "bản vẽ");
  mkdirSync(dir);
  return write(dir, PAGES);
}

function run(t, level, addresses, more = []) {
  const dir = site(t);
  const temp = tempDir(t, "pt-");
  const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp };
  const r = spawnSync(process.execPath, [script, "--level", level, ...more, ...addresses.map((a) => join(dir, a))], { encoding: "utf8", env, timeout: 120_000 });
  return { ...r, temp, block: blocks(r.stdout, dir) };
}

// The lines of each address, by its file name and state.
function blocks(report, dir) {
  const found = {};
  let at = null;
  for (const line of report.split("\n")) {
    if (line.startsWith("  ")) found[at] += `${line}\n`;
    else if (line.startsWith(dir)) {
      at = basename(line);
      found[at] = "";
    }
  }
  return found;
}

test("check-pages: a full check names each fault and nothing on a sound page", withBrowser, (t) => {
  const r = run(t, "full", ["faulty.html", "area.html", "good.html", "states.html#wide", "states.html#cut", "broken.html", "clipped.html", "tall.html", "parked.html"]);
  assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);

  const faulty = r.block["faulty.html"];
  assert.match(faulty, /runs off the screen: div\.wide "Wide row" \[320, 390, 768, 1280, 390-text200\]/);
  assert.match(faulty, /runs off the screen: div#floating/);
  assert.match(faulty, /cut text: div#cutpx "Sized in px" \[390-text200\]/);
  assert.match(faulty, /cut text: div#cutrem "Sized in rem" \[390-text200\]/);
  assert.match(faulty, /shortened with an ellipsis: span#long/);
  assert.match(faulty, /Tab at 390: button#early "Early" -> a#menu "Menu" -> a#help "Help" -> button#save "Save"/);
  assert.match(faulty, /Tab at 1280: the same order/);
  assert.match(faulty, /covered on focus\?: button#save "Save", by nav#bar "Home Orders" \[390, 1280\]/);
  assert.match(faulty, /no visible focus\?: a#help "Help" \[390, 1280\]/);
  assert.doesNotMatch(faulty, /no visible focus\?: (button|a#menu)/);
  assert.match(faulty, /out of view on focus\?: a#lost "Lost" \[390, 1280\]/);
  // A transformed box holds its fixed children, so it does cut them.
  assert.match(faulty, /cut text: div#phonecut/);
  // Text pushed out by its neighbours, and a moved track whose visible part is cut, are not parked.
  assert.match(faulty, /cut text: div#card [^\n]*\[390-text200\]/);
  assert.match(faulty, /cut text: div#slider /);
  assert.match(r.block["parked.html"], /^  nothing found\n/);
  assert.match(r.block["clipped.html"], /runs off the screen: div#hiddenwide/);
  assert.match(r.block["tall.html"], /picture shows the first 4000 px \[320\]/);

  assert.match(r.block["area.html"], /scrolls sideways\?: main "Order", by td "Order"/);
  assert.match(r.block["area.html"], /scrolls sideways\?: div#both "Both ways", by div#big/);

  const good = r.block["good.html"];
  // A recent Chrome reaches the row of cards by the Tab key itself; a date field takes it several times.
  assert.match(good, /^  nothing found\n  Tab at 390: (?:div "Card one[^\n]*? -> )?input#agree[^\n]* -> input#when[^\n]* -> button#go "Go"\n  Tab at 1280: the same order\n$/);

  assert.match(r.block["states.html#wide"], /runs off the screen: div#toowide/);
  assert.doesNotMatch(r.block["states.html#wide"], /clipped/);
  assert.match(r.block["states.html#cut"], /cut text: div#clipped/);
  assert.doesNotMatch(r.block["states.html#cut"], /toowide/);

  const broken = r.block["broken.html"];
  assert.match(broken, /script error: .*nothing is not defined/);
  assert.match(broken, /not loaded: missing\.css/);
  assert.match(broken, /not loaded: http:\/\/drawing\.invalid\/p\.png/);
  assert.match(broken, /runs off the screen: div#still/);

  const pictures = /^Pictures: (.*)$/m.exec(r.stdout)[1];
  const small = readdirSync(pictures).find((name) => name === "01-faulty-320.png");
  assert.ok(small, readdirSync(pictures).join(" "));
  assert.equal(readFileSync(join(pictures, small)).readUInt32BE(16), 320);
  assert.equal(readFileSync(join(pictures, "08-tall-320.png")).readUInt32BE(20), 4000);
  assert.ok(readdirSync(pictures).includes("04-states-wide-390-text200.png"));
  assert.deepEqual(readdirSync(r.temp).filter((name) => name.startsWith("portolan-")), [basename(pictures)]);
});

test("check-pages: the Tab order passes a focus from the start and a field that keeps it", withBrowser, (t) => {
  const r = run(t, "full", ["auto.html", "datetime.html", "buttons.html", "trap.html"]);
  const auto = r.block["auto.html"];
  assert.match(auto, /Tab at 390: input#q "Search" -> button#b "Go" -> a#first "First"\n/, `${r.stdout}${r.stderr}`);
  assert.match(auto, /no visible focus\?: a#first "First" \[390, 1280\]/);
  assert.match(r.block["datetime.html"], /Tab at 390: input#when[^\n]* -> button#after "After"\n/);
  assert.match(r.block["buttons.html"], /Tab at 390: iframe#frame -> button#after "After"\n/);
  assert.match(r.block["trap.html"], /Tab at 390: input#trap "Trap" -> \(stopped: the focus stays on input#trap "Trap"\)\n/);
});

test("check-pages: a frame whose first match is not shown is not checked", withBrowser, (t) => {
  const r = run(t, "wireframe", ["switched.html"], ["--frame", ".phone"]);
  assert.equal(r.status, 2, `${r.stdout}${r.stderr}`);
  assert.match(r.block["switched.html"], /^  not checked: the first match of --frame \.phone is not shown\n$/);
});

test("check-pages: a wireframe is checked for the widths only", withBrowser, (t) => {
  const r = run(t, "wireframe", ["faulty.html"]);
  assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /runs off the screen: div\.wide "Wide row" \[320, 390, 768, 1280\]/);
  assert.doesNotMatch(r.stdout, /Tab at|text200|cut text: div#cut/);
});

test("check-pages: with a frame only what stands inside it is checked and printed", withBrowser, (t) => {
  const r = run(t, "full", ["framed.html", "held.html"], ["--frame", ".phone"]);
  // What keeps the focus outside the box stops the order without being named.
  assert.match(r.block["held.html"], /Tab at 1280: a "Inside link" -> \(stopped\)\n/, `${r.stdout}${r.stderr}`);
  assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /runs off the screen: div#inwide "Inside wide" \[1280, 1280-text200\]/);
  assert.match(r.stdout, /Tab at 1280: a "Inside link"\n/);
  assert.doesNotMatch(r.stdout, /Outside|Tab at 390/);
});

test("check-pages: a page that never answers is named, and the next one is checked", withBrowser, async (t) => {
  const dir = site(t);
  const options = parseArgs(["--level", "wireframe", join(dir, "hang.html"), join(dir, "good.html")]);
  const { text, code } = await checkPages(options, { ...LIMITS, load: 4_000, answer: 4_000 });
  const pictures = /^Pictures: (.*)$/m.exec(text)?.[1];
  if (pictures) t.after(() => rmSync(pictures, { recursive: true, force: true }));
  assert.equal(code, 2, text);
  assert.match(blocks(text, dir)["hang.html"], /not checked: (the page did not load|no answer to [A-Za-z.]+) within 4 s/);
  assert.equal(blocks(text, dir)["good.html"], "  nothing found\n");
});
