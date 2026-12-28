# Gates

An input gate says what must exist, approved, before work of a given kind starts. An output gate says what must pass before a cook run's work counts as done.

## Input gates

| Work | Needs before building |
|---|---|
| Any planned build | An approved plan whose phases each have acceptance criteria and stand alone (the plan template's rule). |
| UI (a graphical interface) | Acceptance criteria plus an approved design or wireframe (a file, link or image the owner approved), or the owner's choice to build without one (below). |
| Backend or API | Acceptance criteria plus an approved API contract: endpoints, request and response shapes, error cases and auth (an OpenAPI file, a typed interface, or a contract section in the plan). |
| Destructive migration (drops, deletes, irreversible transforms, narrowing a type) | Explicit owner approval of that specific migration. |
| Breaking API change (a client that was correct before stops working, such as after a removed or renamed field, a changed type, status code or error shape, an optional input made required, new required auth, or fewer allowed values) | Explicit owner approval of that specific change. |

**UI without a design.** Ask the owner once, while planning, unless they already said: draw first, or build without a design? With "draw first", go on with the `design` skill, unless they bring a drawing; the design is a pending gap until they approve one. A small change to an existing screen whose request names the screen and the controls needs no design and no question: it follows the existing look. A new screen or dialog is never a small change. The plan records the choice and where the look comes from, so cook does not ask again. What the owner already said about it, in the request too, is saved with their answers for the planner.

An irreversible change also records its recovery path (backup or rollback) in the plan, next to its approval.

## What counts as approved

- The owner said so in this session about that exact version. A plan's `status` or an entry in the task's `decisions.md` records an earlier approval: it is evidence, never authorization, and it does not prove the current content is the approved content. Cook pins each input's hash and asks the owner to confirm that exact set.
- A file existing is not approval. The lead's or a worker's judgment is not approval. A plan's approval covers a destructive migration or a breaking API change only if the plan names that exact change and the owner approved that item.

## When an input is missing

The lead core's inputs gate applies: only the dependent work stops, and nothing is guessed. A plan records a missing input it can name as a "pending gap" row in its Inputs table, with the phases that wait; it is not an open question. Ask the owner in the owner-question format: [owner-questions.md](owner-questions.md).

## Task folders

Everything Portolan writes for one task lives in one folder, `plans/YYMMDD-HHMM-<slug>/`: the local time the folder was created, then a kebab-case slug, such as `plans/261221-1430-order-export/`. The first skill that writes for a task (a brainstorm or the plan skill) creates it, and later skills reuse it. Its name is the task name cook, its branch and its worktree use.

`plans/` is an ordinary folder. Portolan never changes the project's `.gitignore` and does not care whether `plans/` is ignored or tracked; committing it is the owner's choice, so nothing written there may hold a secret.

H is cook's helper, `skills/cook/scripts/candidate.mjs` in the plugin, run with `node` (each skill that sends you here gives its full command); exit 0 is OK, 3 is STOP, anything else is NOT RUN.

- `plan.md` (the plan, with a `status` in its frontmatter), `decisions.md` (task decisions) and `phases/NN-<slug>.md` (one file per phase), from the plan skill's templates.
- `reports/`, flat. Each report is a new file named `YYMMDD-HHMM-<role>-<subject>.md`: the time it is saved, from the helper's local clock (a label only: nothing orders reports by it); who wrote it (such as `scout`, `planner`, `plan-audit`, `builder`, `tester`, `code-reviewer`, `debugger`, `research`, or `lead` for the lead's own fix lists, ledgers and notes); and the candidate's tree (first 12 characters) or a short kebab-case subject (such as `r1-fixes`), with a suffix such as `-recheck1` where it helps. Nothing in `reports/` is overwritten, edited, renamed or deleted.
  - **Saving.** Save every report through cook's helper H, never by writing into `reports/` yourself: write it to a new draft file in `drafts/`, then run `H report-save --repo "<root>" --task "<task>" --run "<the run id reports-init printed, or none outside a run>" --role "<role>" --subject "<subject>" --from "<draft>"`. It picks the name (adding `-2`, `-3` and so on if it is taken), writes the file without ever overwriting one, then appends the save, with its run, UTC time and content hash, to `reports/order.log`; it prints the name, never the content, and only exit 0 means saved. A ledger (role `lead`, subject `findings-r<N>`) is saved only inside a run. Only the helper appends to `order.log`; the order of its lines is the order of the saves, and a file that is not in it may be cut short.
  - **As returned.** What the lead saves is the worker's report as returned, complete and unedited: its headings, tables, evidence and attribution stay. The only changes are a secret value or token, an environment dump or an unrelated local path, each replaced by what it is and where, and, for an invalid report, a first line saying so. The lead's own notes and status go into the ledger or the step log, never into a saved report, and raw transcripts are never saved. Never copy reports or raw transcripts anywhere else in the repository. A report that redaction leaves unusable as evidence is handled as an invalid report ("Worker failures and stale results" in [qc-rounds.md](qc-rounds.md)).
  - **`step-log.md`.** `reports/step-log.md` is the task's log: one line per step (time, step, file or result), only ever appended to, so its earlier bytes never change. A continued cook run reads there which phase each of its commits finished. It is the one file in `reports/` written directly, never through the helper.
- `drafts/`: the scratch files that reports are saved from (see `reports/`). The helper deletes each one once its report is saved. They are not evidence, and they may be overwritten. Its `approved-<n>/` folders are copies of approved plans: keep them.
- `runs/<run-id>/`, the machine data of one cook run or standalone review: the input manifest and read-only input copies (`inputs/<set id>/`) and the candidate directories (`candidates/`). Nobody redacts its raw diffs and input copies, so it should not be committed. Cook's helper creates each run directory exclusively and each candidate directory fresh, and refuses to reuse one; that is why this data keeps its own folder per run instead of joining the shared, flat `reports/`. Workers never write there.
- A folder under `plans/` whose name does not have this form (the earlier `plans/<topic>/` layout) is left as it is: nothing moves, renames or rewrites it, and cook does not run from it. Ask the owner whether to plan the task again in a new task folder.

## Output gates

- Each phase, before its commit: its required checks pass, and portolan:code-reviewer has reviewed its change independently. The one exception, here and for the whole change: "Pre-existing problems" in [qc-rounds.md](qc-rounds.md).
- The whole change, before the last commit: every required check of the plan, run by portolan:tester, then an independent review by portolan:code-reviewer. Result rule: [result-rule.md](result-rule.md).
- Fix rounds, escalation and missing workers: [qc-rounds.md](qc-rounds.md).
