---
name: brainstorm-features
description: Work out with the owner what to build, one question at a time - the problem, who has it, the outcome, the scope and checkable acceptance criteria - before any technical design. Use when a feature idea or request is still vague, when scope or success criteria are unclear, or when the owner asks to brainstorm a feature.
argument-hint: "[idea or topic]"
---

# Brainstorm features

The lead runs this in the main session, with the owner. Purpose: settle what to build and why, so the plan rests on the owner's decisions and not on guesses.

## How

- Start from what exists: the request, earlier decisions, and the code where it matters (the `scout` skill for a quick map, `research` for outside facts).
- **One question per message.** Ask a single question, then end your message and wait for the answer. One question means one topic: never bundle two, even short or related ones, and not under a single question mark ("who is it for, and what problem does it solve?" is two). When there are real options, use the format in `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`.
- Cover what the work needs: the problem and who has it; the outcome that means success; what is in and out of scope; acceptance criteria someone could check; constraints such as compatibility, privacy or deadlines; what stays undecided.
- Offer options and a recommendation, but never decide for the owner and never invent requirements, users, business rules, permissions or approvals. An unanswered point stays an open question.
- Leave how to build it to `brainstorm-technical`.

## Record

- Task decisions go to `plans/<topic>/decisions.md`, one entry per decision with its scope, the approver, the date and a non-sensitive quote or reference (`${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md`). Record only what the owner actually decided. `plans/` is private and local: before the first write under it, follow "Local files" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`, with H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash (without the prefix in PowerShell or cmd), and write nothing there if a check stops.
- A decision that spans tasks (architecture) goes to the repository's decision convention, or `docs/decisions/` if it has none. It must be public-safe, and it is committed only through the `git` skill with the owner's yes.

## End

Summarize the decisions and the open questions. When the decisions a plan needs are settled, suggest `/portolan:plan <topic>`, or `brainstorm-technical` first if how to build it is still open. The suggestion is not an approval and starts nothing.
