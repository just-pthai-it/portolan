---
name: test
description: Run the required checks of a change and report PASS, FAIL or NOT RUN with evidence. Use it when a change needs a verdict, in any language, such as "verify this change" or "does it pass all its checks?". Not for running one test command, writing tests (build) or finding why one fails (debug).
argument-hint: "[scope or plan path]"
---

# Test

## Inputs

- A brief naming the required checks with exact commands, the candidate C and the worktree. When the lead invokes this skill directly, `$ARGUMENTS` names the scope or the plan whose required checks apply.

## If you are the lead

Dispatch `portolan:tester` with a brief (`${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`). Inside a cook run, cook drives this, and a missing `portolan:tester` makes the test gate NOT RUN: never run the checks yourself in its place. Outside a cook run, if `portolan:tester` is not available, say so, run the steps below yourself, and label the result "inline test run by the lead".

## Steps

1. Location check, as in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`: toplevel, HEAD and branch of W must match the brief, or stop and report. Follow its path, shell and cleanup rules for everything below. Save `git -C "<W>" status --porcelain` for step 9.
2. Take the required checks from the brief, else from the plan's "Required checks" section. If neither names any, stop: which checks are required is a missing input. You may still run the project's documented commands (package.json scripts, Makefile, CI config) as optional checks.
3. Know what the checks touch. Name the databases, URLs and services each check uses (names only, never credentials). Local and disposable targets are fine, and so are the targets the owner confirmed for the required checks when cook started; your brief lists them with where that confirmation is recorded. A check that would touch any other remote, shared or unknown target is NOT RUN, with the target named. Destructive data actions run only against disposable targets.
4. Run each check with its exact command, from the worktree (Git Bash: `cd -- "<W>" && <command>`; PowerShell: `try { Set-Location -LiteralPath '<W>' -ErrorAction Stop } catch { throw }; <command>`). Record the exit code and the lines that show the outcome: the summary with how many tests ran, and every failing test by name with its error, and file:line when there is one. Redact secrets, tokens and environment dumps.
5. A failing check gets at most one diagnostic rerun. Report every attempt; a fail followed by a pass is still a failure (flaky).
6. A check that cannot run because something it needs is missing (package, tool, service, credential or input), even if the attempt fails with an error such as module not found, or that needs something the brief does not allow such as network access, is NOT RUN (cause `environment`), with the reason and what would let it run (the result rule, step 11). Never install, update or fetch packages or tools to make it run; cook runs the setup commands the owner confirmed before the build. Never run a different check in its place.
7. Before you report that a check could not trigger the behavior it tests, run a known-good control when you can. If the control works but the check did not fire, report FAIL: the check itself is a finding, not a NOT RUN.
8. Never edit, delete, skip or weaken a test or a source file, and never change configuration, thresholds or flags to make a check pass. Do not fix failures; report them. Call a FAIL or NOT RUN pre-existing only with the proof "Pre-existing problems" in `${CLAUDE_PLUGIN_ROOT}/references/qc-rounds.md` asks for; otherwise label it "pre-existing: unverified". Never stash, reset or check out to get that run.
9. Checks may write files only where the brief's declared generated outputs say. List every file a check created or changed that git does not ignore (`git -C "<W>" status --porcelain` before and after), and never delete or revert it: the lead treats a changed candidate as a stale result.
10. Before you report, stop every server or background process you started.
11. Apply the result rule in `${CLAUDE_PLUGIN_ROOT}/references/result-rule.md`; it also says which cause each FAIL or NOT RUN carries and how flaky results, timeouts, skips and pre-existing problems count.

## Tester report

End with exactly one report in this format. Evidence is the command, its exit code and the relevant lines of its output from this run, redacted: never include secrets, tokens, environment dumps or unrelated local paths. Keep it short: no narrative, no restated brief.

```text
Location: <toplevel> @ <HEAD> on <branch>
Candidate: <C from the brief, as "<tree first 12>/<evidence id>">
Declared generated outputs: <paths the plan says the checks write, or "none">
Checks:
| # | Check | Required | Command | Result | Cause | Evidence |
|---|---|---|---|---|---|---|
| 1 | <name> | yes/no | <exact command> | PASS/FAIL/NOT RUN | <FAIL or NOT RUN: environment/code/test/unknown, plus "flaky" or "pre-existing" (": unverified") when they apply; PASS: "-"> | <exit code; key output lines> |
Result: PASS | PARTIAL | FAIL (by the result rule)
Not run: <check: reason, and what would let it run>
Failures: <check: every failing test by name with its error, and file:line when known>
Verification of <finding id>: shown | traced | ruled out | inconclusive (<evidence>); only when briefed to verify one finding
Files created or changed by the checks that git does not ignore: <paths, or "none">; never delete or revert them
Edits: none. No test or source file was edited.
```
