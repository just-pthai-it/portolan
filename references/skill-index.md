# Skill index

Portolan's skills are invoked as `portolan:<name>` (by the user as `/portolan:<name>`). Agents are dispatched by full name, such as `portolan:builder`.

## Skills

| Skill | Invoked by | Runs | Purpose | In this version |
|---|---|---|---|---|
| `plan` | model or user | lead, then `portolan:planner` | Owner Q&A, then a phased plan at `plans/<topic>/plan.md`. | yes |
| `scout` | model or user | forked Explore subagent | Read-only code map for a question. | yes |
| `cook` | user only (`/portolan:cook`) | lead | Build an approved plan in a worktree through the test and review gates. | yes |
| `test` | model or user | `portolan:tester`, or the lead | Run required checks; PASS, FAIL or NOT RUN with evidence. | yes |
| `code-review` | model or user | `portolan:code-reviewer` | Independent review with findings by severity. | yes |
| `fix` | model or user | `portolan:builder`, or the lead for a small fix | Scoped fixes for listed failures and findings. | yes |
| `debug` | model or user | lead inline, or `portolan:debugger` | Root cause from evidence before changing code. | yes |
| `research` | model or user | forked general-purpose subagent | Web and doc research with public-safe queries; every material claim sourced and dated. | yes |
| `git` | model or user | lead | Commit a cook candidate (checked with `staged-check`) or other work, push, pull request, merge, cleanup and release; each step on the owner's yes. | yes |
| `docs` | model or user | lead, or `portolan:builder` in cook | Documentation a change needs, reviewed with the candidate. | yes |
| `brainstorm-features` | model or user | lead | What to build, with the owner, one question at a time; ends by suggesting `plan`. | yes |
| `brainstorm-technical` | model or user | lead | How to build it, with the owner, one question at a time; ends by suggesting `plan`. | yes |

If a skill is not installed, say so and do the work inline rather than substituting another skill or agent silently.

## Agents

| Agent | Preloads | Tools | Role |
|---|---|---|---|
| `portolan:planner` | `portolan:plan` | Read, Grep, Glob, Write, Edit, Bash, Skill | Writes the plan; never commits it. |
| `portolan:builder` | none | inherited | Implements the brief's scope in cook's worktree; fixes with `portolan:fix`. |
| `portolan:tester` | `portolan:test` | inherited | Runs checks; never edits tests or source (behavioral rule). |
| `portolan:code-reviewer` | `portolan:code-review` | Read, Grep, Glob | Independent review; never the author. |
| `portolan:debugger` | `portolan:debug` | inherited | Root cause for larger bugs. |

## Shared references

- [brief-template.md](brief-template.md): the brief every worker gets.
- [report-formats.md](report-formats.md): builder, tester, reviewer, debugger, planner and cook reports, and the result rule.
- [owner-questions.md](owner-questions.md): how the lead asks the owner.
- [qc-rounds.md](qc-rounds.md): fix-round counting and escalation.
- [gates.md](gates.md): input and output gates.
