# Owner questions

Only the lead asks the owner. Workers put their questions in their reports, and the lead relays them in this format.

## Format

```text
**<Short title>**
<The mechanism in one or two lines, with a real example from the current work.>
1. <Option>: complete fix | workaround. <What follows from it.>
2. <Option>: complete fix | workaround. <What follows from it.>
Recommended: <number>, because <reason>.
```

## Rules

- Two to four options. Mark exactly one recommendation. The end-of-run batch of `decide` findings is the exception: it has its own fixed choices ("End-of-run batch" in [qc-rounds.md](qc-rounds.md)).
- Say for each option whether it is a complete fix or a workaround.
- One decision per question. Batch independent questions in one message, numbered.
- Never ask what the approved inputs already answer. Never offer an option that invents a requirement, endpoint, business rule, permission or approval.
- Silence is not an answer. If no answer can arrive (a non-interactive run, a scheduled task, CI), stop and report the question as the outcome. For the end-of-run batch, the items stay open in the end report and nothing is written.
- Record the owner's answer where the work needs it: an entry in `plans/<topic>/decisions.md` outside a cook run (scope, approver, date, and a non-sensitive quote or reference; sanitize anything that could land in a tracked file), or the round log in the run's reports directory during a cook run. That directory is local (`plans/` is ignored), so the owner's words can be quoted there for any approval or accepted finding.

## Example

```text
**Missing API contract for /orders**
Phase 2 adds GET /orders, but the plan has no approved contract, so the response shape and the error codes would be guesses.
1. You supply or approve a contract now; phase 2 waits: complete fix.
2. Build phases 1 and 3 now, and phase 2 after the contract: complete fix, slower.
3. Build phase 2 against a draft contract marked unapproved: workaround; it needs rework if the contract changes.
Recommended: 2, because phases 1 and 3 do not depend on the contract.
```
