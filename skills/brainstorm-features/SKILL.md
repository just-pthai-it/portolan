---
name: brainstorm-features
description: Work out with the owner what to build, one question at a time - the problem, who has it, the outcome, the scope and checkable acceptance criteria - before any technical design. Use when a feature idea or request is still vague, when scope or success criteria are unclear, or when the owner asks to brainstorm a feature.
argument-hint: "[idea or topic]"
---

# Brainstorm features

The lead runs this in the main session, with the owner. Purpose: settle what to build and why, so the plan rests on the owner's decisions and not on guesses.

Read `${CLAUDE_PLUGIN_ROOT}/references/brainstorming.md` before the first question: it says how to ask, what to record and how to end. Above all, **one question per message**: one topic, then wait for the answer. When there are real options, ask in the format of `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`.

## How

- Start from what exists: the request, earlier decisions, and the code where it matters (the `scout` skill for a quick map, `research` for outside facts).
- Cover what the work needs: the problem and who has it; the outcome that means success; what is in and out of scope; acceptance criteria someone could check; constraints such as compatibility, privacy or deadlines; what stays undecided.
- Leave how to build it to `brainstorm-technical`.

## Before writing under `plans/`

Follow "Local files" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`, with H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash (without the prefix in PowerShell or cmd), and write nothing there if a check stops.

## End

If how to build it is still open, suggest `brainstorm-technical` before `/portolan:plan <task folder>` (`<topic>` when nothing was recorded, so there is no folder).
