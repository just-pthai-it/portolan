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

An irreversible change also records its recovery path (backup or rollback) in the plan, next to its approval.

## What counts as approved

- The owner said so in this session about that exact version. A plan's `status` or an entry in the task's `decisions.md` records an earlier approval: it is evidence, never authorization, and it does not prove the current content is the approved content. Cook pins each input's hash and asks the owner to confirm that exact set.
- A file existing is not approval. The lead's or a worker's judgment is not approval. A plan's approval covers a destructive migration or a breaking API change only if the plan names that exact change and the owner approved that item.

## When an input is missing

The lead core's inputs gate applies: only the dependent work stops, and nothing is guessed. A plan records a missing input it can name as a "pending gap" row in its Inputs table, with the phases that wait; it is not an open question. Ask the owner in the owner-question format: [owner-questions.md](owner-questions.md).

## Local files: `plans/` and `.portolan/`

Plans, task decisions, reports and cook's worktrees are private and stay local. The plan skill, cook and a standalone code review follow the same contract before they write anything private. H is cook's helper, `skills/cook/scripts/candidate.mjs` in the plugin, run with `node` (each skill that sends you here gives its full path); exit 0 is OK, 3 is STOP, anything else is NOT RUN. In Git Bash, run it with `MSYS_NO_PATHCONV=1` in front, as those skills write it: otherwise Git Bash rewrites `/.portolan/` and `/plans/` into Windows paths, and the helper refuses them.

1. `H ignore-check --repo "<root>"` writes nothing. It reports the missing lines (`/.portolan/`, `/plans/`), the files already tracked under `.portolan/` and `plans/`, the identity of the root `.gitignore` (`gitignoreId`) and whether it has local changes (`gitignoreDirty`).
2. Anything tracked under either directory: ignoring does not untrack it, and Portolan never untracks it. Resolve it with the owner before writing anything private, or stop. Private files are never written into, or copied to, a tracked path.
3. Missing lines: before writing, show the owner the exact lines, the comment line the helper adds above them (`# Portolan: local plans, reports and worktrees`), and the current identity of the root `.gitignore` (the first 12 characters of `gitignoreId`, or "absent"), and say that the file will be changed and not committed. Only on the owner's yes, run `H ignore-add --repo "<root>" --lines "<the confirmed lines, comma-separated>" --expect-gitignore "<the full gitignoreId behind the identity shown>"`. If the lines or the file changed in the meantime, it writes nothing and exits 3: show the new state and ask again. It keeps existing content and line endings, never commits, and reports a partial edit as a stop. Keep its `after` identity for the tripwire.
4. Check the actual paths before the first write to them: `H path-check --repo "<root>" -- <paths>` with the plan, the decisions file, and each directory with a trailing `/` (the task's `phases/`, `reports/` and `drafts/` folders, the run directory, the worktree). A rule can ignore a sample path and miss the real one (a partial pattern, or a `!` negation), so placeholders do not count. `reports-init` checks its own directory before creating it.
5. A root `.gitignore` that was already dirty, or that Portolan changed, stays out of later commits unless the owner separately authorizes committing it. Say so in every report that lists the change, and in cook's handoff.

## Task folders

Everything Portolan writes for one task lives in one folder, `plans/YYMMDD-HHMM-<slug>/`: the local time the folder was created, then a kebab-case slug, such as `plans/261221-1430-order-export/`. The first skill that writes for a task (a brainstorm or the plan skill) creates it, and later skills reuse it. Its name is the task name cook, its branch and its worktree use.

- `plan.md` (the plan, with a `status` in its frontmatter), `decisions.md` (task decisions) and `phases/NN-<slug>.md` (one file per phase), from the plan skill's templates.
- `reports/`, flat. Each report is a new file named `YYMMDD-HHMM-<role>-<subject>.md`: the time it is saved, from the helper's local clock (a label only: nothing orders reports by it); who wrote it (such as `scout`, `planner`, `plan-audit`, `builder`, `tester`, `code-reviewer`, `debugger`, `research`, or `lead` for the lead's own fix lists, ledgers and notes); and the candidate's tree (first 12 characters) or a short kebab-case subject (such as `r1-fixes`), with a suffix such as `-recheck1` where it helps. Nothing in `reports/` is overwritten, edited, renamed or deleted.
  - **Saving.** Save every report through cook's helper H, never by writing into `reports/` yourself: write it to a new draft file in `drafts/`, then run `H report-save --repo "<root>" --task "<task>" --run "<the run id reports-init printed, or none outside a run>" --role "<role>" --subject "<subject>" --from "<draft>"`. It picks the name (adding `-2`, `-3` and so on if it is taken), writes the file without ever overwriting one, then appends the save, with its run, UTC time and content hash, to `reports/order.log`; it prints the name, never the content, and only exit 0 means saved. A ledger (role `lead`, subject `findings-r<N>`) is saved only inside a run. Only the helper appends to `order.log`, and the order of its lines is the order a gates-only re-entry reads.
  - **The check.** The helper's `carry-list` checks the folder at cook's end-of-run step, for every result and before any commit, and at a re-entry. It stops on a `.md` file that is not in `order.log` (a save cut off between its file and its log line, or a file written by hand; either may be incomplete), on a saved file that is missing or changed, and on a malformed log. It ignores and lists only files that cannot be reports (dotfiles, `Thumbs.db`, `desktop.ini`, files that are not `.md`, folders). A report another session saves during a run is read at the next re-entry, not by that run.
  - **After a stop.** Nothing repairs the folder automatically: never edit or delete the log or a report. Tell the owner what the check printed and the condition to go on: the owner restores the folder by hand, or the work is planned as a new task. That is a condition, never an option or a step you offer, describe or run.
  - **`step-log.md`.** `reports/step-log.md` is the task's log: one line per step (time, step, file or result), only ever appended to, so its earlier bytes never change. It is the one file in `reports/` written directly, never through the helper.
- `drafts/`: the scratch files that reports are saved from (see `reports/`). They are not evidence: nothing reads them for a re-entry, and they may be overwritten.
- `runs/<run-id>/`, the machine data of one cook run or standalone review: the input manifest and read-only input copies (`inputs/<set id>/`), the candidate directories (`candidates/`) and cook's handoff. Cook's helper creates each run directory exclusively and each candidate directory fresh, and refuses to reuse one; that is why this data keeps its own folder per run instead of joining the shared, flat `reports/`. Workers never write there.
- A folder under `plans/` whose name does not have this form (the earlier `plans/<topic>/` layout) is left as it is: nothing moves, renames or rewrites it, and cook does not run from it. Ask the owner whether to plan the task again in a new task folder.

## Output gates

- Required checks: the plan's verification commands, run by the tester on the candidate. Result rule: [report-formats.md](report-formats.md).
- Review: an independent review by portolan:code-reviewer.
- Fix rounds, escalation and missing workers: [qc-rounds.md](qc-rounds.md).
