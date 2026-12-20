---
name: test
description: Run the required checks for a change and report PASS, FAIL or NOT RUN per check, with the command output as evidence. Never edits tests or source. Used by portolan:tester, and by the lead to verify a change.
argument-hint: "[scope or plan path]"
---

# Test

## Inputs

- A brief naming the required checks with exact commands, the candidate C and the worktree. When the lead invokes this skill directly, `$ARGUMENTS` names the scope or the plan whose required checks apply.

## If you are the lead

Dispatch `portolan:tester` with a brief (`${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`). Inside a cook run, cook drives this, and a missing `portolan:tester` makes the test gate NOT RUN: never run the checks yourself in its place. Outside a cook run, if `portolan:tester` is not available, say so, run the steps below yourself, and label the result "inline test run by the lead".

## Steps

1. Location check, as in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`: toplevel, HEAD and branch of W must match the brief, or stop and report. Follow its path and shell rules for everything below. Save `git -C "<W>" status --porcelain` for step 7.
2. Take the required checks from the brief, else from the plan's "Required checks" section. If neither names any, stop: which checks are required is a missing input. You may still run the project's documented commands (package.json scripts, Makefile, CI config) as optional checks.
3. Run each check with its exact command, from the worktree (Git Bash: `cd -- "<W>" && <command>`; PowerShell: `try { Set-Location -LiteralPath '<W>' -ErrorAction Stop } catch { throw }; <command>`). Record the exit code and the lines that show the outcome: the summary, and the first failure with file:line when there is one. Redact secrets, tokens and environment dumps.
4. If you run a check twice, report both runs. Never hide a flaky result.
5. A check that cannot run (missing tool, service, credential or dependency) is NOT RUN, with the reason and what would let it run. Do not install dependencies unless the brief says so.
6. Never edit, delete, skip or weaken a test or a source file, and never change configuration, thresholds or flags to make a check pass. Do not fix failures; report them.
7. Checks may write files only where the brief's declared generated outputs say, and those paths must be ignored by git; they are not part of the candidate identity. List every file a check created or changed that git does not ignore (`git -C "<W>" status --porcelain` before and after), and never delete or revert it: the lead treats a changed candidate as a stale result.
8. Apply the result rule in `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`.

## Report

End with the "Tester report" from `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`.

## Stop conditions

- The location check fails.
- No required check is named.
- A check needs something the brief does not allow, such as installing packages or network access: mark it NOT RUN and say what it needs.
