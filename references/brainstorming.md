# Brainstorming

Shared by `brainstorm-features` (what to build) and `brainstorm-technical` (how to build it). The lead runs both in the main session, with the owner.

## Asking

- **One question per message.** Ask a single question, then end your message and wait for the answer. One question means one topic: never bundle two, even short or related ones, and not under a single question mark ("who is it for, and what problem does it solve?" is two).
- When there are real options, give two to four with their trade-offs, mark your recommendation, and say whether each is a complete fix or a workaround ([owner-questions.md](owner-questions.md)).
- Ask only questions whose answer changes the outcome. Sort the open points into those that block planning and those that can wait, and ask the blockers first.
- Never decide for the owner, and never invent users, requirements, business rules, permissions or approvals. An unanswered point stays an open question.
- Keep apart what the owner asked for, what you observed and what you assume, and say which is which.
- When the work has parts that do not depend on each other, offer to split them.

## Cover

Whatever the topic, cover failure and empty states, how different roles or users are affected, and the effect on existing users and data.

## Record

- Record only what the owner actually decided. A "you decide" is recorded as a delegation with the bounds the owner set, and your choice stays inside them. Task decisions go to `decisions.md` in the task's folder: the one it already has (ask the owner when unsure which), otherwise a new `plans/YYMMDD-HHMM-<slug>/`, created as "Task folders" in [gates.md](gates.md) says; one entry per decision with its scope, the approver, the date and a non-sensitive quote or reference ([decisions template](../skills/plan/references/decisions-template.md)).
- A decision that spans tasks (architecture) goes to the repository's decision convention, or `docs/decisions/` if it has none ([decision record template](../skills/plan/references/decision-record-template.md)). It must be public-safe, and it is committed only through the `git` skill with the owner's yes.
- `plans/` is private and local: before the first write under it, run the checks the skill you are running names.

## End

Summarize the decisions and the open questions. When the decisions a plan needs are settled, suggest `/portolan:plan <task folder>`, or `/portolan:plan <topic>` when nothing was recorded, so there is no folder. The suggestion is not an approval and starts nothing.
