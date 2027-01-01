# Skill index

A lookup for maintainers and for anyone who asks what Portolan contains. Nothing loads this file: no core, skill or agent links it, and it is never injected. Each skill's `SKILL.md` and each agent file are the source of truth; when this index disagrees with one of them, the index is wrong and is corrected.

Portolan's skills are invoked as `portolan:<name>` (by the user as `/portolan:<name>`). Agents are dispatched by full name, such as `portolan:builder`.

## Skills

| Skill | Invoked by | Runs | Purpose |
|---|---|---|---|
| `plan` | model or user | lead, then `portolan:planner` | Owner Q&A, then a phased plan in a task folder `.portolan/tasks/<YYMMDD-HHMM-slug>/`. |
| `scout` | model or user | forked Explore subagent | Read-only code map for a question. |
| `cook` | user only (`/portolan:cook`) | lead | Build an approved plan phase by phase in a worktree, with a reviewed local commit per phase and the test and review gates on the whole change before the last one; continue a stopped run. |
| `build` | model or user | lead for small direct work; preloaded by `portolan:builder` | How code and tests are written, with rules for graphical interfaces (`skills/build/references/ui.md`, also used by the reviewer); for the lead, also how small direct work is done. |
| `test` | model or user | `portolan:tester`, or the lead | Run required checks; PASS, FAIL or NOT RUN with evidence. |
| `code-review` | model or user | `portolan:code-reviewer` | Independent review with findings by severity. |
| `fix` | model or user | `portolan:builder`, or the lead for a small list | Scoped fixes for listed failures and findings; for the lead, also comments on a pull request (`skills/fix/references/pr-comments.md`): checked by `portolan:code-reviewer`, picked by the owner. |
| `debug` | model or user | lead inline, or `portolan:debugger` | Root cause from evidence before changing code. |
| `research` | model or user | forked general-purpose subagent | Web and doc research with public-safe queries, for the project's version first; every material claim sourced and dated. |
| `git` | model or user | lead | Commits of work outside cook and on a branch cook has finished, push, pull request, replies to its comments, updating a branch from `main` (`skills/git/references/update-branch.md`), merge, cleanup and release, each step on the owner's yes. Cook's own commits follow `skills/cook/references/commit.md`. |
| `docs` | model or user | lead, or `portolan:builder` in cook | Documentation a change needs, reviewed with the candidate; a check of existing docs on request, reported before anything is edited (lead); `init` creates a starting doc set from what the repository shows (lead, standalone). |
| `brainstorm` | model or user | lead | What to build and, where a choice matters, how, with the owner, one question per message; ends by suggesting `plan`. |
| `spec` | model or user | lead; for a review, then `portolan:spec-reviewer` | One approved requirements text in `docs/specs/`, from an analyst's documents, the owner's answers or existing code; asks about every gap and contradiction; later calls look for newer originals; on request or at an approval, an independent review of the spec. |
| `design` | model or user | lead, then `portolan:designer` | Linked HTML drawings of the screens in `docs/design/`, as a wireframe or with the full look; the owner approves them by screen. |
| `note` | model or user, only on the owner's request | lead | Save notes, issues and security items as local files under `.portolan/`; list the open ones; mark one done. |

## Agents

| Agent | Preloads | Tools | Role |
|---|---|---|---|
| `portolan:planner` | `portolan:plan` | Read, Grep, Glob, Write, Edit, Bash, Skill | Writes the plan; never commits it. |
| `portolan:designer` | none | inherited, without Agent | Draws the screens and looks at them in the installed browser; never approves them. |
| `portolan:builder` | `portolan:build` | inherited, without Agent | Implements the brief's scope in cook's worktree; fixes with `portolan:fix`. |
| `portolan:tester` | `portolan:test` | inherited, without Agent | Runs checks; never edits tests or source (behavioral rule). |
| `portolan:code-reviewer` | `portolan:code-review` | Read, Grep, Glob | Independent review, and the optional plan audit; never the author. |
| `portolan:spec-reviewer` | none | Read, Grep, Glob | Independent review of a spec, whole or what changed; runs on the session's model and effort. |
| `portolan:debugger` | `portolan:debug` | inherited, without Agent | Root cause for larger bugs. |

## Shared references

- [brief-template.md](brief-template.md): the brief every worker gets, and the rules for the lead and the worker.
- [result-rule.md](result-rule.md): how checks and gates add up to PASS, PARTIAL or FAIL.
- [builder-report.md](builder-report.md): the builder's report. The other workers' formats are in the skill each agent preloads or in the agent file; cook's own reports are in `skills/cook/references/run-reports.md`.
- [owner-questions.md](owner-questions.md): the format the lead uses to ask the owner.
- [qc-rounds.md](qc-rounds.md): the checks after every worker, fix-round counting, worker failures, sorting findings, rechecks, the end-of-run batch and the ledger.
- [gates.md](gates.md): input and output gates, and the task folder layout.
- [drawing.md](drawing.md): how planning and cook get and use the approved version of a drawing.
