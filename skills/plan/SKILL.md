---
name: plan
description: Turn an approved decision or feature request into a phased implementation plan in a task folder .portolan/tasks/[YYMMDD-HHMM-slug]/ (plan.md, one file per phase under phases/, task decisions in decisions.md). Use before a cook build, when the owner wants a plan first, or when a plan is to be changed ("add ... to the plan") or reviewed ("review this plan"), approved or not. The lead runs the owner Q&A, then dispatches portolan:planner to write the plan.
argument-hint: "[topic, or an existing task folder name]"
---

# Plan

Two roles use this skill: the lead (the main session) and `portolan:planner`. Follow the section for your role. F is the task folder `.portolan/tasks/<task>/`; its layout, report names, what saving a report "as returned" means and `reports/step-log.md` are described in "Task folders" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`.

## Inputs

- `$ARGUMENTS`: a topic in kebab-case, such as `order-export`, or the name of an existing task folder, such as `261221-1430-order-export` (a brainstorm may have created it). The lead asks the owner if it is missing, and asks instead of choosing when a topic matches more than one task folder. `<part>, after <task>` names a later part of an earlier plan: it gets a new task folder, and that plan and its `decisions.md` are among the documents to read.

## If you are the lead

A request only to review a plan goes straight to "Plan audit" below, whatever the plan's status, and stops no cook run.

If F already holds a `plan.md` with `status: draft`, or `blocked` without an approval in `F/decisions.md`, go on with it. When the newest of its `owner-answers`, `scout` and `planner` reports (`F/reports/order.log`) is not a `planner` one, or there is none, the planner did not finish: dispatch a new one (step 6). Otherwise go on at step 6 with that report and the open questions. A plan approved before, or with any other status, goes by "Change an approved plan" instead: a change already in the files, by the planner or by hand, starts at its step 2 once no open question is left (step 6), and an unfinished one gives the new planner the committed phases too.

1. First read the task folder's `decisions.md` and `owner-answers` reports, if there are any, and do not ask again what they settle. Then read the request and the documents on this topic that the owner names or the project's conventions point to, such as a spec in `docs/specs/`, a design in `docs/design/` or its decision records, each where it is, without copying it (a drawing gets its copy in step 2; tell the owner when a spec is a draft); with none of these, ask the owner.
2. Check the input gates in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`. List what the plan needs that the inputs do not answer: requirements, acceptance criteria, contracts, designs, approvals. For a design made with `design`, follow `${CLAUDE_PLUGIN_ROOT}/references/drawing.md`.
3. When the work covers several features that are usable on their own, such as a whole spec or a new app, first ask how to split it, so that the owner can read each plan in a few minutes: small (one part per plan), medium (a few parts together) or one large plan, only the options that make sense. Each says what the first plan holds and about how many plans and phases there will be, called an estimate. Recommend small; when the parts hang together, such as one change of the data structure everywhere, recommend one plan and say why. "Plan all of it" says what to cover, not how to split it. One feature, a few small changes, or a split the owner already chose, gets no such question. Save the chosen option with its full text and the names of the parts left for later, and ask from then on only about the part to be planned. Run the Q&A with the owner in the format in `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`. Never answer a question yourself. Where the project has no clear structure and the choice has lasting effect, explain the options with their cost, recommend one along clean-architecture lines scaled to the work, and let the owner choose once before the plan is final; an existing repository convention is the default, and small reversible choices need no question. Look up the current version and source of a lasting choice (the template's "Checklist") with the `research` skill: before you offer it to the owner, also from the planner's questions, and before you dispatch the planner when the inputs already give it. If that fails, tell the owner why and add the reason to the answers file of step 4; the plan then says "not checked" with it.
4. Use the task's existing folder F, or create a new one named from the local time now and the topic (`YYMMDD-HHMM-<topic>`; if that folder exists, ask). Save every report in `F/reports/` through cook's helper H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash (`node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in PowerShell or cmd), never by writing it there yourself: write it to a new draft in `F/drafts/`, then run `H report-save --repo "<root>" --task "<task>" --run none --role "<role>" --subject "<subject>" --from "<draft>"`; it prints the saved name. On any other exit than 0, stop and tell the owner, quoting the helper's reason. Before every dispatch or resume of the planner, save what the owner answered or asked to change this way, in their words (role `lead`, subject `owner-answers`), and a scout or research report you have the same way (role `scout`, subject `code-map`; role `research`, subject the topic), as returned; give the planner these files. Append each step from here on to `F/reports/step-log.md`.
5. Dispatch `portolan:planner` with a brief in the format in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`:
   - Goal: write the plan in F.
   - Files to read: `F/decisions.md` if it exists, every owner-answers report, the scout and research reports, if any, the contracts, designs and other documents the plan rests on.
   - Scope: `F/plan.md`, `F/phases/` and `F/decisions.md` only.
   - Verification: the plan template's "Checklist".
   - Report format: Planner report. Worktree: none (main checkout). Base: the output of `git rev-parse HEAD`.
6. When the planner reports, save its report, as returned, in `F/reports/` (role `planner`, subject `plan`). If it says that scout failed, do step 7 first: the owner is not asked what the repository can answer. Then relay its open questions to the owner in the owner-question format; one that depends on another's answer waits for it. Then save the answers (step 4) and resume **the same planner** with SendMessage. Only when it cannot be resumed, such as in a new session, dispatch a new one with the brief of step 5 and the draft among its files: it goes on in F. Repeat until no open question remains.
7. If the planner reports that scout failed, run the `scout` skill yourself with the questions it lists, save the result as in step 4, and resume the planner.
8. Go through the "Checklist" of the [plan template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/plan-template.md) and the gates with the plan and its phase files, and say that this is your own check. Present the plan to the owner, and name the business points in the planner's report and each lasting choice that was not checked. Then ask for the approval in a dialog with three options: do not approve, approve, or have the plan audited first. Choosing the audit approves nothing: do "Plan audit" below. Only when the owner approves the plan, add a row to the table in `F/decisions.md` ([decisions template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md)) with the exact scope of the approval, the approver, the date and a non-sensitive quote or reference, and set the plan's `status` to `approved`. Then copy `F/plan.md` and `F/phases/` to a new folder `F/drafts/approved-<n>/`.
9. Once the plan is approved, suggest that the owner run `/portolan:cook <task>`, with the task folder's name.

If `portolan:planner` is not available, say so, write the plan inline by following the planner steps, and label the plan as written inline by the lead.

### Plan audit

Only when the owner picks it at the approval or asks for it. An independent agent checks the plan; it approves nothing.

1. **How much.** The whole plan the first time, or when the owner asks. Otherwise what changed since the last audit: compare `F/drafts/audited/` with F as in "Change an approved plan" step 2, and save both differences in `F/drafts/audited.diff`. When nothing but `status` changed, take the whole plan.
2. **Files:** the inputs the plan lists, `F/plan.md`, the phase files, `F/decisions.md`, the owner-answers reports and the last audit report, if any; for what changed, also the difference. Check each path and every directory above it with `test -L`, and a tracked path also with `git ls-files -s` (mode 120000). A path that is missing or no regular file, has a symlink at or above it, or cannot be checked (no shell, or a check fails) makes the audit NOT RUN: do not dispatch it, also when the owner wants it anyway, and name each such path; they supply it or change the plan first. What the "From" line names goes along too, but only as a local file at that version that passes these checks; otherwise audit without it and say so.
3. Dispatch a fresh `portolan:code-reviewer` with a brief: Goal "Plan audit", of the whole plan or of what changed; these files by absolute path; Scope: read only; Report format: "Plan audit report". Without the agent or its report, or when it reports NOT RUN, there was no audit: say why, and never present a partial one as clean. When only a file from the "From" line could not be read, dispatch again without it.
4. After an audit, save the report, as returned, in `F/reports/` (role `plan-audit`, subject `plan`), then copy `F/plan.md` and `F/phases/` to `F/drafts/audited/`, in place of the last copy.
5. Tell the owner the answers to the questions and every finding, "must fix" first, in the owner-question format. Change the plan only on their decision, through the planner: as in step 6 or, for an approved plan, by "Change an approved plan". Findings never go into the plan's "Open questions"; one that the owner leaves as it is gets an entry in `F/decisions.md`, during a cook run only after its end. Then, for a plan that waits for its approval, ask for it again as before, also when no audit came about. After an audit, its first dialog and the approval dialog each say in a line or two what the audit answered.

### Change an approved plan

An active cook run stops first.

1. Read in `F/reports/step-log.md` which phases cook has committed (`phase <NN> committed`). For a plan with a drawing, follow `${CLAUDE_PLUGIN_ROOT}/references/drawing.md` first. Give the planner the change and these phases, as in step 6.
2. Do step 8, but in place of the whole plan show only what changed. Compare the newest `F/drafts/approved-<n>/` with F: its `plan.md` with `F/plan.md`, its `phases` with `F/phases` (`git diff --no-index`; exit 1 with a diff means that they differ, an error line that nothing was compared). Name every change, also an edit that neither you nor the planner made, and say which phases it touches: also one that uses what changed while its own text is the same. Without a copy, say so and present the whole plan.
3. On a yes, finish as in step 8 (entry, status, a new copy); the entry says in one line what changed, which phases it touches, which committed ones are built again, and which entry it replaces. On a no, or when the owner drops the change, offer in a dialog to replace `plan.md` and `phases/` with the approved copy, files it does not have removed, and name the owner's own edits that this would undo; until then, say that the plan is an unapproved draft. Record the no as an entry that names the ones it cancels.

## If you are portolan:planner

1. Check your brief: the task folder F, the input files and the target paths. If one is missing, stop and report it.
2. Read the inputs in the order the brief gives.
3. If you need a code map, invoke the `portolan:scout` skill with one precise question. If scout is not available, fails or returns nothing usable, do not explore the repository broadly yourself: list the scout questions, with the phases that wait for them, under "Scout" in your report, not as open questions. Targeted reads of files you already know are fine.
4. Write `F/plan.md` and one `F/phases/NN-<slug>.md` per phase from the [plan template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/plan-template.md), with `status: draft`. Carry the structure the owner chose into the phases' steps and owned files. Go through the template's "Checklist" and correct the plan before you report.
5. Create `F/decisions.md` from the [decisions template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md) if it does not exist, and record each decision in the owner's answers as a new entry, in the table or under "Business points" as that template says; a change of an approved plan is recorded by the lead. Never rewrite or delete an existing entry.
6. Anything unresolved, other than a "pending gap" row or a scout question, goes under "Open questions" in the owner-question format.
7. Write only `F/plan.md`, `F/phases/` and `F/decisions.md`.
8. End with the "Planner report" below.

When the lead resumes you, or your brief names a draft or a change, go on from the plan that is there:

- Set the status to `draft` before any other edit. Then update the plan and its phase files as one clean version, with nothing left of a choice that no longer holds. The file of a committed phase stays as it was built; a new phase says what it replaces. Rewrite it only when its result must change or one of its checks would no longer pass: that phase is then built again.
- Take an answered question out of "Open questions" and record it as in step 5.
- Once cook has committed a phase, no phase number changes: a new phase gets the next free number, never one that a committed phase had, wherever it stands in the phase table.

## Planner report

Exactly one report, in this format. Never include secrets, tokens, environment dumps or unrelated local paths. Keep it short: no narrative, no restated brief.

```text
Plan: <path> (not committed)
Phases:
1. <phase>: <one line>
Open questions (owner-question format):
1. <question>
Pending gaps (Inputs table rows): <missing input: phases that wait> | none
Assumptions (reversible): <list, or "none">
Scout: used (<one-line summary>) | failed (<questions the lead should scout, and the phases that wait>) | not needed
Business points (all in decisions.md): <one line each> | none
```
