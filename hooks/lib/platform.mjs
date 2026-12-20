// hooks/lib/platform.mjs
// Path flavor helpers. The flavor follows the host OS (path.win32 on Windows, path.posix
// elsewhere). Every function takes the flavor as a parameter so tests can cover both on any OS.
// Path flavor is never guessed from the path text: on POSIX a backslash is an ordinary character.
import { posix, win32 } from "node:path";

export function hostFlavor(platform = process.platform) {
  return platform === "win32" ? win32 : posix;
}

// win32: only fully qualified paths count as absolute: a drive letter plus a separator
// (C:\x, C:/x) or a UNC path (\\server\share\x). posix: a path starting with "/".
// Device paths (\\?\C:\x, \\.\C:\x) match the UNC shape and are treated as UNC: "?" or "."
// is the "server" and the next segment (for example "C:") the "share".
const WIN_FULLY_QUALIFIED = /^(?:[a-zA-Z]:[\\/]|[\\/]{2}[^\\/]+[\\/]+[^\\/]+)/;

export function isFullyQualified(path, flavor = hostFlavor()) {
  if (typeof path !== "string" || path === "") return false;
  return flavor === win32 ? WIN_FULLY_QUALIFIED.test(path) : posix.isAbsolute(path);
}

// win32 only: drive-less rooted paths (\x, /x) and drive-relative paths (C:x) depend on the
// process's current drive or per-drive directory. Portolan does not resolve them.
export function isPartiallyQualified(path, flavor = hostFlavor()) {
  if (flavor !== win32 || typeof path !== "string" || path === "") return false;
  if (WIN_FULLY_QUALIFIED.test(path)) return false;
  return /^[\\/]/.test(path) || /^[a-zA-Z]:/.test(path);
}

export function pathSegments(path, flavor = hostFlavor()) {
  return path.split(flavor === win32 ? /[\\/]+/ : /\/+/).filter(Boolean);
}
