// hooks/lib/target-path.mjs
// Pure: turn an explicit tool path into a normalized path that the secret policy can match.
// - The flavor follows the host OS (see platform.mjs) and is injectable for tests.
//   It is never guessed from the path text: on POSIX a backslash is an ordinary character.
// - A fully qualified path is normalized ("." and ".." resolved lexically).
// - A relative path is joined to cwd when cwd is fully qualified; otherwise it is normalized as given.
// - win32 drive-less rooted (\x, /x) and drive-relative (C:x) paths are unsupported: they depend
//   on the process's current drive, so they are returned unchanged and checked as given
//   (basename matching still works).
// Nothing touches the file system, so symlinks are not followed.
// Callers must not pass an omitted Grep path here: no path means "search the cwd", which is
// a directory-wide search and a documented gap.
import { hostFlavor, isFullyQualified, isPartiallyQualified } from "./platform.mjs";

export function resolveTarget(target, cwd, flavor = hostFlavor()) {
  if (typeof target !== "string" || target === "") return target;
  if (isPartiallyQualified(target, flavor)) return target;
  if (isFullyQualified(target, flavor)) return flavor.normalize(target);
  if (!isFullyQualified(cwd, flavor)) return flavor.normalize(target);
  return flavor.join(cwd, target);
}
