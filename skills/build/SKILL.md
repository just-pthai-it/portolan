---
name: build
description: Write or change code and its tests for a small, clear request. Use it before the first edit when the owner asks in plain words, in any language, such as "add ...", "implement ...", "change ... to ...", "rename ...", "add a test for ..." or "fix ..., it should ...". Not for compiling or running a build, an approved plan (cook), a spec (spec), a vague idea (brainstorm), a list of failures or findings (fix), or a bug of unknown cause (debug).
argument-hint: "[what to build or change]"
---

# Build

How to write code and its tests. "Code" and "Tests" are for every reader. "If you are the lead" is for the main session only: a Portolan worker skips it, and takes its scope, checks and report from its brief and from `fix` when the brief names it. "Report" below means the worker's report, or the lead's reply.

## If you are the lead

The request is `$ARGUMENTS`, or what the owner just asked. Do it yourself, where that code is.

- Do only what was asked. When it needs, or you would add, a change the owner did not ask for to agreed behavior, an interface, stored data, access rights or dependencies, or a lasting structure that no plan chose (such as a plugin system for one export), stop and ask.
- When the work turns out large, say so and suggest `/portolan:plan <topic>`. For an approved plan, suggest `/portolan:cook <task>`.
- Run `debug` first for an unknown cause or a failed fix.
- Run the checks that cover the change, each only when you know which database, URL or service it touches: local and disposable ones are fine (data is destroyed only in disposable ones), any other needs the owner's yes. Say what you checked, with the result, and what you did not.

## Code

- Follow the repository's coding standards and, where they are silent, the conventions of the surrounding code and language, including file naming. Within the agreed scope and structure, prefer a suitable existing file and organize code into modules by responsibility, not by line count.
- Look for existing code to reuse. Of the ways that meet the requirement, take the simplest, and add no option nobody asked for. Never drop error handling, input checks or security for it, and keep a structure the owner or the plan chose.
- Before changing a graphical interface, read `${CLAUDE_PLUGIN_ROOT}/skills/build/references/ui.md`.
- Correct docs in your scope that the change makes wrong; name others in the report.
- Never present a stub or a fake as done. Label an agreed mock as one in the report.

## Tests

- Map each acceptance criterion in your scope, or each behavior the owner asked for, to a check (a test where one fits), or report it as unverified.
- A test asserts the promised behavior or contract, not wording, and takes its expected values from the requirement, never from what the code returns now. Existing code that contradicts the requirement, and that you were not asked to change, is reported as a possible bug, never tested as correct.
- See a new test fail before the change that makes it pass. A run in which no test executed is not such a failure; for a bug fix it must show the bug itself, so a load error is not one either. If you could not see it, report "fails-before-fix: unverified". Never stash or reset to prove it.
- Test the bad and limit cases that the inputs define, and report those they leave open as unverified. An open case is a missing input only when the code cannot be written without the answer.
- Mock only what the test cannot control, unless a repository convention or the plan says otherwise. Never mock the code under test, and shape the data like the real data.
- Report how many tests ran. A run in which none executed is not a pass.
