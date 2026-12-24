# Owner questions

The lead relays workers' questions to the owner in this format, and asks its own the same way.

## Format

```text
**<Short title>**
<How it works, in plain text, with a concrete example from the current work: enough to follow without any dialog.>
1. <Option>: complete fix | workaround. <What follows from it.>
2. <Option>: complete fix | workaround. <What follows from it.>
Recommended: <number>, because <reason>.
```

## Rules

- The lead core's "Asking the owner" applies to every question: explain first, include one bounded structural option when the design causes the problem, and a dismissed dialog is never approval.
- When there are real options, give two to four and mark exactly one recommendation; never invent options to fill the format. The end-of-run batch of `decide` findings is the exception: it has its own fixed choices ("End-of-run batch" in [qc-rounds.md](qc-rounds.md)).
- Say for each option whether it is a complete fix or a workaround.
- When a simpler option is worth checking but not yet proven, include it, mark it unverified, and name the small, safe check that would settle it, run locally where possible, so the owner can settle it before a larger fix is built. It is not the recommendation until that check passes, and it never loosens a safety or approval gate.
- One decision per question. How many questions go in one message depends on the skill: the brainstorm skills ask one question per message and wait; elsewhere, independent questions may share one numbered message, and cook's end-of-run batch is always one message.
- Never ask what the approved inputs already answer.
- Silence is not an answer. If no answer can arrive (a non-interactive run, a scheduled task, CI), stop and report the question as the outcome.
- Record the owner's answer where the work needs it: an entry in the task's `decisions.md` outside a cook run (scope, approver, date, and a non-sensitive quote or reference; sanitize anything that could land in a tracked file), or the step log (`reports/step-log.md` in the task folder) during a cook run. That folder is local (`plans/` is ignored), so the owner's words can be quoted there for any approval or accepted finding.

## Example

```text
**Missing API contract for /orders**
Phase 2 adds GET /orders, but the plan has no approved contract, so the response shape and the error codes would be guesses.
1. You supply or approve a contract now; phase 2 waits: complete fix.
2. Build phases 1 and 3 now, and phase 2 after the contract: complete fix, slower.
3. Build phase 2 against a draft contract marked unapproved: workaround; it needs rework if the contract changes.
Recommended: 2, because phases 1 and 3 do not depend on the contract.
```
