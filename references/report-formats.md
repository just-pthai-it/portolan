# Report formats

Every worker ends with exactly one report in the format its brief names. Evidence is the command, its exit code and the relevant lines of its output from this run, redacted: never include secrets, tokens, environment dumps or unrelated local paths. Keep reports short: no narrative, no restated brief. The lead saves each report in the task's `reports/` folder under the ignored `plans/` only with cook's helper `report-save` (`--run none` only outside any run; a cook run and a standalone review use the run id `reports-init` printed; "Task folders" in [gates.md](gates.md)), never by writing there itself; never copy reports or raw transcripts into tracked files. What the lead saves is the worker's report as returned, complete and unedited: its headings, tables, evidence and attribution stay. The only changes are a secret value or token, an environment dump or an unrelated local path, each replaced by what it is and where, and, for an invalid report, a first line saying so. The lead's own notes and status go into the ledger or the step log, never into a saved report, and raw transcripts are never saved. A report that redaction leaves unusable as evidence is handled as an invalid report ("Worker failures and stale results" in [qc-rounds.md](qc-rounds.md)).

## Result rule

Each required check, and each gate, is PASS, FAIL or NOT RUN. Precedence, highest first:

1. Any required check or gate FAIL: the result is FAIL.
2. Otherwise, any required check or gate NOT RUN (including a stale or invalid result, a missing worker, or a comparison that could not run), or, in a cook run, a phase of the plan not built, or (for the cook run's result only, never a worker's own report) an open `security` row in the run's last ledger version or a raised security concern no ledger holds, whenever it was raised: the result is PARTIAL.
3. Otherwise, a blocking finding the owner explicitly accepted: the result is PASS, listed with "accepted by the owner" and the owner's quoted words.
4. Otherwise: PASS.

Optional checks are reported separately and never change the result. A file that went missing or a check that could not run is never a PASS.

How a check's outcome counts:

- Every FAIL and NOT RUN carries one cause: `environment` (a missing or broken prerequisite, such as a tool, service, credential, network access or setup), `code` (the code under test), `test` (the check itself is wrong) or `unknown`. Flaky and pre-existing are evidence written next to the cause, never results or causes of their own. A cause never changes the result.
- A check that fails and then passes on a rerun is FAIL (flaky). Every attempt is reported. The one exception is the rerun after the owner repaired the environment ("Environment failures" in [qc-rounds.md](qc-rounds.md)).
- A wait limit you set yourself that runs out makes the check NOT RUN (timed out), unless a failure was already seen; a test runner's own per-test timeout is a FAIL.
- A check that cannot run because something it needs is missing (a package, tool, service, credential or input) is NOT RUN, cause `environment`, naming what it needs, even when the attempt exits non-zero (such as a module-not-found error); never FAIL, and nothing is installed, mocked, stubbed or skipped around it to make it run. It goes to the owner or the environment, never to a builder. A refused access and a stale or invalid report are NOT RUN too. A real assertion failure stays FAIL, whatever its cause, and goes on the fix list with its cause as evidence; with cause `environment` it goes to the owner instead, and to a builder only when the owner chooses the test fix ("Environment failures" in qc-rounds.md). A runner skip caused by a missing input, and a tool that left no readable result, are also NOT RUN. A different check never stands in for one that could not run.
- A NOT RUN that the lead decides itself (a stale or invalid report, a missing worker, its own wait limit, a check target not confirmed) has no tester row: the lead gives its cause where it records it, `environment` when a worker, an access, a prerequisite or a confirmation is missing, otherwise `unknown`.
- A failure is "pre-existing" only when the same command also fails on the base; without that run it is "pre-existing: unverified".

## Builder report

```text
Location: <output of git rev-parse --show-toplevel> @ <output of git rev-parse HEAD> on <output of git symbolic-ref --short HEAD>
Status: DONE | PARTIAL | BLOCKED
Changed files (new files included), or "none" when this dispatch changed nothing ("none" is not a path):
- <path>: added | modified | deleted | renamed from <old path>; <one line on why>
Self-checks (labelled; they never replace the test or review gate):
- <command>: <exit code>; <key output lines>
Not done: <scope items not done and why, or "none">
Fix items (fix skill only):
- <item id>: fixed (<files>) | not fixed (<why>) | disputed (<why>)
Missing inputs and questions: <for the lead to relay, or "none">
```

## Tester report

```text
Location: <toplevel> @ <HEAD> on <branch>
Candidate: <C from the brief, as "<tree first 12>/<evidence id>">
Declared generated outputs: <paths the plan says the checks write (they must be ignored by git, and are not part of the candidate identity), or "none">
Checks:
| # | Check | Required | Command | Result | Cause | Evidence |
|---|---|---|---|---|---|---|
| 1 | <name> | yes/no | <exact command> | PASS/FAIL/NOT RUN | <FAIL or NOT RUN: environment/code/test/unknown, plus "flaky" or "pre-existing" (": unverified") when they apply; PASS: "-"> | <exit code; key output lines> |
Result: PASS | PARTIAL | FAIL (by the result rule)
Not run: <check: reason, and what would let it run>
Failures: <check: first failing assertion or error, with file:line when known>
Verification of <finding id>: shown | traced | ruled out | inconclusive (<evidence>); only when briefed to verify one finding
Files created or changed by the checks that git does not ignore: <paths, or "none">; never delete or revert them
Edits: none. No test or source file was edited.
```

## Review report

Severity scale:

- **Critical**: data loss, a security hole, or the change cannot work.
- **High**: an acceptance criterion is not met, or behavior is wrong in a common case.
- **Medium**: wrong in an edge case, a missing test for new behavior, or a scope or contract deviation.
- **Low**: maintainability or clarity problem with no behavior impact.
- **Info**: an observation about something that could be better; no change needed.

A check that found no defect (an acceptance criterion met, a test that covers the change) is a confirmation, not a finding: it goes on the Confirmations line, never into the findings table.

Critical, High and Medium block the review gate, but only with evidence: a concrete failure path that can be reached, supported by code, a test, the spec or a trace (the input or state, the path through the code, the wrong result; for the read-only reviewer a static path through the code is enough). Each finding has a confidence: `shown` (a test, run or trace shows it), `traced` (a static path through the code or the spec) or `suspected` (no path yet). Confidence gates only Critical, High and Medium: a `suspected` one is listed with what would verify it, never dropped, and it neither blocks nor passes until the lead has it verified ([qc-rounds.md](qc-rounds.md)); a `suspected` Low or Info is listed like any other. Low and Info do not block; they are listed in every report until fixed, and they are never treated as accepted by the owner. The lead, not the reviewer, decides whether a Low or Info finding is fixed in the current round or put to the owner at the end of the run ([qc-rounds.md](qc-rounds.md)); the suggested fix is input to that choice. A security finding of any severity or confidence is reported to the owner at once.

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
Verification of <finding id>: shown | traced | ruled out | inconclusive (<evidence>); only when briefed to verify one finding
Verdict: PASS (no open Critical, High or Medium finding, and "Needs verification" is "none") | FAIL (an open Critical, High or Medium finding with a shown or traced path; FAIL wins when ids also need verification) | none yet: needs verification (until the lead has the listed ids verified, the report is evidence, not a verdict)
```

## Debugger report

```text
Location: <toplevel> @ <HEAD> on <branch>
Symptom: <as reported, with the reproduction command>
Reproduced: yes (<command>; <key output>) | no (<what was tried>)
Hypotheses tested:
- <hypothesis>: <command or file:line read>; confirmed | ruled out
Root cause: <file:line and mechanism>; confirmed by <evidence> | hypothesis only
Fix: applied (<files>; within the brief's scope) | proposed (<sketch>) | none
Verification: <command>: <result>
Missing inputs and questions: <or "none">
```

## Planner report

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

## Plan audit report

The report of the optional, read-only plan audit ("Plan audit" in the code-review skill), checking a plan against the inputs it lists before the owner approves it.

```text
Reviewer: portolan:code-reviewer (plan audit; independent, read-only)
Plan: <path of plan.md> and <n> phase files
Paths read: <absolute paths of every file read>
Not read: <refused or failed reads, which make the audit NOT RUN, or "none">
Findings:
| ID | Kind | Where | Finding | Evidence | Recommendation |
|---|---|---|---|---|---|
| A<n> | coverage/contradiction/verifiability/ownership | <file and section> | <what is wrong> | <quoted plan and input lines> | <smallest change, for the owner to decide> |
Confirmations (no defect; not findings): <one line each, or "none">
Result: <n> findings; the owner decides on each recommendation
```

## Cook end report

```text
Task: <task folder name>
Base: <full SHA> (<what it is, such as HEAD of feature-x>)
Branch and worktree: <branch> at <path>
Ignore lines added to .gitignore: <lines, or "none">; .gitignore dirty before cook: yes | no; not committed, and stays out of commits unless the owner separately authorizes it
Input set: <set id>; each input: <path>, sha256 <first 12>, read in the worktree | in place | from a copy <path>
Reports: <reports folder>; run directory <path> (local: plans/ is ignored; never staged)
Candidate C: base <full SHA>; tree <full id>; evidence id <id>; candidate.patch sha256 <full>; files.txt sha256 <full>
Candidate files: <n> (list: <files.txt path>); excluded input paths: <list or "none">
Index audit: clean | <staged entries>
Ignored outputs created by the checks (not part of the candidate identity): <paths, or "none">
Final full run: <tester report path> | not needed: every required check passed on this C in <tester report path>
Phases: <each phase: built | not built: reason (NOT RUN)>
Final checks: tripwire against the baseline <exit code>; verify-inputs <exit code>; candidate check against C <exit code>
Setup check: tripwire against the pre-setup snapshot <exit code>
Gates:
| Gate | Result | Fix rounds used (whole run chain) | Evidence |
|---|---|---|---|
| test | PASS/FAIL/NOT RUN | <n>/3 or unverified since <run id> | <report path> |
| review | PASS/FAIL/NOT RUN | <n>/3 or unverified since <run id> | <report path> |
Result: PASS | PARTIAL | FAIL (by the result rule)
Outstanding findings: <every row still open in the run's last ledger version, open `security` rows included, whoever raised them, and any security concern no ledger holds, marked "not in a ledger": id, severity, disposition, status, one line, no secret value; Low and Info included; or "none">
Decide batch: asked in one message before this report (recorded choices reused, not asked again) | not asked: <"no owner could answer" or "the run stopped">, so every item below stays open with the choice "not asked", and nothing was written | none asked: every item has a recorded choice, which applies | none (no decide items); "asked" only when that message was actually sent in this conversation, never inferred
| ID | Severity | Why decide | Owner's choice | Outcome |
|---|---|---|---|---|
| <id> | Low/Info | <out of scope / pre-existing, outside the diff / partial fix / recheck cannot confirm / not simple / workaround: what stays unsolved / late, outside the recheck focus / fix-now, rounds used> | fix now / debug / track locally / file externally / drop / no answer: "<quoted words>" / not asked | <closed r<N> (reviewer confirmed) / for a new cook run / debug after the run / pending for the task's decisions.md (recorded in the step log; added as cook step 8.3 says) / to file after the run, once the owner authorizes that filing / dropped / open> |
Accepted by the owner: <blocking or security finding id and the owner's quoted words; or "none">
Commit: committed and verified: <SHA> "<subject>", tree <id>, parent <B>, files <n>, `git diff --stat B..SHA`: <summary> | not committed: <reason: the result is not PASS, a phase was not built, no commit authority, save-order check stopped (the helper's reasons, quoted), or save-order check NOT RUN> | stopped: <what was seen>; BR observed at <SHA or B>; staged: <paths or "none">; <outcome known / outcome unknown>
The Result line is the gates' outcome and the Commit line the commit's: a PASS whose commit stopped has no verified commit, and nothing is published from it. The Commit line is one line in exactly one of its three forms above, never split into bullets or reworded.
Handoff: <end-of-run record in the run directory> (read-only; it grants nothing); push, pull request, merge and cleanup are separate git steps the owner authorizes one by one, starting only from a commit that is committed and verified
Questions for the owner: <or "none">
```

## Cook NOT RUN report

Used when cook ends without a gated candidate. It has no candidate, no gate table and no handoff.

```text
Task: <task folder name>
Result: NOT RUN
Stopped at: <step>; reason: not a task folder | setup problem | path or branch collision | tracked files under .portolan/ or plans/ | ignore setup not possible or changed since confirmation | actual path not ignored | no authorizer | access refused | tripwire or input check failed or could not run | changed-path check stopped | builder report unusable after its redispatch | unsupported path | report save failed | no candidate
What failed: <the access, check or command, its exit code, and the helper's one-line reason, redacted>
Created so far: <nothing | .gitignore lines, W, BR and the run directory, all kept and uncommitted; nothing belonging to another run was touched>
Base and inputs: <B and the set id if pinned, or "not pinned">
Open security concerns: <id or "not in a ledger", and one line of status, no secret value; or "none">
What would let it run: <one or two lines>
Questions for the owner: <or "none">
```
