---
name: debug
description: Find the root cause of a bug or failing check from evidence. Use it first, before running or changing anything, when something fails and the cause is unknown, in any language, such as "why does this fail?", "it crashes when ..." or "this worked yesterday". Not for a known cause (build) or a list of findings (fix).
argument-hint: "[symptom or failing command]"
---

# Debug

## Inputs

- The symptom: `$ARGUMENTS`, or the brief. It needs the command or steps that show the problem, the actual result and the expected result.

## If you are the lead: choose

- **Inline** when the bug reproduces with one command, the cause is likely in one or two files, and the fix is inside the current scope.
- **Otherwise** dispatch `portolan:debugger` with a brief (`${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`) that states in which files it may make temporary changes, and whether and where it may apply a fix.

## Steps

When your brief names a worktree, follow the worker rules in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md` throughout: the location check first, absolute paths, and its shell rule for every command.

At any point, if the evidence shows signs of ongoing harm (data loss, corruption or a spreading failure), stop before the next reproduction and before anything else that could make it worse. Report at once with the evidence and the options to contain it; act on none of them without the owner.

1. Write down the symptom exactly: the command, the output, expected versus actual. If any part is missing, stop and ask for it (the debugger reports it instead). The log of a red CI run must be of the commit you are fixing; a rerun needs the owner's yes.
2. Before you run a project command, here and below, read what it does, also when the owner named it: which database, service or URL does it touch? Read in one call and run in a later one, never both in the same call (`cat <script>; npm run <name>` runs it unread). Local and disposable ones are fine (data is destroyed only in disposable ones), any other needs the owner's yes, which the debugger's brief quotes. Then reproduce the symptom. If it does not reproduce, report what you tried and stop; do not guess a fix.
3. Narrow it down one hypothesis at a time. For each, run a command or read the specific file:line that confirms or rules it out, and record the result. Look at the stack trace locations, at recent changes in the area (`git log -p -- <path>`, `git diff`) and at similar code that works. Trace a wrong value back to where it starts. Prefer a way to look inside that edits no file; otherwise mark every temporary change (the debugger: only in files its brief names for that) and note what was there.
4. Name the root cause with its evidence: file:line and the mechanism. Never fix a hypothesis: report it with the check that would settle it. A temporary change that tests it is fine.
5. Fix the confirmed cause where it starts, and only when your scope allows it (the debugger's brief, or the lead's agreed scope): the smallest change, plus a test that fails before the fix because of the bug itself (a load error, or a run in which no test executed, does not count) and passes after it, when the project has tests. Report the root cause and a proposed fix instead when the fix needs a change outside that scope, is only a workaround the owner has not chosen (such as a retry, a longer timeout or a catch-all handler), or would, beyond what the owner asked, change agreed behavior, an interface, stored data, access rights or dependencies. Remove a fix that does not work before you try another or report. After three, stop and ask the owner (the debugger reports it): say what each one showed, and that the design itself may be the problem.
6. Before any report, undo exactly the temporary changes you marked. Take these and a failed fix out by hand, never with a git restore, checkout, stash or reset, which could take the owner's changes along. After a fix, verify last: re-run the reproduction and the relevant checks.
7. Look for the same mistake elsewhere and report where it is; do not fix it.
8. Cook never dispatches the debugger. If you changed files in the worktree of an unfinished cook run, say so in your report: cook treats any change as a new candidate, which is checked and reviewed again.

## Debugger report

End with exactly one report in this format; inline, cover the same points in plain words. Evidence is the command, its exit code and the relevant lines of its output from this run, redacted: never include secrets, tokens, environment dumps or unrelated local paths. Keep it short: no narrative, no restated brief.

```text
Location: <toplevel> @ <HEAD> on <branch>
Symptom: <as reported, with the reproduction command>
Reproduced: yes (<command>; <key output>) | no (<what was tried>)
Hypotheses tested:
- <hypothesis>: <command or file:line read>; confirmed | ruled out
Root cause: <file:line and mechanism>; confirmed by <evidence> | hypothesis only; next check: <what would settle it>
Fix: applied (<files>; within the brief's scope) | proposed (<sketch>; for a workaround, what it leaves unsolved) | none
Verification: <command>: <result>
Same mistake elsewhere (not fixed): <file:line each, "none found", or "not searched">
Missing inputs and questions: <or "none">
```
