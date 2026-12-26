---
name: plan
description: Turn an approved decision or feature request into a phased implementation plan in a task folder plans/[YYMMDD-HHMM-slug]/ (plan.md, one file per phase under phases/, task decisions in decisions.md). Use before a cook build, or when the owner wants a plan first. The lead runs the owner Q&A, then dispatches portolan:planner to write the plan.
argument-hint: "[topic, or an existing task folder name]"
---

# Plan

Two roles use this skill: the lead (the main session) and `portolan:planner`. Follow the section for your role. F is the task folder `plans/<task>/`; its layout, report names, what saving a report "as returned" means and `reports/step-log.md` are described in "Task folders" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`.

## Inputs

- `$ARGUMENTS`: a topic in kebab-case, such as `order-export`, or the name of an existing task folder, such as `261221-1430-order-export` (a brainstorm may have created it). The lead asks the owner if it is missing, and asks instead of choosing when a topic matches more than one task folder.
- An approved decision record or feature request, and the task's `decisions.md` when a brainstorm wrote one.
- Optional: a scout report.

## If you are the lead

1. Read the task folder's `decisions.md` first, if there is one, and do not ask again what it settles. Then read the decision record or request; with none of these, ask the owner. If a non-trivial change has neither `decisions.md` nor a decision record, suggest writing a decision record first with the [decision record template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decision-record-template.md), saved under the target repository's convention or `docs/decisions/`.
2. Check the input gates in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`. List what the plan needs that the inputs do not answer: requirements, acceptance criteria, contracts, designs, approvals.
3. Run the Q&A with the owner in the format in `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`. Never answer a question yourself. Where the project has no clear structure and the choice has lasting effect, explain the options with their cost, recommend one along clean-architecture lines scaled to the work, and let the owner choose once before the plan is final; an existing repository convention is the default, and small reversible choices need no question. A gate input that stays missing becomes a "pending gap" row in the plan's Inputs table, not an open question, and blocks only the phases that need it.
4. Use the task's existing folder F (only a folder named `YYMMDD-HHMM-<slug>` is a task folder; an earlier `plans/<topic>/` folder never is), or name a new one from the local time now and the topic (`YYMMDD-HHMM-<topic>`; if that folder exists, ask). Create F if it does not exist. Save every report in `F/reports/` through cook's helper H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash (`node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in PowerShell or cmd), never by writing it there yourself: write it to a new draft in `F/drafts/`, then run `H report-save --repo "<root>" --task "<task>" --run none --role "<role>" --subject "<subject>" --from "<draft>"` (this skill runs outside any cook run); it prints the saved name. On any other exit than 0, stop and tell the owner, quoting the helper's reason. Save the owner's answers this way (role `lead`, subject `owner-answers`) so the planner reads them from a file, under the name the helper printed; save a scout report you already have the same way (role `scout`, subject `code-map`), as returned. Append each step from here on to `F/reports/step-log.md`.
5. Dispatch `portolan:planner` with a brief in the format in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`:
   - Goal: write `F/plan.md` and one `F/phases/NN-<slug>.md` per phase, and create `F/decisions.md` if it does not exist.
   - Files to read: `F/decisions.md` if it exists, the decision record, the owner-answers report, the scout report if there is one, the contracts and designs.
   - Scope: `F/plan.md`, `F/phases/` and `F/decisions.md` only. Out of scope: all other files.
   - Verification: every section of the plan template is filled in; no placeholder remains.
   - Report format: Planner report. Worktree: none (main checkout). Base: the output of `git rev-parse HEAD`.
6. When the planner reports, save its report, as returned, in `F/reports/` (role `planner`, subject `plan`), and relay its open questions to the owner in the owner-question format: independent questions go into one dialog, each with its explanation in its own question field; a question whose answer depends on another waits for that answer. Then resume **the same planner** with SendMessage, giving the answers. Do not dispatch a new planner. Repeat until no open question remains.
7. If the planner reports that scout failed, run the `scout` skill yourself with the questions it lists, save the result as a new scout report, as returned, in `F/reports/` (role `scout`, subject `code-map`), and resume the planner.
8. Check the plan and its phase files against the template and the gates. This is your own check, not an independent review; say so. Present the plan to the owner and, in the same message, offer an independent plan audit before approval. If the owner wants one, dispatch a fresh `portolan:code-reviewer` with a brief: Goal "Plan audit" (what it checks is in "Plan audit" in `${CLAUDE_PLUGIN_ROOT}/skills/code-review/SKILL.md`); Files to read: the absolute paths of the inputs the plan lists, `F/plan.md`, the phase files and `F/decisions.md`, which the auditor reads itself (never paste their content into the brief); Scope: read only; Report format: "Plan audit report". List only regular files. Check each path and every directory above it with `test -L`, and a tracked path also with `git ls-files -s` (mode 120000). A path with a symlink at or above it, or one you cannot check (no shell, or a check fails), is left out. If any path is left out, do not dispatch the audit: tell the owner it is NOT RUN and name each such path. An audit that could not read a file is NOT RUN too: tell the owner, and never present a partial audit as clean. Save its report, as returned, in `F/reports/` (role `plan-audit`). The audit approves nothing: relay its recommendations in the owner-question format, like the planner's questions, and change the plan only on the owner's decision, through the planner; after such a change the owner may ask for another audit. Cook later pins whichever version the owner confirms. Only when the owner approves the plan, append an entry to `F/decisions.md` ([decisions template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md)) with the exact scope of the approval, the approver, the date and a non-sensitive quote or reference, and set the plan's `status` to `approved`. Who else changes the status, and when, is in the [plan template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/plan-template.md).
9. Cross-task architecture decisions go to a decision record under the repository's convention or `docs/decisions/`, which is committed through the owner's git workflow. Once the plan is approved, suggest that the owner run `/portolan:cook <task>`, with the task folder's name.

If `portolan:planner` is not available, say so, write the plan inline by following the planner steps, and label the plan as written inline by the lead.

## If you are portolan:planner

1. Check your brief: the task folder F, the input files and the target paths. If one is missing, stop and report it.
2. Read the inputs in the order the brief gives.
3. If you need a code map, invoke the `portolan:scout` skill with one precise question. If scout is not available, fails or returns nothing usable, do not explore the repository broadly yourself: list the scout questions under "Scout" in your report and leave the dependent phases as open questions. Targeted reads of files you already know are fine.
4. Write `F/plan.md` and one `F/phases/NN-<slug>.md` per phase from the [plan template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/plan-template.md), with `status: draft`. The phase table gives each phase its owned files, dependencies and parallel group (only for phases that meet the template's rule; when unsure, "none"). Cut the phases so that each stands alone, as the template says. Carry the structure the owner chose into the phases' steps and owned files. Every phase file names its steps, required checks with exact commands, generated outputs, the acceptance criteria it covers, and any approval it needs; an irreversible change also names its recovery path (backup or rollback). Each acceptance criterion maps to a required check whose expected result comes from the criterion, never from what the code does now, or is listed as unverified. Name the setup commands the checks need and the databases, URLs and services they touch. Fill in the Inputs table: one row per input or approval, with source, approver, date and scope; a missing input you can name is a "pending gap" row, not an open question.
5. If `F/decisions.md` does not exist, create it from the [decisions template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md). Never rewrite or delete an existing entry.
6. Anything else unresolved goes under "Open questions" in the owner-question format; assumptions are marked reversible or needing owner approval.
7. Write only `F/plan.md`, `F/phases/` and `F/decisions.md`.
8. End with the "Planner report" below.

When the lead resumes you with answers: update the plan and its phase files (the status stays or goes back to `draft`), record each answered question as a new entry in `F/decisions.md` (scope, approver, date, a non-sensitive quote or reference), and report again.

## Planner report

Exactly one report, in this format. Never include secrets, tokens, environment dumps or unrelated local paths. Keep it short: no narrative, no restated brief.

```text
Plan: <path> (not committed)
Phases:
1. <phase>: <one line>
Open questions (owner-question format):
1. <question>
Pending gaps (Inputs table rows): <missing input: phases that wait> | none
Assumptions:
- <assumption>: reversible | needs owner approval
Scout: used (<one-line summary>) | failed (<questions the lead should scout>) | not needed
```
