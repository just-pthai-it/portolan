---
name: brainstorm-technical
description: Work out with the owner how to build an agreed feature, one question at a time - approaches and trade-offs, contracts and designs the gates need, data and migration impact, risks and the test strategy. Use when what to build is settled but the technical approach, architecture or interfaces are not, or when the owner asks to brainstorm a design.
argument-hint: "[topic]"
---

# Brainstorm technical

The lead runs this in the main session, with the owner. Purpose: choose how to build something with the owner, so the plan starts from decisions that fit the codebase and the gates.

## How

- Check that what to build is settled. If the problem, scope or acceptance criteria are still open, run `brainstorm-features` first.
- Ground it in facts: the current code (the `scout` skill) and outside facts such as library or platform behavior (`research`). Say which facts are documented and which are inferred.
- **One question per message.** Ask a single question, then end your message and wait for the answer. One question means one topic: never bundle two, even short or related ones, and not under a single question mark ("who is it for, and what problem does it solve?" is two). Present two to four approaches with their trade-offs, mark your recommendation, and say whether each is a complete fix or a workaround (format: `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`).
- Cover what the work needs: the approach; interfaces and contracts; data, migrations and compatibility; security and privacy; how it will be tested and verified; risks and what would make you revisit the choice.
- Name the inputs the build gates will need (`${CLAUDE_PLUGIN_ROOT}/references/gates.md`): an approved API contract for backend work, an approved design for UI work, and explicit approval of any destructive migration or breaking API change. A missing one stays an open question; never assume it.
- Reversible implementation details inside the agreed scope need no decision; keep the owner's questions for choices that matter.

## Record

- Task decisions go to `plans/<topic>/decisions.md`, one entry per decision with its scope, the approver, the date and a non-sensitive quote or reference (`${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md`). Record only what the owner actually decided. `plans/` is private and local: before the first write under it, follow "Local files" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`, with H = `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash (without the prefix in PowerShell or cmd), and write nothing there if a check stops.
- An architecture decision that spans tasks goes to a decision record under the repository's convention, or `docs/decisions/` if it has none (`${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decision-record-template.md`). It must be public-safe, and it is committed only through the `git` skill with the owner's yes.

## End

Summarize the decisions, the gate inputs still missing and the open questions. When the decisions a plan needs are settled, suggest `/portolan:plan <topic>`. The suggestion is not an approval and starts nothing.
