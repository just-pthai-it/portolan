# Changelog files

- `CHANGELOG.md` at the repo root holds `## [Unreleased]` and an index of released months.
- Each released version lives in the file for the month it was released: `docs/changelog/YYYY-MM.md`, newest release first.
- At release, the release step renames `## [Unreleased]` to `## [x.y.z] — YYYY-MM-DD`, moves that section to the month's file (creating it if needed), adds the month to the index in `CHANGELOG.md`, and leaves an empty `## [Unreleased]`.

## Entry format

- One `###` entry per theme, not per commit: `### <Added|Changed|Fixed|Removed> (<theme>; #<PR or issue>)`.
- Bullets open with a short bold label, such as **What changes for you.**, **Update.**, **Config.**, **Checks.** or **BREAKING:**, and say what changes for the person using Portolan and what, if anything, they must do.
- Keep entries short and public-safe: no local paths, private names or secrets.

## Released months

None yet.
