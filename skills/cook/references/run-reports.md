# Run reports

Cook step 6.1 says which of the two applies. Redact as "Evidence and privacy" in cook says. Write the report in the owner's language, its labels and the fixed words below included, and keep every field and the form of each line. The results (PASS, PARTIAL, FAIL, NOT RUN), ids, names, paths, commands and text quoted from someone or something else stay exact.

## Cook end report

```text
Task: <task folder name>
Base: <full SHA> (<what it is, such as HEAD of feature-x>)
Branch and worktree: <branch> at <path>
Input set: <set id>; each input: <path>, sha256 <first 12>, read in the worktree | in place | from a copy <path>
Reports: <reports folder>; run directory <path> (never staged by cook)
Candidate C: base <full SHA>; tree <full id>; evidence id <id>; candidate.patch sha256 <full>; files.txt sha256 <full>
Candidate files: <n> (list: <files.txt path>); excluded input paths: <list or "none">
Index audit: clean | <staged entries>
Ignored outputs created by the checks (not part of the candidate identity): <paths, or "none">
Phases: <each phase: committed <SHA>, <n>/3 fix rounds | in the last commit>
Final checks: tripwire against the baseline taken before setup <exit code>; verify-inputs <exit code>; candidate check against C <exit code>
Gates:
| Gate | Result | Fix rounds used | Evidence |
|---|---|---|---|
| test | PASS/FAIL/NOT RUN | <n>/3 | <report path> |
| review | PASS/FAIL/NOT RUN | <n>/3 | <report path> |
Result: PASS | PARTIAL | FAIL (by the result rule); when nothing else keeps it from PASS, add ": only problems already on the base remain (<ids>)"
Not shown by any check: <each point under "Unverified criteria" in the plan, in a few words; or "none">
Outstanding findings: <every row still open in the run's last ledger version, open `security` rows included, whoever raised them, and any security concern no ledger holds, marked "not in a ledger": id, severity, disposition, status, one line, no secret value; Low and Info included; or "none">
Not reviewed: <what the final review report lists as not reviewed; "none"; or "no final review" when there is none>
Decide batch: asked before this report (recorded choices reused, not asked again) | not asked: <"no owner could answer" or "the run stopped">, so every item below stays open with the choice "not asked", and nothing was written | none asked: every item has a recorded choice, which applies | none (no decide items); "asked" only when the owner was actually asked in this conversation, never inferred
| ID | Severity | Why decide | Owner's choice | Outcome |
|---|---|---|---|---|
| <id> | Low/Info | <out of scope / pre-existing, outside the diff / partial fix / recheck cannot confirm / not simple / workaround: what stays unsolved / late, outside the recheck focus / fix-now, rounds used> | fix now / debug / track locally / file externally / drop / no answer: "<quoted words>" / not asked | <closed r<N> (reviewer confirmed) / for a new or changed phase in the plan, then `/portolan:cook <task>` / debug after the run / pending for the task's decisions.md (recorded in the step log; added as cook step 6.3 says) / to file after the run, once the owner authorizes that filing / dropped / open> |
Accepted by the owner: <blocking or security finding id and the owner's quoted words; or "none">
Commit: committed and verified: <SHA> "<subject>", tree <id>, parent <SHA>, files <n>, `git diff --stat <parent>..<SHA>`: <summary> | not committed: <what is open or NOT RUN> | stopped: <what was seen>; BR observed at <SHA>; staged: <paths or "none">; <outcome known / outcome unknown>
Questions for the owner: <or "none">
Next: you can ask me to push this branch or to open a pull request. | no verified last commit; what would let `/portolan:cook <task>` go on: <one or two lines>
```

The Result line is the gates' outcome and the Commit line the last commit's (the phases' are above): a PASS whose commit stopped has no verified commit, and nothing is published from it. The Commit line is one line in exactly one of its three forms above, never split into bullets, with nothing added or left out. The line "Not shown by any check" is for the reader and changes no result.

## Cook stop report

Used when a cook run ends before its final gates. Nothing is pushed or cleaned up.

```text
Task: <task folder name>
Result: FAIL | PARTIAL (by the result rule, where an open blocking finding is a FAIL; a stop is never PASS); <n> of <m> phases committed (or "no plan read")
Stopped at: <step>; reason: not a task folder | setup problem | path or branch collision | unsafe path | no authorizer | missing input | a phase does not stand alone | access refused | tripwire or input check failed or could not run | changed-path check stopped | builder report unusable after its redispatch | unsupported path | report save failed | fix rounds used | a pre-existing problem blocks the work | commit stopped | waiting for the owner's decision | stopped by the owner | plan change
What failed: <the access, check or command, its exit code, and the helper's one-line reason, redacted>
Phases: <each phase: committed <SHA> | unfinished in W | not built: reason>
Commit, when one stopped: <what was seen>; BR observed at <SHA>; staged: <paths or "none">; <outcome known / outcome unknown>
Base and inputs: <B and the set id if pinned, or "not pinned">
Open findings: <id, severity, disposition, status and one line each, or "none">
Open security concerns: <id or "not in a ledger", and one line of status, no secret value; or "none">
What would let `/portolan:cook <task>` go on: <one or two lines>
Questions for the owner: <or "none">
```
