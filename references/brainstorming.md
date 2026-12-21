# Brainstorming

Shared by `brainstorm-features` (what to build) and `brainstorm-technical` (how to build it). The lead runs both in the main session, with the owner.

## Asking

- **One question per message.** Ask a single question, then end your message and wait for the answer. One question means one topic: never bundle two, even short or related ones, and not under a single question mark ("who is it for, and what problem does it solve?" is two).
- When there are real options, give two to four with their trade-offs, mark your recommendation, and say whether each is a complete fix or a workaround ([owner-questions.md](owner-questions.md)).
- Never decide for the owner, and never invent users, requirements, business rules, permissions or approvals. An unanswered point stays an open question.

## Record

- Record only what the owner actually decided. Task decisions go to `plans/<topic>/decisions.md`, one entry per decision with its scope, the approver, the date and a non-sensitive quote or reference ([decisions template](../skills/plan/references/decisions-template.md)).
- A decision that spans tasks (architecture) goes to the repository's decision convention, or `docs/decisions/` if it has none ([decision record template](../skills/plan/references/decision-record-template.md)). It must be public-safe, and it is committed only through the `git` skill with the owner's yes.
- `plans/` is private and local: before the first write under it, run the checks the skill you are running names.

## End

Summarize the decisions and the open questions. When the decisions a plan needs are settled, suggest `/portolan:plan <topic>`. The suggestion is not an approval and starts nothing.
