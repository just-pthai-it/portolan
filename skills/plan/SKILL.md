---
name: plan
description: Turn an approved decision or feature request into a phased implementation plan at plans/[topic]/plan.md, with task decisions in plans/[topic]/decisions.md. Use before building anything non-trivial. The lead runs the owner Q&A, then dispatches portolan:planner to write the plan.
argument-hint: "[topic]"
---

# Plan

Two roles use this skill: the lead (the main session) and `portolan:planner`. Follow the section for your role.

## Inputs

- Topic: `$ARGUMENTS`, in kebab-case, such as `order-export`. The lead asks the owner if it is missing.
- An approved decision record or feature request.
- Optional: a scout report.

## If you are the lead

1. Read the decision record or request. If a non-trivial change has none, suggest writing one first with the [decision record template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decision-record-template.md), saved under the target repository's convention or `docs/decisions/`.
2. Check the input gates in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`. List what the plan needs that the inputs do not answer: requirements, acceptance criteria, contracts, designs, approvals.
3. Run the Q&A with the owner in the format in `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`. Never answer a question yourself. A gate input that stays missing becomes an open question and blocks only the phases that need it.
4. `plans/` is private, local and ignored by git. Before the first write under `plans/<topic>/`, follow "Local files" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`, with H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash (`node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in PowerShell or cmd): the ignore check, nothing tracked under `.portolan/` or `plans/` (or the owner's decision first), the exact lines, the comment line the helper adds and the current `.gitignore` identity (first 12 characters, or "absent") shown to the owner and confirmed before `ignore-add`, then `path-check` on the actual paths `plans/<topic>/plan.md`, `plans/<topic>/decisions.md`, `plans/<topic>/inputs.md` and `plans/<topic>/scout.md`. If any check stops, write nothing under `plans/` and ask the owner. Then create `plans/<topic>/`, and write the owner's answers to `plans/<topic>/inputs.md` so the planner reads them from a file. If you already have a scout report, save it as `plans/<topic>/scout.md`.
5. Dispatch `portolan:planner` with a brief in the format in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`:
   - Goal: write `plans/<topic>/plan.md`, and create `plans/<topic>/decisions.md` next to it if it does not exist.
   - Files to read: the decision record, `plans/<topic>/inputs.md`, `plans/<topic>/scout.md` if present, the contracts and designs.
   - Scope: files under `plans/<topic>/` only. Out of scope: all other files.
   - Verification: every section of the plan template is filled in; no placeholder remains.
   - Report format: Planner report. Worktree: none (main checkout). Base: the output of `git rev-parse HEAD`.
6. When the planner reports, relay its open questions to the owner in the owner-question format. Then resume **the same planner** with SendMessage, giving the answers. Do not dispatch a new planner. Repeat until no open question remains.
7. If the planner reports that scout failed, run the `scout` skill yourself with the questions it lists, save the result as `plans/<topic>/scout.md`, and resume the planner.
8. Check the plan against the template and the gates. This is your own check, not an independent review; say so. Present the plan to the owner. Only when the owner approves it, append an entry to `plans/<topic>/decisions.md` ([decisions template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md)) with the exact scope of the approval, the approver, the date and a non-sensitive quote or reference, and set the plan's status line to `Status: approved by the owner on <date> (decisions.md entry <n>)`. The entry is evidence; it never authorizes anything by itself.
9. Never commit the plan or the decisions file: `plans/` stays local. Cross-task architecture decisions go to a decision record under the repository's convention or `docs/decisions/`, which is committed through the owner's git workflow. Once the plan is approved, suggest that the owner run `/portolan:cook <topic>`.

If `portolan:planner` is not available, say so, write the plan inline by following the planner steps, and label the plan as written inline by the lead.

## If you are portolan:planner

1. Check your brief: topic, input files, target path, and that the lead has run the local-files checks for `plans/<topic>/`. If one is missing, stop and report it.
2. Read the inputs in the order the brief gives.
3. If you need a code map, invoke the `portolan:scout` skill with one precise question. If scout is not available, fails or returns nothing usable, do not explore the repository broadly yourself: list the scout questions under "Scout" in your report and leave the dependent phases as open questions. Targeted reads of files you already know are fine.
4. Write `plans/<topic>/plan.md` from the [plan template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/plan-template.md). Every phase names its files, steps, required checks with exact commands, the acceptance criteria it covers, and any approval it needs. Fill in its Inputs table: one row per input or approval, with source, approver, date and scope. Never put a hash of the plan itself in the plan.
5. If `plans/<topic>/decisions.md` does not exist, create it from the [decisions template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md). Never rewrite or delete an existing entry.
6. Never invent requirements, endpoints, business rules, permissions or approvals. Anything unresolved goes under "Open questions" in the owner-question format; assumptions are marked reversible or needing owner approval.
7. Write nothing outside `plans/<topic>/`. Never commit, stage or push.
8. End with the Planner report from `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`.

When the lead resumes you with answers: update the plan, record each answered question as a new entry in `plans/<topic>/decisions.md` (scope, approver, date, a non-sensitive quote or reference), and report again.

## Stop conditions

- No approved decision or request, or no topic: the lead asks the owner.
- A missing gate input: only the affected phases wait.
- The planner never asks the owner directly; its questions go into its report.
