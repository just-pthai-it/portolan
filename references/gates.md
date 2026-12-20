# Gates

An input gate says what must exist, approved, before work of a given kind starts. An output gate says what must pass before work counts as done.

## Input gates

| Work | Needs before building |
|---|---|
| Any planned build | An approved plan whose phases each have acceptance criteria. |
| UI | Acceptance criteria plus an approved design or wireframe (a file, link or image the owner approved). |
| Backend or API | Acceptance criteria plus an approved API contract: endpoints, request and response shapes, error cases and auth (an OpenAPI file, a typed interface, or a contract section in the decision record). |
| Destructive migration (drops, deletes, irreversible transforms, narrowing a type) | Explicit owner approval of that specific migration. |
| Breaking API change (removing or renaming a field or endpoint, changing a type or a status code clients rely on) | Explicit owner approval of that specific change. |

## What counts as approved

- The owner said so in this session about that exact version. A status line or an entry in `plans/<topic>/decisions.md` records an earlier approval: it is evidence, never authorization, and it does not prove the current content is the approved content. Cook pins each input's hash and asks the owner to confirm that exact set.
- A file existing is not approval. The lead's or a worker's judgment is not approval. A plan's approval covers a destructive migration or a breaking API change only if the plan names that exact change and the owner approved that item.

## When an input is missing

- Stop the work that depends on it, not unrelated work. Say what is missing and who can supply it.
- Never fill the gap with a guess: no invented requirements, endpoints, business rules, permissions or approvals.
- Ask in the owner-question format: [owner-questions.md](owner-questions.md).

## What needs no approval

Reversible implementation choices inside the agreed scope: internal names, file layout, helper functions, test structure. Record notable ones in the report.

## Local files: `plans/` and `.portolan/`

Plans, task decisions, reports and cook's worktrees are private and stay local. The plan skill, cook and a standalone code review follow the same contract before they write anything private. H is cook's helper, `skills/cook/scripts/candidate.mjs` in the plugin, run with `node` (each skill that sends you here gives its full path); exit 0 is OK, 3 is STOP, anything else is NOT RUN. In Git Bash, run it with `MSYS_NO_PATHCONV=1` in front, as those skills write it: otherwise Git Bash rewrites `/.portolan/` and `/plans/` into Windows paths, and the helper refuses them.

1. `H ignore-check --repo "<root>"` writes nothing. It reports the missing lines (`/.portolan/`, `/plans/`), the files already tracked under `.portolan/` and `plans/`, the identity of the root `.gitignore` (`gitignoreId`) and whether it has local changes (`gitignoreDirty`).
2. Anything tracked under either directory: ignoring does not untrack it, and Portolan never untracks it. Resolve it with the owner before writing anything private, or stop. Private files are never written into, or copied to, a tracked path.
3. Missing lines: before writing, show the owner the exact lines, the comment line the helper adds above them (`# Portolan: local plans, reports and worktrees`), and the current identity of the root `.gitignore` (the first 12 characters of `gitignoreId`, or "absent"), and say that the file will be changed and not committed. Only on the owner's yes, run `H ignore-add --repo "<root>" --lines "<the confirmed lines, comma-separated>" --expect-gitignore "<the full gitignoreId behind the identity shown>"`. If the lines or the file changed in the meantime, it writes nothing and exits 3: show the new state and ask again. It keeps existing content and line endings, never commits, and reports a partial edit as a stop. Keep its `after` identity for the tripwire.
4. Check the actual paths before the first write to them: `H path-check --repo "<root>" -- <paths>` with the plan, the decisions file, and each directory with a trailing `/` (the reports directory, the worktree). A rule can ignore a sample path and miss the real one (a partial pattern, or a `!` negation), so placeholders do not count. `reports-init` checks its own directory before creating it.
5. A root `.gitignore` that was already dirty, or that Portolan changed, stays out of later commits unless the owner separately authorizes committing it. Say so in every report that lists the change, and in cook's handoff.

## Output gates

- Required checks: the plan's verification commands, run by the tester on the candidate. Result rule: [report-formats.md](report-formats.md).
- Review: an independent review by portolan:code-reviewer. The author's self-check is labelled as one and never replaces it. No reviewer means the review gate is NOT RUN; no tester means the test gate is NOT RUN.
- Fix rounds and escalation: [qc-rounds.md](qc-rounds.md).
