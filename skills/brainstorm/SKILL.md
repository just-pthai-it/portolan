---
name: brainstorm
description: Work out with the owner what to build and, where a choice matters, how to build it, one question at a time. Use it first, before answering or reading code, when an idea or request is vague, when scope or success criteria are unclear, when the owner asks how something should be built, stored or designed ("how should we ...?", "where should we store ...?", in any language), wants to go on with an idea from an earlier session, or says "let's brainstorm". Not for a small request that is already clear.
argument-hint: "[idea, topic or task folder]"
---

# Brainstorm

The lead runs this in the main session, with the owner. Purpose: the plan rests on the owner's decisions, not on guesses.

## Asking

Read `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md` before the first question. When there are real options, ask in its format; otherwise ask the plain question.

- **One question per message**, then wait for the answer. One question means one topic: never bundle two, even short or related ones ("who uses the file, and what for?" is two: ask who, then what for).
- Ask only what changes the outcome, and first what blocks planning.
- Never decide for the owner, and never invent users, requirements, business rules, permissions or approvals. An unanswered point stays an open question.
- Say which is which: what the owner asked for, what you observed or found documented, and what you infer or assume.
- When parts of the work do not depend on each other, offer to split them before the detailed questions, and agree which part comes first.
- The owner can stop at any point; then go to "End".

## Both parts

Start from what exists: the request, a task folder under `plans/` on this topic with its `decisions.md` (ask when unsure which), and the code where it matters (the `scout` skill for a quick map, `research` for outside facts). Skip what is already clear. Whatever the topic, cover failure and empty states, and the effect on different roles, existing users and data.

## First, what to build

A question only about how to build an agreed or existing feature means that this part is settled: say in one line what you take as settled and from where, and ask about a gap only when it would change the technical choice.

Otherwise cover what the work needs: the problem and who has it; the outcome that means success; what is in and out of scope; acceptance criteria someone could check; constraints such as compatibility, privacy or deadlines.

## Then, how to build it

Only where a choice matters, and never while the scope or the acceptance criteria are still open: note a point on how that the owner raises early, and take it up after. When a scope decision needs a fact, such as feasibility or rough cost, tell the owner briefly, then ask the scope question again. Ground each choice in the code and in documented facts, and give the approaches with their trade-offs. Cover what the work needs: interfaces and contracts; data, migrations and compatibility; security and privacy; how it will be tested; risks, and what would make you revisit the choice.

## Record

- Write each entry when the owner decides it. Record only what the owner actually said or decided: the problem and the outcome in the owner's words, the scope, the acceptance criteria and the choices. A "you decide" is recorded as a delegation with the bounds the owner set, and your choice stays inside them.
- Task decisions go to `decisions.md` in the task's folder ([template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md)): the folder it already has, otherwise a new `plans/YYMMDD-HHMM-<slug>/` (local time, kebab-case slug).
- An architecture decision that spans tasks goes to the repository's decision convention, or `docs/decisions/` if it has none ([template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decision-record-template.md)). It must be public-safe, and it is committed only through the `git` skill with the owner's yes.

## End

First check all decisions together. A contradiction, or a point that reads two ways, is one more question, or an open one when the owner wants to stop. Suggest leaving out what the outcome does not need; the owner decides.

Then summarize the decisions, the open questions and the inputs the build gates still lack: an approved API contract for backend work, an approved design for UI work, explicit approval of any destructive migration or breaking API change (`${CLAUDE_PLUGIN_ROOT}/references/gates.md` says what counts). Never assume one. Unless the owner drops the idea or wants it done directly, suggest `/portolan:plan <task folder>`, or `/portolan:plan <topic>` when nothing was recorded. The suggestion is not an approval and starts nothing.
