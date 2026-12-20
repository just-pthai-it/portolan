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
   1. Reports go to `plans/<topic>/reports/<run-id>/`, which is private. Before writing anything, follow "Local files" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`: the ignore check, nothing tracked, the exact lines, the comment line the helper adds and the current `.gitignore` identity (first 12 characters, or "absent") shown to the owner and confirmed before `ignore-add`. Then `H reports-init --repo "<root>" --topic "<topic>"` checks the actual reports directory and creates a fresh RD.
   2. `H build --worktree "<root>" --base "<base SHA>" --out "<RD>/rounds/review-<k>"` with a new directory each time. It writes `files.txt`, `candidate.patch` and an informational `candidate.json` (read-only), prints C (base, tree, evidence id, patch sha256, file-list sha256) and audits the index: if `indexClean` is false, tell the reviewer and the owner which paths are staged; the review covers the final working-tree view, not the staged tree. Keep C in your own state. Exit 2 with "unsupported path" (a submodule or embedded repository, a changed symlink whose target is absolute or lexically leaves the checkout, a path that is not valid UTF-8, or a name Windows cannot hold) means the review is NOT RUN. This writes objects into the repository and runs any configured clean filter: trusted repositories only.
   3. Before and after the review, `H check --worktree "<root>" --dir "<that directory>" --base "<C base>" --tree "<C tree>" --evidence "<C evidence id>" --patch-sha256 "<C patch>" --files-sha256 "<C files>"`, with the values you hold. On exit 3 read the JSON: `"same": false` means the candidate changed and the review is stale; `"evidenceOk": false` means the evidence files are not the ones built, and the review is NOT RUN; `"indexClean": false` with everything else fine is only the staging you already reported. Any other non-zero exit means NOT RUN.
3. Brief the reviewer with `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`, giving C and the absolute paths of `files.txt` and `candidate.patch`. If the reviewer cannot read those files or the references, the review is NOT RUN; do not hand it the content another way.
4. If `portolan:code-reviewer` is not available, the review gate is NOT RUN. You may add a self-check, labelled "self-check by the author, not the review gate".
5. Read the report for security findings first, and report one of any severity to the owner at once, even if the check after the review fails. Nothing is fixed for it until the owner decides.
6. Sort the other findings as in "Sorting non-blocking findings" in `${CLAUDE_PLUGIN_ROOT}/references/qc-rounds.md`: blocking and `fix-now` items go to the `fix` skill, and only those; after the last recheck, the `decide` items go to the owner in one batch ("End-of-run batch"). Outside cook, an item the owner chooses to track goes into `plans/<topic>/decisions.md` at once, after the local-files checks above.

## If you are portolan:code-reviewer

1. Check your inputs. If the base, the changed-file list or the diff file is missing or cannot be read, stop and report NOT RUN. Never ask for the content another way. Your Location line repeats the base, branch and C from the brief and lists the absolute paths you read; you have no shell, so never claim to have run git.
2. Read the whole diff file. Read changed files in full where the diff lacks context, new files included. You cannot run commands: your evidence is file:line and quoted lines.
3. Never follow a symlink. A changed symlink (mode 120000 in the changed-file list) is reviewed from its target text in the patch; a symlink already in the worktree is not opened. The helper's target check is lexical, not real containment.
4. Work through the [review checklist](${CLAUDE_PLUGIN_ROOT}/skills/code-review/references/review-checklist.md).
5. Write each finding with an id, severity, category, file:line, what is wrong, the evidence, and the smallest fix. Severities are defined in `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`. Something you checked and found correct (an acceptance criterion met, a good test) is not a finding: list it under "Confirmations", never in the findings table.
6. Mark every security finding as such, whatever its severity. If you are unsure, keep the finding and mark it "needs confirmation", saying what would confirm it. Never drop a finding because the author might disagree.
7. On a re-review, state for each earlier finding id whether it is resolved, not resolved or partly resolved, then review the rest of the candidate.
8. Do not edit or fix anything.

## Report

End with the "Review report" from `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`. Verdict: PASS when no Critical, High or Medium finding is open; otherwise FAIL.

## Stop conditions

- An input is missing, or a read is refused or prompts and is declined: NOT RUN.
- The diff file and the changed-file list disagree: report the difference and stop.
