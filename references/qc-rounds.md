# QC round counting

Cook runs two gates on every candidate, one after the other: the **test gate** (portolan:tester), then the **review gate** (portolan:code-reviewer). Each gate has its own fix-round counter. The candidate must be unchanged before and after each gate.

## After every worker

The same order applies after every worker run in cook: builder, fix-round builder, tester, reviewer, every redispatch, and a worker that returned an invalid report or none at all.

1. **Security first.** Read whatever came back for security findings or a security problem before anything else, even if the report is invalid or incomplete. Report one of any severity to the owner at once, with its evidence, and pause: dispatch nothing until the owner directs. Checks that run afterwards and show the candidate or the main checkout changed are reported separately, as possible staleness.
2. **Main checkout and worktree, before the report is validated.** Run the tripwire against the baseline token you hold, and the input and worktree check (base, branch, worktree path, inputs). Any change, or a check that cannot run, stops the run; never decide that a change is harmless.
3. **Candidate**, when a candidate exists: the candidate check against the C you hold.
4. **Report validation** (format, Location line, the current C). Only now decide on a redispatch.

Run steps 2 and 3 again immediately before any dispatch that follows an owner pause or any other wait, because the main checkout or the worktree may have changed meanwhile.

## Counting

- **Round 0** is the first candidate after the build, checked by both gates. It is not a fix round. Both counters start at 0.
- **A fix round for a gate** is one builder dispatch with the `fix` skill that carries at least one item from that gate, followed by both gates on the new candidate. Add 1 to the gate's counter when the builder is dispatched.
- One builder dispatch with items from both gates adds 1 to each counter.
- Every new candidate goes through both gates again: the review always runs again, and the tester runs every required check the change can affect (when unsure, all required checks). A re-run does not add to a gate's counter unless that gate had items in the fix list.
- A new problem introduced by a fix belongs to the gate that found it; the counter continues, it does not restart.
- **At most 3 fix rounds per gate.** Stop and escalate to the owner when:
  - a gate still fails after its third fix round; or
  - a gate that has used its 3 rounds fails again on a candidate made in the other gate's fix round.
- **Check for an exhausted gate before writing a fix list.** If any gate that failed has used its 3 rounds, escalate first. Its items never go into a fix list, not even one started for the other gate.
- Escalation gives what failed, what the rounds tried, the current evidence, and two to four options in the owner-question format ([owner-questions.md](owner-questions.md)).
- Only the owner can allow more rounds. Record it as "round 4, allowed by the owner: <quoted words>". The lead never extends the limit on its own.

## Worker failures and stale results

- **A worker that cannot be spawned** makes its gate NOT RUN (a missing tester: test gate NOT RUN; a missing reviewer: review gate NOT RUN). The lead never substitutes its own run or review, and a self-check never fills the gap.
- **An invalid or incomplete report** (wrong format, wrong Location, wrong or missing C, missing required fields) gets at most one redispatch with a corrected brief, per worker per round, after the checks above. A second invalid report makes that gate NOT RUN. Redispatches are not fix rounds; record them in the round log.
- **A reviewer whose read is refused** makes the review gate NOT RUN; the content is never handed over another way.
- **A stale result:** if the candidate check fails after a gate (for example a test wrote a file git does not ignore), that gate is NOT RUN for the candidate. Stop and ask the owner; never delete or revert what the worker wrote. Ignored outputs a check creates by design are listed, not counted as a change: they are not part of the candidate identity.
- **A NOT RUN check or gate** does not start a fix round. Stop the affected gate and ask for what is missing.

## Findings ledger

The lead keeps a ledger and writes a new version each round (`findings-r<N>.md` in the run's reports directory; earlier versions are never edited). One row per finding or failing check:

```text
| ID | Gate | Severity | First seen | Status | Evidence |
|---|---|---|---|---|---|
| R0-1 | review | High | r0 <candidate> | open / fix claimed r1 / closed r1 (reviewer confirmed) / disputed / accepted by the owner: "<quoted words>" | <report path> |
| T0-1 | test | n/a | r0 <candidate> | open / closed r1 (tester PASS) | <report path> |
```

- A builder's "fixed" is a claim. A finding is **closed** only when the reviewer confirms it on a later candidate; a failing check is closed only when the tester reports it PASS on a later candidate.
- The lead records and relays every finding. It never dismisses, waives or downgrades one.
- Only the owner can accept an open blocking finding. Quote the owner's words; the finding stays in the end report under "Accepted by the owner".
- Low and Info findings do not block the review gate. They stay listed until fixed and are never treated as accepted by the owner.

## Round log

Keep this table in the cook run file and copy it into the end report:

```text
| Gate | Round | Candidate | Items | Redispatches | Result |
|---|---|---|---|---|---|
| test | 0 | <id> | none | 0 | FAIL (2 checks) |
| review | 0 | <id> | none | 0 | FAIL (R0-1 High) |
| test, review | 1 | <id> | T0-1, T0-2, R0-1 | 0 | PASS, PASS |
```
