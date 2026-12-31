#!/usr/bin/env node
// skills/design/scripts/check-pages.mjs
// Dependency-free check of the pages of a drawing in the installed Chrome or Edge. It opens each
// page at several widths, reports what runs off the screen, scrolls sideways or is cut, follows the
// Tab key, and takes a picture of every size.
//
//   node check-pages.mjs --level <wireframe|full> [--frame "<CSS selector>"] [--browser "<path>"]
//     "<page.html>[#state]" ...
//
// The report goes to stdout. The pictures go to a new portolan-pages- folder in the system's
// temporary folder, which stays. The browser gets a temporary profile that is deleted, talks over
// pipes (no port) and can look up no host name. Nothing is written into the drawing.
//
// Limits: it does not see two texts lying over each other, contrast (that of the focus sign
// included), what is below the edge of a scroll area of fixed height in a picture, controls inside
// an iframe on the page, content that runs off the left side of a right-to-left page, whether the
// Tab order is right, or how another browser engine or a real device shows the page. Somebody still
// looks at the pictures and the order.
//
// Exit codes: 0 all checked and nothing found; 3 all checked and something found, an ellipsis or a
// suspected point included; 2 NOT RUN, wholly (the reason is on stderr) or for some addresses (each
// has a "not checked" line in the report).
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join, posix, resolve, win32 } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export class CheckError extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}

export const LIMITS = { first: 30_000, load: 10_000, answer: 10_000, run: 540_000, close: 5_000 };
const SETTLE = 150;
const TALLEST = 4000;
const MOST_TABS = 100;
const MOST_NAMED = 5;
const MOST_STAYS = 50;

// ---------------------------------------------------------------------------------- arguments

// An address is split after its first .html or .htm that is followed by "#" or the end.
export function splitAddress(address) {
  const m = /^(.*?\.html?)(?=#|$)(.*)$/is.exec(address);
  return m ? { path: m[1], state: m[2].slice(1) } : { path: address, state: "" };
}

export function parseArgs(argv) {
  const options = { level: null, frame: null, browser: null, pages: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      const { path, state } = splitAddress(arg);
      let isFile = false;
      try {
        isFile = statSync(path).isFile();
      } catch {
        // Reported below.
      }
      if (!isFile) throw new CheckError(`no such page: ${path}`);
      const url = pathToFileURL(resolve(path));
      url.hash = state;
      options.pages.push({ address: arg, file: basename(path), state, url: url.href });
      continue;
    }
    const key = arg.slice(2);
    if (!["level", "frame", "browser"].includes(key)) throw new CheckError(`unknown option: ${arg}`);
    const value = argv[++i];
    if (value === undefined || value === "" || value.startsWith("--")) throw new CheckError(`${arg} needs a value`);
    options[key] = value;
  }
  if (!["wireframe", "full"].includes(options.level)) throw new CheckError("--level must be wireframe or full");
  if (options.pages.length === 0) throw new CheckError("no page given");
  return options;
}

// ------------------------------------------------------------------------- browser and sizes

export function browserPlaces(platform, env, home) {
  if (platform === "win32") {
    const folders = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(Boolean);
    return ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"].flatMap((exe) => folders.map((f) => win32.join(f, exe)));
  }
  if (platform === "darwin") {
    return ["Google Chrome.app/Contents/MacOS/Google Chrome", "Microsoft Edge.app/Contents/MacOS/Microsoft Edge"].flatMap((app) =>
      ["/Applications", posix.join(home, "Applications")].map((f) => posix.join(f, app)),
    );
  }
  const folders = (env.PATH ?? "").split(":").filter(Boolean);
  return ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable"].flatMap((name) =>
    folders.map((f) => posix.join(f, name)),
  );
}

export function findBrowser(platform = process.platform, env = process.env, home = homedir(), exists = existsSync) {
  return browserPlaces(platform, env, home).find((p) => exists(p)) ?? null;
}

const size = (name, width, height, text200 = false) => ({ name, width, height, text200 });
const W320 = size("320", 320, 640);
const W390 = size("390", 390, 844);
const W768 = size("768", 768, 1024);
const W1280 = size("1280", 1280, 800);

// The sizes of one page, and the names of those at which the Tab key is followed.
export function sizesFor(level, frame, file) {
  const full = level === "full";
  if (file === "index.html" || file === "looks.html") return { sizes: [W1280], tab: [] };
  if (frame) return { sizes: full ? [W1280, size("1280-text200", 1280, 800, true)] : [W1280], tab: full ? ["1280"] : [] };
  return { sizes: full ? [W320, W390, W768, W1280, size("390-text200", 390, 844, true)] : [W320, W390, W768, W1280], tab: full ? ["390", "1280"] : [] };
}

// ------------------------------------------------------------------------------------- report

const KINDS = ["script error", "not loaded", "runs off the screen", "scrolls sideways?", "cut text", "shortened with an ellipsis"];
const FOCUS_KINDS = ["covered on focus?", "out of view on focus?", "no visible focus?"];

// The lines of one kind: each element once with all its sizes, and how many more there were.
function kindLines(findings, kind) {
  const bySize = new Map();
  for (const f of findings.filter((x) => x.kind === kind)) {
    if (!bySize.has(f.size)) bySize.set(f.size, new Set());
    bySize.get(f.size).add(f.text);
  }
  const named = new Map();
  const more = new Map();
  for (const [at, texts] of bySize) {
    for (const text of [...texts].slice(0, MOST_NAMED)) named.set(text, [...(named.get(text) ?? []), at]);
    const left = texts.size - MOST_NAMED;
    if (left > 0) more.set(left, [...(more.get(left) ?? []), at]);
  }
  const at = (sizes) => (sizes[0] === null ? "" : ` [${sizes.join(", ")}]`);
  return [
    ...[...named].map(([text, sizes]) => `  ${kind}: ${text}${at(sizes)}`),
    ...[...more].map(([n, sizes]) => `  ${kind}: and ${n} more${at(sizes)}`),
  ];
}

function tabLines(tabs) {
  const lines = tabs.map(({ order, capped, stuck }) => {
    const held = stuck === true ? "(stopped)" : `(stopped: the focus stays on ${stuck})`;
    const end = stuck ? held : capped ? `(stopped after ${MOST_TABS})` : null;
    const steps = end ? [...order, end] : order;
    return steps.length === 0 ? "nothing takes the focus" : steps.join(" -> ");
  });
  return tabs.map(({ size: at, order }, i) => `  Tab at ${at}: ${i > 0 && order.length > 0 && lines[i] === lines[0] ? "the same order" : lines[i]}`);
}

// results: [{ address, error, findings: [{ kind, text, size }], tabs: [{ size, order, capped, stuck }], tall: [size] }]
export function formatReport(results, pictures) {
  const lines = [];
  for (const r of results) {
    lines.push(r.address);
    for (const kind of KINDS) lines.push(...kindLines(r.findings, kind));
    if (r.findings.length === 0 && !r.error) lines.push("  nothing found");
    lines.push(...tabLines(r.tabs));
    for (const kind of FOCUS_KINDS) lines.push(...kindLines(r.findings, kind));
    for (const at of r.tall) lines.push(`  picture shows the first ${TALLEST} px [${at}]`);
    if (r.error) lines.push(`  not checked: ${r.error}`);
  }
  if (pictures) lines.push(`Pictures: ${pictures.replaceAll("\\", "/")}`);
  const checked = results.filter((r) => !r.error).length;
  const found = results.filter((r) => r.findings.length > 0).length;
  lines.push(`Checked: ${checked} of ${results.length} addresses. Something found on ${found}.`);
  return { text: `${lines.join("\n")}\n`, code: checked < results.length ? 2 : found > 0 ? 3 : 0 };
}

// ------------------------------------------------------------------------------------ process

const seconds = (ms) => `${Math.round(ms / 100) / 10} s`;

// Starts a program that talks the browser's protocol on the pipes 3 and 4, with a new profile
// folder. Every wait has a limit, and `end` always ends the program and deletes the folder.
export function startBrowser(command, args, limits = LIMITS) {
  const profile = mkdtempSync(join(tmpdir(), "portolan-profile-"));
  let child;
  try {
    child = spawn(command, [...args, `--user-data-dir=${profile}`], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  } catch (e) {
    rmSync(profile, { recursive: true, force: true });
    throw new CheckError(`the browser could not be started (${e.code ?? e.message})`);
  }
  const [, , errors, input, output] = child.stdio;
  const waiting = new Map();
  const listeners = new Set();
  let id = 0;
  let buffer = "";
  let stderr = "";
  let gone = null;
  let deadline = Infinity;

  const fail = (reason) => {
    gone ??= reason;
    for (const w of [...waiting.values()]) w.reject(new CheckError(gone));
  };
  const exited = new Promise((done) => {
    child.once("exit", () => {
      done();
      // What it wrote last may still be on the way.
      const report = () => {
        clearTimeout(timer);
        fail("the browser ended");
      };
      const timer = setTimeout(report, 200);
      if (errors.readableEnded) report();
      else errors.once("end", report);
    });
    child.once("error", (e) => {
      done();
      fail(`the browser could not be started (${e.code ?? e.message})`);
    });
  });
  for (const pipe of [errors, input, output]) pipe?.on("error", () => {});
  errors?.setEncoding("utf8").on("data", (d) => {
    if (stderr.length < 200) stderr += d;
  });
  output?.setEncoding("utf8").on("data", (d) => {
    buffer += d;
    for (let end = buffer.indexOf("\0"); end >= 0; end = buffer.indexOf("\0")) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id === undefined) for (const listen of listeners) listen(message);
      else if (message.error) waiting.get(message.id)?.reject(new CheckError(message.error.message));
      else waiting.get(message.id)?.resolve(message.result);
    }
  });

  // A promise that fails when the program is gone, or after `limit` or at the run's deadline.
  function wait(key, limit, late, begin) {
    return new Promise((done, failed) => {
      if (gone) return failed(new CheckError(gone));
      const left = deadline - Date.now();
      if (left <= 0) return failed(new CheckError("time is up"));
      const settle = (f, value) => {
        clearTimeout(timer);
        waiting.delete(key);
        f(value);
      };
      const timer = setTimeout(() => settle(failed, new CheckError(left < limit ? "time is up" : `${late} within ${seconds(limit)}`)), Math.min(limit, left));
      waiting.set(key, { resolve: (v) => settle(done, v), reject: (e) => settle(failed, e) });
      begin?.();
    });
  }
  function send(method, params = {}, sessionId = undefined, limit = limits.answer) {
    const key = ++id;
    return wait(key, limit, `no answer to ${method}`, () => input.write(`${JSON.stringify({ id: key, method, params, sessionId })}\0`));
  }
  // The next event of this method in this session.
  function next(method, sessionId, limit, late) {
    const key = `event ${++id}`;
    const listen = (m) => {
      if (m.method === method && m.sessionId === sessionId) waiting.get(key)?.resolve(m.params);
    };
    listeners.add(listen);
    return wait(key, limit, late).finally(() => listeners.delete(listen));
  }

  let ending = null;
  async function close() {
    deadline = Infinity;
    if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
      send("Browser.close").catch(() => {});
      const timer = setTimeout(() => child.kill("SIGKILL"), limits.close);
      await exited;
      clearTimeout(timer);
    }
    fail("the browser ended");
    // A helper process of the browser can still hold a pipe.
    for (const pipe of child.stdio) pipe?.destroy();
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      process.stderr.write(`the browser's profile could not be deleted: ${profile}\n`);
    }
  }

  return {
    child,
    profile,
    send,
    next,
    listeners,
    stderr: () => stderr.slice(0, 200).trim(),
    until: (time) => {
      deadline = time;
    },
    end: () => (ending ??= close()),
  };
}

// The first answer shows that the browser runs. Without it, the program is ended.
export async function firstAnswer(browser, limits = LIMITS) {
  try {
    await browser.send("Browser.getVersion", {}, undefined, limits.first);
  } catch (e) {
    await browser.end();
    throw new CheckError(`the browser did not start: ${e.message}${browser.stderr() && `: ${browser.stderr()}`}`);
  }
}

// ----------------------------------------------------------------------- code run in the page
// The functions below are sent to the page as text, so they use only the page and `lib`.

function pageLib() {
  const root = document.documentElement;
  const style = (e) => getComputedStyle(e);
  const clips = (value) => value === "hidden" || value === "clip";
  const scrolls = (value) => value === "auto" || value === "scroll";
  const name = (e) => {
    let tag = e.tagName.toLowerCase();
    if (e.id) tag += `#${e.id}`;
    else if (e.classList.length) tag += `.${e.classList[0]}`;
    const field = /^(input|select|textarea)$/i.test(e.tagName);
    const label = e.getAttribute("aria-label") || e.labels?.[0]?.innerText;
    const text = field ? label || e.value : e.innerText || e.value || label || e.getAttribute("alt");
    const short = [...String(text ?? "").replace(/\s+/g, " ").trim()].slice(0, 30).join("");
    return short ? `${tag} "${short}"` : tag;
  };
  const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true });
  const clippedAway = (c) => /^rect\((\S+), \1, \1, \1\)$/.test(c.clip) || /^inset\((50|100)%/.test(c.clipPath);
  // In a box of at most 2 px that clips it (an element itself needs no clipping), or clipped away.
  const tucked = (e) => {
    for (let a = e; a && a !== root && a !== document.body; a = a.parentElement) {
      const c = style(a);
      if (c.display === "contents" || (c.display === "inline" && a !== e)) continue;
      if (clippedAway(c)) return true;
      const r = a.getBoundingClientRect();
      if (r.width <= 2 && (a === e || c.overflowX !== "visible")) return true;
      if (r.height <= 2 && (a === e || c.overflowY !== "visible")) return true;
    }
    return false;
  };
  const hidden = (e) => !shown(e) || tucked(e);
  const textRects = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
  };
  const inner = (e) => {
    const r = e.getBoundingClientRect();
    const left = r.left + e.clientLeft;
    const top = r.top + e.clientTop;
    return { left, top, right: left + e.clientWidth, bottom: top + e.clientHeight };
  };
  // The innermost elements beyond `right` that nothing between them and `box` scrolls or clips.
  const beyond = (box, right) => {
    const found = [...box.querySelectorAll("*")].filter((e) => {
      if (e === document.body || e === document.head || hidden(e)) return false;
      for (let a = e.parentElement; a && a !== box && a !== root && a !== document.body; a = a.parentElement) {
        if (style(a).overflowX !== "visible") return false;
      }
      let edge = e.getBoundingClientRect().right;
      if (style(e).overflowX === "visible") {
        for (const node of e.childNodes) {
          if (node.nodeType === 3) for (const r of textRects(node)) edge = Math.max(edge, r.right);
        }
      }
      return edge > right + 1;
    });
    return found.filter((e) => !found.some((other) => other !== e && e.contains(other)));
  };
  const screen = (frame) => {
    if (!frame) return { box: root };
    try {
      const box = document.querySelector(frame);
      return box ? { box } : { error: `nothing matches --frame ${frame}` };
    } catch {
      return { error: `--frame is not a valid selector: ${frame}` };
    }
  };
  // Placed or moved, as a closed panel is that is parked out of sight.
  const moved = (e) => ["absolute", "fixed"].includes(style(e).position) || style(e).transform !== "none";
  return { root, style, clips, scrolls, name, hidden, textRects, inner, beyond, screen, moved };
}

// Fonts are ready; then nothing moves any more.
function stillPage() {
  const rules = document.createElement("style");
  rules.textContent = "*, *::before, *::after { scroll-behavior: auto !important; transition: none !important }";
  document.documentElement.append(rules);
  for (const animation of document.getAnimations()) {
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
  }
}

function enlargeText() {
  const all = [...document.querySelectorAll("*")];
  const noted = all.map((e) => parseFloat(getComputedStyle(e).fontSize));
  all.forEach((e, i) => {
    if (e.style && (i === 0 || parseFloat(getComputedStyle(e).fontSize) < noted[i] * 2 - 0.1)) {
      e.style.setProperty("font-size", `${noted[i] * 2}px`, "important");
    }
  });
}

function measurePage(lib, frame) {
  const { root, style, clips, scrolls, name, hidden } = lib;
  const { box, error } = lib.screen(frame);
  if (error) return { error };
  const page = box === root;
  if (!page && hidden(box)) return { error: `the first match of --frame ${frame} is not shown` };
  const all = [box, ...box.querySelectorAll("*")].filter((e) => e !== root && e !== document.body && !hidden(e));
  const found = [];
  const add = (kind, text) => found.push({ kind, text });

  const right = page ? root.clientWidth : lib.inner(box).right;
  const over = (e) => e.scrollWidth > e.clientWidth + 1;
  const wide = over(box);
  // With overflow set on html too, the body clips itself and the page shows no overflow.
  if (wide || (page && over(document.body))) {
    let named = lib.beyond(box, right);
    // When only the body is too wide, what is parked right of the screen is a closed panel.
    const parked = (e) => e !== box && ((lib.moved(e) && e.getBoundingClientRect().left > right - 1) || parked(e.parentElement));
    if (!wide) named = named.filter((e) => !parked(e));
    // Content may stick out of a narrow body and still be on the screen: then nothing is named.
    if (wide && named.length === 0) named.push(page ? document.body : box);
    for (const e of named) add("runs off the screen", name(e));
  }

  for (const e of all) {
    if (e === box || !scrolls(style(e).overflowX) || e.scrollWidth <= e.clientWidth + 1) continue;
    const own = e.getAttribute("style");
    e.style.setProperty("overflow-y", "visible", "important");
    const asked = style(e).overflowX !== "visible";
    if (own === null) e.removeAttribute("style");
    else e.setAttribute("style", own);
    if (asked && e.scrollHeight <= e.clientHeight + 10) continue;
    const by = lib.beyond(e, lib.inner(e).right)[0];
    add("scrolls sideways?", by ? `${name(e)}, by ${name(by)}` : name(e));
  }

  // Each text, as far as the boxes inside `cutter` leave it to be seen on this axis.
  const cuts = (cutter, x) => {
    const edge = lib.inner(cutter);
    const [low, high, overflow] = x ? ["left", "right", "overflowX"] : ["top", "bottom", "overflowY"];
    const walker = document.createTreeWalker(cutter, NodeFilter.SHOW_TEXT);
    // A transform or filter makes the cutter hold, and so cut, its fixed and absolute children.
    const holds = style(cutter).transform !== "none" || style(cutter).filter !== "none";
    const apart = (r) => r.right <= edge.left || r.left >= edge.right || r.bottom <= edge.top || r.top >= edge.bottom;
    // A closed panel is parked: the text's holder and a moved box around it lie wholly outside.
    const parks = (a) => lib.moved(a) && apart(a.getBoundingClientRect());
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const holder = node.parentElement;
      if (!node.data.trim() || hidden(holder)) continue;
      const between = [];
      for (let a = holder; a !== cutter; a = a.parentElement) between.push(a);
      if (between.some((a) => scrolls(style(a)[overflow]))) continue;
      // A fixed box, or an absolute one placed from outside the cutter, is not cut by it.
      const places = between.map((a) => style(a).position);
      const outer = places.findLast((p) => p !== "static");
      if (!holds && (places.includes("fixed") || (outer === "absolute" && style(cutter).position === "static"))) continue;
      if (apart(holder.getBoundingClientRect()) && between.some(parks)) continue;
      const slack = x ? 2 : 0.2 * parseFloat(style(holder).fontSize);
      for (const rect of lib.textRects(node)) {
        let from = rect[low];
        let to = rect[high];
        for (const a of between) {
          if (!clips(style(a)[overflow]) || style(a).display === "inline") continue;
          from = Math.max(from, lib.inner(a)[low]);
          to = Math.min(to, lib.inner(a)[high]);
        }
        if (to > from && (from < edge[low] - slack || to > edge[high] + slack)) return true;
      }
    }
    return false;
  };
  for (const e of all) {
    const c = style(e);
    if (c.display === "inline") continue;
    if ((clips(c.overflowX) && cuts(e, true)) || (clips(c.overflowY) && cuts(e, false))) {
      const meant = c.textOverflow === "ellipsis" || c.webkitLineClamp !== "none";
      add(meant ? "shortened with an ellipsis" : "cut text", name(e));
    }
  }
  return { found };
}

// How much the longest vertical scroll area hides.
function hiddenHeight(lib) {
  let most = lib.root.scrollHeight - innerHeight;
  for (const e of document.querySelectorAll("*")) {
    if (e === lib.root || e === document.body || lib.hidden(e) || !lib.scrolls(lib.style(e).overflowY)) continue;
    most = Math.max(most, e.scrollHeight - e.clientHeight);
  }
  return Math.max(0, Math.ceil(most));
}

// How an element and what may show its focus look now.
function lookOf(e) {
  const near = [e, e.labels?.[0], e.nextElementSibling, e.parentElement, e.parentElement?.parentElement];
  const sides = ["top", "right", "bottom", "left"];
  return JSON.stringify(
    near.map((n) =>
      !n
        ? null
        : [null, "::before", "::after"].map((pseudo) => {
            const c = getComputedStyle(n, pseudo);
            return [
              c.outlineStyle === "none" ? "" : [c.outlineStyle, c.outlineWidth, c.outlineColor, c.outlineOffset],
              ...sides.map((s) => (parseFloat(c.getPropertyValue(`border-${s}-width`)) ? c.getPropertyValue(`border-${s}`) : "")),
              c.boxShadow,
              c.backgroundColor,
              c.backgroundImage,
              c.color,
              c.textDecoration,
              c.opacity,
              c.transform,
            ];
          }),
    ),
  );
}

function noteLooks(lookOf) {
  // No iframe: its focus sign is inside it, where nothing is seen.
  const focusable = "a[href], area[href], button, input, select, textarea, summary, audio[controls], video[controls], [tabindex], [contenteditable]";
  // Noted without the focus, or a neighbour is noted with the sign of the element that had it.
  const start = document.activeElement;
  start?.blur();
  const noted = new Map([...document.querySelectorAll(focusable)].map((e) => [e, lookOf(e)]));
  noted.delete(start);
  start?.focus({ preventScroll: true });
  window.portolanTab = { noted, numbers: new Map() };
}

// The element that has the focus now, or null.
function focused(lib, lookOf, frame) {
  const e = document.activeElement;
  if (!e || e === document.body || e === lib.root) return null;
  const { noted, numbers } = window.portolanTab;
  if (!numbers.has(e)) numbers.set(e, numbers.size);
  const { box } = lib.screen(frame);
  const result = { key: numbers.get(e), name: lib.name(e), inBox: box.contains(e), found: [] };
  if (!result.inBox || lib.hidden(e)) return result;
  const rect = e.getClientRects()[0] ?? e.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const edge = box === lib.root ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : lib.inner(box);
  if (x < Math.max(0, edge.left) || x > Math.min(innerWidth, edge.right) || y < Math.max(0, edge.top) || y > Math.min(innerHeight, edge.bottom)) {
    result.found.push({ kind: "out of view on focus?", text: result.name });
  } else {
    let over = document.elementFromPoint(x, y);
    const own = !over || e.contains(over) || over.contains(e) || [...(e.labels ?? [])].some((l) => l.contains(over));
    if (!own) {
      for (let a = over; a && !a.contains(e); a = a.parentElement) {
        if (["fixed", "sticky", "absolute"].includes(lib.style(a).position)) {
          over = a;
          break;
        }
      }
      result.found.push({ kind: "covered on focus?", text: `${result.name}, by ${lib.name(over)}` });
    }
  }
  if (noted.has(e) && noted.get(e) === lookOf(e)) result.found.push({ kind: "no visible focus?", text: result.name });
  return result;
}

// ------------------------------------------------------------------------------- one address

async function openTab(browser, limits) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  for (const method of ["Page.enable", "Runtime.enable", "Log.enable"]) await send(method);
  await send("Emulation.setScrollbarsHidden", { hidden: true });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  const evaluate = async (expression) => {
    const answer = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (answer.exceptionDetails) {
      const thrown = answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text;
      throw new CheckError(`measuring failed: ${thrown.split("\n")[0]}`);
    }
    return answer.result.value;
  };
  const go = async (url) => {
    const loaded = browser.next("Page.loadEventFired", sessionId, limits.load, "the page did not load");
    loaded.catch(() => {});
    const { errorText } = await send("Page.navigate", { url });
    if (errorText) throw new CheckError(`the page did not load: ${errorText}`);
    await loaded;
  };
  return {
    sessionId,
    send,
    evaluate,
    resize: (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    // A fresh load: an address that differs only by its "#state" would not load the page again.
    async load(url) {
      await go("about:blank");
      await go(url);
      await evaluate("document.fonts.ready.then(() => true)");
      await new Promise((done) => setTimeout(done, SETTLE));
      await evaluate(`(${stillPage})()`);
    },
    close: () => browser.send("Target.closeTarget", { targetId }),
  };
}

// The finding that an event of the page stands for, or null.
function loadFinding({ method, params }) {
  if (method === "Runtime.exceptionThrown") {
    const d = params.exceptionDetails;
    return { kind: "script error", text: (d.exception?.description ?? String(d.exception?.value ?? d.text)).split("\n")[0].slice(0, 200), size: null };
  }
  if (method !== "Log.entryAdded" || params.entry.level !== "error") return null;
  const { source, url, text } = params.entry;
  if (source !== "network" || !url) return { kind: "script error", text: text.split("\n")[0].slice(0, 200), size: null };
  let what = url;
  if (url.startsWith("file:")) {
    try {
      what = basename(fileURLToPath(url));
    } catch {
      // The address itself names it.
    }
  }
  return { kind: "not loaded", text: what.slice(0, 200), size: null };
}

async function followTab(tab, frame, result, at) {
  await tab.evaluate(`(${noteLooks})(${lookOf})`);
  const read = () => tab.evaluate(`(${focused})((${pageLib})(), ${lookOf}, ${JSON.stringify(frame)})`);
  const order = [];
  const seen = new Set();
  const take = (f) => {
    seen.add(f.key);
    if (!f.inBox) return;
    order.push(f.name);
    result.findings.push(...f.found.map((x) => ({ ...x, size: at })));
  };
  let last = await read();
  if (last) take(last);
  // With the focus on something from the start, what stands before it comes after the end.
  const started = last !== null;
  let past = false;
  let repeats = 0;
  let stuck = null;
  while (seen.size < MOST_TABS) {
    for (const type of ["keyDown", "keyUp"]) await tab.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    const f = await read();
    if (!f) {
      // Twice in a row: there is nothing to come back to.
      if (!started || past) break;
      past = true;
      last = null;
      continue;
    }
    past = false;
    // A date field or a frame keeps the focus for several presses.
    if (f.key === last?.key) {
      if (++repeats <= MOST_STAYS) continue;
      // What stands outside the box is not named.
      stuck = f.inBox ? f.name : true;
      break;
    }
    if (seen.has(f.key)) break;
    repeats = 0;
    last = f;
    take(f);
  }
  result.tabs.push({ size: at, order, capped: seen.size >= MOST_TABS, stuck });
}

async function checkAddress(browser, tab, page, options, number, folder, result, limits) {
  const { sizes, tab: tabSizes } = sizesFor(options.level, options.frame, page.file);
  const frame = page.file === "index.html" || page.file === "looks.html" ? null : options.frame;
  const stem = `${String(number).padStart(2, "0")}-${basename(page.file, extname(page.file))}${page.state && `-${page.state}`}`;
  const noted = new Set();
  const listen = (message) => {
    if (message.sessionId !== tab.sessionId) return;
    const finding = loadFinding(message);
    if (finding && !noted.has(`${finding.kind} ${finding.text}`)) {
      noted.add(`${finding.kind} ${finding.text}`);
      result.findings.push(finding);
    }
  };
  browser.listeners.add(listen);
  try {
    for (const s of sizes) {
      await tab.resize(s.width, s.height);
      await tab.load(page.url);
      if (s.text200) await tab.evaluate(`(${enlargeText})()`);
      const { error, found } = await tab.evaluate(`(${measurePage})((${pageLib})(), ${JSON.stringify(frame)})`);
      if (error) throw new CheckError(error);
      result.findings.push(...found.map((x) => ({ ...x, size: s.name })));
      const height = s.height + (await tab.evaluate(`(${hiddenHeight})((${pageLib})())`));
      if (height > s.height) await tab.resize(s.width, Math.min(height, TALLEST));
      const { data } = await tab.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(folder, `${`${stem}-${s.name}`.replace(/[^A-Za-z0-9-]/g, "-")}.png`), Buffer.from(data, "base64"));
      if (height > TALLEST) result.tall.push(s.name);
    }
    for (const s of sizes.filter((x) => tabSizes.includes(x.name) && !x.text200)) {
      await tab.resize(s.width, s.height);
      await tab.load(page.url);
      await followTab(tab, frame, result, s.name);
    }
  } finally {
    browser.listeners.delete(listen);
  }
}

// ---------------------------------------------------------------------------------- whole run

export async function checkPages(options, limits = LIMITS) {
  const command = options.browser ?? findBrowser();
  if (!command) throw new CheckError("no Chrome or Edge found; name one with --browser");
  if (!existsSync(command)) throw new CheckError(`no browser at ${command}`);
  const deadline = Date.now() + limits.run;
  const browser = startBrowser(
    command,
    [
      "--headless=new",
      "--remote-debugging-pipe",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-sync",
      "--use-mock-keychain",
      "--password-store=basic",
      "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "about:blank",
    ],
    limits,
  );
  const stop = () => browser.end().then(() => process.exit(2));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  let folder = null;
  const results = [];
  try {
    await firstAnswer(browser, limits);
    folder = mkdtempSync(join(tmpdir(), "portolan-pages-"));
    browser.until(deadline);
    for (const [i, page] of options.pages.entries()) {
      const result = { address: page.address, error: null, findings: [], tabs: [], tall: [] };
      results.push(result);
      if (Date.now() >= deadline) {
        result.error = "time is up";
        continue;
      }
      let tab = null;
      try {
        tab = await openTab(browser, limits);
        await checkAddress(browser, tab, page, options, i + 1, folder, result, limits);
      } catch (e) {
        result.error = e.message;
      }
      await tab?.close().catch(() => {});
    }
  } finally {
    await browser.end();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    // Removing succeeds only when no picture was made.
    if (folder) {
      try {
        rmdirSync(folder);
        folder = null;
      } catch {
        // It holds the pictures.
      }
    }
  }
  return formatReport(results, folder);
}

async function main() {
  try {
    const { text, code } = await checkPages(parseArgs(process.argv.slice(2)));
    process.stdout.write(text);
    process.exitCode = code;
  } catch (e) {
    process.stderr.write(`NOT RUN: ${e.message}\n`);
    process.exitCode = e instanceof CheckError ? e.code : 2;
  }
}

// Run main() only when this file is the script node was started with. Node resolves symlinks and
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
if (process.platform === "win32" ? invoked.toLowerCase() === self.toLowerCase() : invoked === self) main();
