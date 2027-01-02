---
name: code-review
description: Independent review of a candidate change against its base, plan and acceptance criteria, returning findings with severity and evidence. The lead loads it first, before reading the change or dispatching a reviewer, when the owner asks for a review in plain words, in any language, such as "review this", "check my branch" or "review pull request 12"; portolan:code-reviewer uses it too. The author of a change never reviews it. Not for reviewing a requirements document (spec) or a plan (plan).
argument-hint: "[what to review, or its base]"
---

# Code review

## Inputs

- The base ref (a full SHA), the changed-file list with new files included, and a diff file of the candidate: the final view of tracked files plus untracked files that git does not ignore.
- The plan and the acceptance criteria. For backend work, the approved API contract; for UI work, the approved design if there is one.

## If you are the lead

1. You are never the independent reviewer of a change you or your workers wrote. Dispatch `portolan:code-reviewer`.
2. Outside a cook run, prepare the inputs without touching the index, using cook's helper H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash, or `node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in PowerShell or cmd (exit 0 OK, 3 STOP, anything else NOT RUN):
   1. **Base.** Work in the checkout that holds what is to be reviewed; its HEAD is `--head` below. Say which base you took. Ask the owner when there is no such checkout, nothing differs from the base, or the base is unclear, such as with unpushed commits on the default branch, or no remote.

      | To review | Base, as a full SHA |
      |---|---|
      | a branch, also a plain "review this" on one | `git merge-base HEAD "<target>"`: every commit of the branch and the uncommitted work, never just the last commit. The target is the branch that the owner names or its pull request goes into, else the remote's default branch, such as `origin/main` |
      | only uncommitted work, or "review this" on the default branch | HEAD |
      | a pull request | with G as `<host>/<owner>/<repo>`, from the owner's link or the URL that `H remote-url --repo "<root>" --remote "<remote>"` prints: `gh pr view <number> --repo G --json headRefName,headRefOid,baseRefOid`, then `gh api --hostname <host> "repos/<owner>/<repo>/compare/<baseRefOid>...<headRefOid>" --jq .merge_base_commit.sha` |
      | one commit | its first parent; the repository's first commit has none, and its review is NOT RUN |

      For a pull request or one commit, the checkout is clean apart from `.portolan/`, and its HEAD is `headRefOid` or that commit. A recheck after a fix keeps the base, takes HEAD as it then is for `--head`, covers the fix whether or not it is committed, and repeats the `-- "<path>"` the owner allowed.
   2. Everything goes to a task folder (layout: "Task folders" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`): the task's own, or a new `.portolan/tasks/YYMMDD-HHMM-review-<slug>/` for a review that belongs to no task. `H reports-init --repo "<root>" --task "<task>"` checks the actual reports folder and run directory, creates a fresh run directory RD (its `run` value) and prints the reports folder (`reports`) and the run id. Save the review report and each recheck report as returned ("Task folders" says what that means), and any ledger version, there through the helper, never by writing it yourself: write it to a new draft in the task's `drafts/` folder, then `H report-save --repo "<root>" --task "<task>" --run "<that run id>" --role "<role>" --subject "<subject>" --from "<draft>"`, which prints the saved name. If it does not exit 0, tell the owner that the report is not saved (the draft keeps it), quoting the helper's reason.
   3. `H build --worktree "<root>" --base "<base SHA>" --head "<HEAD SHA>" --secrets stop --out "<RD>/candidates/review-<k>"` with a new directory each time. Exit 3 with "names that look secret" means that nothing was written: name the files to the owner without opening them. The reviewer may read them (their content is then copied into `.portolan/tasks/`: build again with `-- "<path>" ...` at the end for the files they named, and quote the yes in the brief), or the owner takes them out of the change, or there is no review. Otherwise it writes `files.txt`, `candidate.patch` and an informational `candidate.json` (read-only), prints C (base, tree, evidence id, patch sha256, file-list sha256) and audits the index: if `indexClean` is false, tell the reviewer and the owner which paths are staged; the review covers the final working-tree view, not the staged tree. Keep C in your own state. The candidate always leaves out `.portolan/`, where cook's worktrees stand and this review's own data goes: brief the reviewer to say so on its report's "not reviewed" line, every time ("changes under `.portolan/`: left out of the candidate"), and tell the owner the same. Exit 2 with "unsupported path" (a submodule or embedded repository, a changed symlink whose target is absolute or lexically leaves the checkout, a path that is not valid UTF-8, or a name Windows cannot hold) means the review is NOT RUN. This writes objects into the repository and runs any configured clean filter: trusted repositories only.
   4. Before and after the review, `H check --worktree "<root>" --dir "<that directory>" --base "<C base>" --tree "<C tree>" --evidence "<C evidence id>" --patch-sha256 "<C patch>" --files-sha256 "<C files>"`, with the values you hold, and the same `--head`. On exit 3 read the JSON: `"same": false` means the candidate changed and the review is stale; `"evidenceOk": false` means the evidence files are not the ones built, and the review is NOT RUN; `"indexClean": false` with everything else fine is only the staging you already reported. Any other non-zero exit means NOT RUN.
3. Brief the reviewer with `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`, giving C and the absolute paths of `files.txt` and `candidate.patch`. If the reviewer cannot read those files or the references, the review is NOT RUN; do not hand it the content another way.
4. If `portolan:code-reviewer` is not available, the review gate is NOT RUN. You may add a self-check, labelled "self-check by the author, not the review gate".
5. Read the report for security findings first, and report one of any severity to the owner at once, even if the check after the review fails. Nothing is fixed for it until the owner decides.
6. Outside a cook run, sort the other findings as in "Sorting non-blocking findings" in `${CLAUDE_PLUGIN_ROOT}/references/qc-rounds.md`: `verify` items are verified first, by the same reviewer re-briefed read-only on that item; an item that only running something could settle, or that stays inconclusive, goes to the owner (there is no tester for it). Then give the owner every finding, sorted, with your recommendation, and what the report lists as not reviewed, and stop: a review ends with its findings, and fixing (the `fix` skill) starts when the owner says so. An item the owner chooses to track goes into the task's `decisions.md` at once.

## If you are portolan:code-reviewer

If your brief says "Plan audit", follow "Plan audit" below instead of steps 1, 2 and 4 to 7; steps 3 and 8 still apply.

1. Check your inputs. If the base, the changed-file list or the diff file is missing, or a read is refused, prompts and is declined, or fails, stop and report NOT RUN. Never ask for the content another way. If the diff file and the changed-file list disagree, report the difference and stop. Your Location line repeats the base, branch and C from the brief and lists the absolute paths you read; you have no shell, so never claim to have run git.
2. Read the whole diff file. Read changed files in full where the diff lacks context, new files included. You cannot run commands: your evidence is file:line and quoted lines.
3. Never follow a symlink. A changed symlink (mode 120000 in the changed-file list) is reviewed from its target text in the patch; a symlink already in the worktree is not opened. The helper's target check is lexical, not real containment.
4. Work through the [review checklist](${CLAUDE_PLUGIN_ROOT}/skills/code-review/references/review-checklist.md).
5. Write each finding with an id, severity, category, file:line, what is wrong, the evidence, and the smallest fix; say when that fix would change an approved input. The severity scale, and where confirmations go instead of findings, are in "Review report" below.
6. Mark every security finding as such, whatever its severity or confidence. Give every finding its confidence as "Review report" below defines it, which also says when a finding blocks. A Critical, High or Medium finding without a reachable failure path stays `suspected` with what would verify it; never drop it, and never raise a severity to make it count. When briefed to verify one or more items, report only the outcome of each: `shown`, `traced`, `ruled out` (with evidence) or `inconclusive`; for a claim whose meaning is not clear, `inconclusive (unclear: <what to ask>)`. Never drop a finding because the author might disagree.
7. On a re-review, state for each earlier finding id whether it is resolved, not resolved or partly resolved, then review the rest of the candidate.
8. Do not edit or fix anything.

## Plan audit

A read-only check of a plan, whole or what changed since the last audit, as your brief says; it is not the review gate. There is no candidate: read the plan, its phase files and the inputs your brief lists, each from its own path, never from a summary or copy in the brief. The lead lists only regular files, and you cannot check for a symlink yourself; if you still learn that a path is a symlink or lies under one, do not open it (step 3): it counts as not read. A read that is refused, prompts and is declined, or fails, or a path not read, makes the audit NOT RUN, whatever the brief says: stop and report it. Work through the "Checklist" of the [plan template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/plan-template.md). Look into the rest of the repository only with Glob and Grep, from its root, outside `.portolan/`. Answer each question of the "Checklist", also when you found nothing; you have no network, so say what you could not check. You recommend; you approve nothing and change nothing.

- **Better or simpler:** judge by the project's real size, against another way that you name, with what it gains and costs.
- **Sound:** follow the steps as written. Look at data that is lost or left wrong, something done twice or at the same time, a stop half way, access rights and security, a step that needs what a later one makes, a library that does not do this in the chosen version, and a check that would still pass with the feature broken.

A finding is "must fix" when the build would do harm, go wrong, stop, pass unchecked or build what nobody asked for, or when something is cheap to change now and dear later for a named later feature; any other real gain is "optional". Leave out what changes neither the result nor the owner's understanding.

With an earlier report, say whether its findings are settled, and do not repeat one that the owner left as it is, unless a change gives it a new effect. When only what changed is audited, check the changed places and what depends on them; an old problem that has nothing to do with the change is "missed before", and no reason to check more.

## Report

End with exactly one report: the "Review report", or the "Plan audit report" for a plan audit. Quoted evidence is redacted: never include secrets, tokens, environment dumps or unrelated local paths. Keep it short: no narrative, no restated brief.

## Review report

Severity scale:

- **Critical**: data loss, a security hole, or the change cannot work.
- **High**: an acceptance criterion is not met, or behavior is wrong in a common case.
- **Medium**: wrong in an edge case, a missing test for new behavior, or a scope or contract deviation.
- **Low**: maintainability or clarity problem with no behavior impact.
- **Info**: an observation about something that could be better; no change needed.

A check that found no defect (an acceptance criterion met, a test that covers the change) is a confirmation, not a finding: it goes on the Confirmations line, never into the findings table.

Critical, High and Medium block the review gate, but only with evidence: a concrete failure path that can be reached, supported by code, a test, the spec or a trace (the input or state, the path through the code, the wrong result; for the read-only reviewer a static path through the code is enough). Each finding has a confidence: `shown` (a test, run or trace shows it), `traced` (a static path through the code or the spec) or `suspected` (no path yet). Confidence gates only Critical, High and Medium: a `suspected` one is listed with what would verify it, never dropped, and it neither blocks nor passes until the lead has it verified; a `suspected` Low or Info is listed like any other. Low and Info do not block; they are listed in every report until fixed, and they are never treated as accepted by the owner. The lead, not the reviewer, decides whether a Low or Info finding is fixed in the current round or put to the owner at the end of the run; the suggested fix is input to that choice. A security finding of any severity or confidence is reported to the owner at once.

```text
Reviewer: portolan:code-reviewer (independent) | self-check by <author> (not the review gate)
Location (supplied by the lead; the reviewer runs no git): base <full SHA>; branch <branch>; candidate <C as "<tree first 12>/<evidence id>">
Paths read: <absolute paths of the diff file, the file list and every other file read>
Not read: <refused or failed reads, which make the review NOT RUN, or "none">
Files reviewed: <n> of <m> in the changed-file list; not reviewed: <paths and why, or "none">
Findings:
| ID | Severity | Category | File:line | Finding | Evidence | Confidence | Suggested fix |
|---|---|---|---|---|---|---|---|
| R<round>-<n> | Critical/High/Medium/Low/Info | correctness/security/tests/scope/contract/maintainability | <path:line> | <what is wrong> | <quoted line, and for Medium and above the failure path> | shown/traced/suspected (<what would verify it>) | <smallest fix> |
Confirmations (no defect; not findings): <what you checked and found correct, one line each, or "none">
Previous findings (from the ledger): <id: closed (confirmed on this candidate) | not resolved | partly resolved, or "none">
Security findings: <ids, any severity, or "none"> (listed first when the lead reads the report)
Needs verification: <ids of suspected Critical, High or Medium findings, or "none">
Verification of <finding id>: shown | traced | ruled out | inconclusive (<evidence>); one line per item, only when briefed to verify
Verdict: PASS (no open Critical, High or Medium finding, and "Needs verification" is "none") | FAIL (an open Critical, High or Medium finding with a shown or traced path; FAIL wins when ids also need verification) | none yet: needs verification (until the lead has the listed ids verified, the report is evidence, not a verdict)
```

## Plan audit report

```text
Reviewer: portolan:code-reviewer (plan audit; independent, read-only)
Plan: <path of plan.md> and <n> phase files
Audit: whole | what changed since the last audit
Paths read: <absolute paths of every file read>
Not read: <refused or failed reads, which make the audit NOT RUN, or "none">
Earlier findings: <id: settled | not settled | left as it is; or "none">
Findings (must fix first; ids go on from the earlier report):
| ID | Group | Where | Finding | Evidence | Origin | Simplest fix |
|---|---|---|---|---|---|---|
| A<n> | must fix/optional | <file and section> | <what is wrong or could be better; for harm, how it would happen> | <quoted lines, or the search> | first audit/change/missed before | <smallest change, for the owner to decide> |
Questions (each: finding ids, or the answer with its reason in one line):
Better or simpler way: <...>
Outdated: <...; not checked: <what, or "none">>
Understandable in a few minutes: <...>
Sound: <...> | no code
Later features: <...> | none named | no code
Result: <n> must fix, <n> optional; the owner decides on each | NOT RUN: <what could not be read>
```
