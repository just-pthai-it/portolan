# Skill index

A lookup for maintainers and for anyone who asks what Portolan contains. Nothing loads this file: no core, skill or agent links it, and it is never injected. Each skill's `SKILL.md` and each agent file are the source of truth; when this index disagrees with one of them, the index is wrong and is corrected.

Portolan's skills are invoked as `portolan:<name>` (by the user as `/portolan:<name>`). Agents are dispatched by full name, such as `portolan:builder`.

## Skills

| Skill | Invoked by | Runs | Purpose |
|---|---|---|---|
| `plan` | model or user | lead, then `portolan:planner` | Owner Q&A, then a phased plan in a task folder `plans/<YYMMDD-HHMM-slug>/`. |
| `scout` | model or user | forked Explore subagent | Read-only code map for a question. |
| `cook` | user only (`/portolan:cook`) | lead | Build an approved plan phase by phase in a worktree, with a reviewed local commit per phase and the test and review gates on the whole change before the last one; continue a stopped run. |
| `test` | model or user | `portolan:tester`, or the lead | Run required checks; PASS, FAIL or NOT RUN with evidence. |
| `code-review` | model or user | `portolan:code-reviewer` | Independent review with findings by severity. |
| `fix` | model or user | `portolan:builder`, or the lead for a small fix | Scoped fixes for listed failures and findings. |
| `debug` | model or user | lead inline, or `portolan:debugger` | Root cause from evidence before changing code. |
| `research` | model or user | forked general-purpose subagent | Web and doc research with public-safe queries; every material claim sourced and dated. |
| `git` | model or user | lead | Cook's local commits (checked with `staged-check`, under the yes given at cook's setup), commits of other work, push, pull request, merge, cleanup and release; each other step on the owner's yes. |
| `docs` | model or user | lead, or `portolan:builder` in cook | Documentation a change needs, reviewed with the candidate; `init` creates a starting doc set from what the repository shows (lead, standalone). |
| `brainstorm-features` | model or user | lead | What to build, with the owner, one question per message; ends by suggesting `plan`. |
| `brainstorm-technical` | model or user | lead | How to build it, with the owner, one question per message; ends by suggesting `plan`. |
| `note` | model or user, only on the owner's request | lead | Save notes, issues and security items as local files under `.portolan/`; list the open ones; mark one done. |

## Agents

| Agent | Preloads | Tools | Role |
|---|---|---|---|
| `portolan:planner` | `portolan:plan` | Read, Grep, Glob, Write, Edit, Bash, Skill | Writes the plan; never commits it. |
| `portolan:builder` | none | inherited, without Agent | Implements the brief's scope in cook's worktree; fixes with `portolan:fix`. |
| `portolan:tester` | `portolan:test` | inherited | Runs checks; never edits tests or source (behavioral rule). |
| `portolan:code-reviewer` | `portolan:code-review` | Read, Grep, Glob | Independent review, and the optional plan audit; never the author. |
| `portolan:debugger` | `portolan:debug` | inherited | Root cause for larger bugs. |

## Shared references

- [brief-template.md](brief-template.md): the brief every worker gets, and the rules for the lead and the worker.
- [report-formats.md](report-formats.md): builder, tester, reviewer, debugger, planner and cook reports, and the result rule.
- [owner-questions.md](owner-questions.md): the format the lead uses to ask the owner.
- [qc-rounds.md](qc-rounds.md): the checks after every worker, fix-round counting, worker failures, sorting findings, rechecks, the end-of-run batch and the ledger.
- [gates.md](gates.md): input and output gates, and the task folder layout.
- [brainstorming.md](brainstorming.md): how both brainstorm skills ask, what they record, and how they end.
