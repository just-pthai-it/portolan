---
name: debug
description: Find the root cause of a bug or failing check from evidence before changing code. Inline for small bugs; for larger ones the lead dispatches portolan:debugger.
argument-hint: "[symptom or failing command]"
---

# Debug

## Inputs

- The symptom: `$ARGUMENTS`, or the brief. It needs the command or steps that show the problem, the actual result and the expected result.

## If you are the lead: choose

- **Inline** when the bug reproduces with one command, the cause is likely in one or two files, and the fix is inside the current scope.
- **Otherwise** dispatch `portolan:debugger` with a brief (`${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`) that states whether it may apply a fix and in which files.

## Steps

When your brief names a worktree, follow the worker rules in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md` throughout: the location check first, absolute paths, and its shell rule for every command.

At any point, if the evidence shows signs of ongoing harm (data loss, corruption or a spreading failure), stop before the next reproduction and before anything else that could make it worse. Report at once with the evidence and the options to contain it; act on none of them without the owner.

1. Write down the symptom exactly: the command, the output, expected versus actual. If any part is missing, stop and ask for it (the debugger reports it instead).
2. Reproduce it. If it does not reproduce, report what you tried and stop; do not guess a fix.
3. Narrow it down one hypothesis at a time. For each, run a command or read the specific file:line that confirms or rules it out, and record the result. Look at the stack trace locations and at recent changes in the area (`git log -p -- <path>`, `git diff`).
4. Name the root cause with its evidence: file:line and the mechanism. Say whether it is confirmed or still a hypothesis.
5. Fix only when your scope allows it (the debugger's brief, or the lead's agreed scope): the smallest change, plus a test that fails before the fix because of the bug itself (a load error, or a run in which no test executed, does not count) and passes after it, when the project has tests. When the fix needs a change outside that scope, report the root cause and a proposed fix instead.
6. Verify: re-run the reproduction and the relevant checks.
7. Cook never dispatches the debugger. If you changed files in the worktree of an unfinished cook run, say so in your report: cook treats any change as a new candidate, which is checked and reviewed again.

## Debugger report

End with exactly one report in this format; inline, give the same fields in your reply. Evidence is the command, its exit code and the relevant lines of its output from this run, redacted: never include secrets, tokens, environment dumps or unrelated local paths. Keep it short: no narrative, no restated brief.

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
