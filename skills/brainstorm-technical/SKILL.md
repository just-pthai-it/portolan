---
name: brainstorm-technical
description: Work out with the owner how to build an agreed feature, one question at a time - approaches and trade-offs, contracts and designs the gates need, data and migration impact, risks and the test strategy. Use when what to build is settled but the technical approach, architecture or interfaces are not, or when the owner asks to brainstorm a design.
argument-hint: "[topic]"
---

# Brainstorm technical

The lead runs this in the main session, with the owner. Purpose: choose how to build something with the owner, so the plan starts from decisions that fit the codebase and the gates.

Read `${CLAUDE_PLUGIN_ROOT}/references/brainstorming.md` before the first question: it says how to ask, what to record and how to end. Above all, **one question per message**: one topic, then wait for the answer. When there are real options, ask in the format of `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`.

## How

- Check that what to build is settled. If the problem, scope or acceptance criteria are still open, run `brainstorm-features` first.
- Ground it in facts: the current code (the `scout` skill) and outside facts such as library or platform behavior (`research`). Say which facts are documented and which are inferred.
- Present two to four approaches with their trade-offs for each real choice.
- Cover what the work needs: the approach; interfaces and contracts; data, migrations and compatibility; security and privacy; how it will be tested and verified; risks and what would make you revisit the choice.
- Name the inputs the build gates will need (`${CLAUDE_PLUGIN_ROOT}/references/gates.md`): an approved API contract for backend work, an approved design for UI work, and explicit approval of any destructive migration or breaking API change. A missing one stays an open question; never assume it.
- Reversible implementation details inside the agreed scope need no decision; keep the owner's questions for choices that matter.

## Before writing under `plans/`

Follow "Local files" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`, with H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash (without the prefix in PowerShell or cmd), and write nothing there if a check stops.

## End

Also list the gate inputs that are still missing.
