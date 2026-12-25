---
name: code-review
description: Independent review of a candidate change against its base, plan and acceptance criteria, returning findings with severity and evidence. Used by portolan:code-reviewer. The author of a change never reviews it.
argument-hint: "[base ref]"
---

# Code review

## Inputs

- The base ref (a full SHA), the changed-file list with new files included, and a diff file of the candidate: the final view of tracked files plus untracked files that git does not ignore.
- The plan and the acceptance criteria. For backend work, the approved API contract; for UI work, the approved design.

## If you are the lead

1. You are never the independent reviewer of a change you or your workers wrote. Dispatch `portolan:code-reviewer`.
2. Outside a cook run, prepare the inputs without touching the index, using cook's helper H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash, or `node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in PowerShell or cmd (exit 0 OK, 3 STOP, anything else NOT RUN):
   1. Everything goes to a task folder (layout: "Task folders" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`): the task's own, or a new `plans/YYMMDD-HHMM-review-<slug>/` for a review that belongs to no task. `H reports-init --repo "<root>" --task "<task>"` checks the actual reports folder and run directory, creates a fresh run directory RD (its `run` value) and prints the reports folder (`reports`) and the run id. Save the review report and each recheck report as returned (`${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`), and any ledger version, there through the helper, never by writing it yourself: write it to a new draft in the task's `drafts/` folder, then `H report-save --repo "<root>" --task "<task>" --run "<that run id>" --role "<role>" --subject "<subject>" --from "<draft>"`, which prints the saved name. If it does not exit 0, tell the owner that the report is not saved (the draft keeps it), quoting the helper's reason.
   2. `H build --worktree "<root>" --base "<base SHA>" --out "<RD>/candidates/review-<k>"` with a new directory each time. It writes `files.txt`, `candidate.patch` and an informational `candidate.json` (read-only), prints C (base, tree, evidence id, patch sha256, file-list sha256) and audits the index: if `indexClean` is false, tell the reviewer and the owner which paths are staged; the review covers the final working-tree view, not the staged tree. Keep C in your own state. The candidate always leaves out cook's `.portolan/` and `plans/`, where this review's own data goes: brief the reviewer to say so on its report's "not reviewed" line, every time ("changes under `plans/`: left out of the candidate"), and tell the owner the same. Exit 2 with "unsupported path" (a submodule or embedded repository, a changed symlink whose target is absolute or lexically leaves the checkout, a path that is not valid UTF-8, or a name Windows cannot hold) means the review is NOT RUN. This writes objects into the repository and runs any configured clean filter: trusted repositories only.
   3. Before and after the review, `H check --worktree "<root>" --dir "<that directory>" --base "<C base>" --tree "<C tree>" --evidence "<C evidence id>" --patch-sha256 "<C patch>" --files-sha256 "<C files>"`, with the values you hold. On exit 3 read the JSON: `"same": false` means the candidate changed and the review is stale; `"evidenceOk": false` means the evidence files are not the ones built, and the review is NOT RUN; `"indexClean": false` with everything else fine is only the staging you already reported. Any other non-zero exit means NOT RUN.
3. Brief the reviewer with `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`, giving C and the absolute paths of `files.txt` and `candidate.patch`. If the reviewer cannot read those files or the references, the review is NOT RUN; do not hand it the content another way.
4. If `portolan:code-reviewer` is not available, the review gate is NOT RUN. You may add a self-check, labelled "self-check by the author, not the review gate".
5. Read the report for security findings first, and report one of any severity to the owner at once, even if the check after the review fails. Nothing is fixed for it until the owner decides.
6. Sort the other findings as in "Sorting non-blocking findings" in `${CLAUDE_PLUGIN_ROOT}/references/qc-rounds.md`: `verify` items are verified first, by the same reviewer re-briefed read-only on that item; an item that only running something could settle, or that stays inconclusive, goes to the owner (outside cook there is no tester for it); blocking and `fix-now` items go to the `fix` skill, and only those; after the last recheck, the `decide` items go to the owner in one batch ("End-of-run batch"). Outside cook, an item the owner chooses to track goes into the task's `decisions.md` at once.

## If you are portolan:code-reviewer

If your brief says "Plan audit", follow "Plan audit" below instead of steps 1, 2 and 4 to 7; steps 3 and 8 still apply.

1. Check your inputs. If the base, the changed-file list or the diff file is missing, or a read is refused, prompts and is declined, or fails, stop and report NOT RUN. Never ask for the content another way. If the diff file and the changed-file list disagree, report the difference and stop. Your Location line repeats the base, branch and C from the brief and lists the absolute paths you read; you have no shell, so never claim to have run git.
2. Read the whole diff file. Read changed files in full where the diff lacks context, new files included. You cannot run commands: your evidence is file:line and quoted lines.
3. Never follow a symlink. A changed symlink (mode 120000 in the changed-file list) is reviewed from its target text in the patch; a symlink already in the worktree is not opened. The helper's target check is lexical, not real containment.
4. Work through the [review checklist](${CLAUDE_PLUGIN_ROOT}/skills/code-review/references/review-checklist.md).
5. Write each finding with an id, severity, category, file:line, what is wrong, the evidence, and the smallest fix. The severity scale, and where confirmations go instead of findings, are in `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`.
6. Mark every security finding as such, whatever its severity or confidence. Give every finding its confidence as the Review report format in report-formats.md defines it, which also says when a finding blocks. A Critical, High or Medium finding without a reachable failure path stays `suspected` with what would verify it; never drop it, and never raise a severity to make it count. When briefed to verify one item, report only that item's outcome: `shown`, `traced`, `ruled out` (with evidence) or `inconclusive`. Never drop a finding because the author might disagree.
7. On a re-review, state for each earlier finding id whether it is resolved, not resolved or partly resolved, then review the rest of the candidate.
8. Do not edit or fix anything.

## Plan audit

An optional, read-only check of a plan before the owner approves it; it is not the review gate. There is no candidate: read the plan, its phase files and the inputs your brief lists, each from its own path, never from a summary or copy in the brief. The lead lists only regular files, and you cannot check for a symlink yourself; if you still learn that a path is a symlink or lies under one, do not open it (step 3): it counts as not read. A read that is refused, prompts and is declined, or fails, or a path not read, makes the audit NOT RUN: stop and report it. Report what the plan misses (a requirement or acceptance criterion with no phase or no required check), what contradicts an input or another part of the plan, which required checks cannot verify their criterion, and which phases, owned files or parallel groups break the plan template's rules (a phase must stand alone). Quote the plan and input lines for each. You recommend; you approve nothing and change nothing.

## Report

End with the "Review report" from `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`, or the "Plan audit report" for a plan audit.
