# QC round counting

Cook runs two gates on every candidate, one after the other: the **test gate** (portolan:tester), then the **review gate** (portolan:code-reviewer). Each gate has its own fix-round counter. The candidate must be unchanged before and after each gate.

## After every worker

The same order applies after every worker run in cook: builder, fix-round builder, tester, reviewer, every redispatch, and a worker that returned an invalid report or none at all.

1. **Security first.** Read whatever came back for security findings or a security problem before anything else, even if the report is invalid or incomplete.
   - **Pause.** Report one of any severity to the owner at once, with its evidence and its row's id, and pause: dispatch nothing until the owner directs. Checks that run afterwards and show the candidate or the main checkout changed are reported separately, as possible staleness.
   - **Record before the pause.** Whoever raised the concern, and even if the report is otherwise invalid or stale or no gate result follows, record it before you end your turn to pause. First save that report with every secret value replaced by where it is; if the report is invalid, its first line says so and names the row. Then save a new ledger version with a `security` row for it ("Security rows" below). Once the owner replies, save a new ledger version with the owner's quoted words in the row's status.
   - **Save failure.** If any of these saves fails, stop the run (report save failed) and give the concern as open in the end report (Outstanding findings, or the NOT RUN report's Open security concerns); never describe it as clear.
   - **Repeat exception (the only one).** A concern that repeats an open `security` row does not pause the run again when you can tell it is that same finding (the same failure at the same place, with the same facts, severity and scope, and no new exposure) and the owner has already let the run go on for that row in this run. Save that report redacted and a new ledger version that adds it as evidence on that row (a failed save stops the run, as above), and tell the owner without asking; the added evidence does not make the earlier pause incomplete. A new concern in the same report still pauses. Any doubt, new evidence, a changed severity, scope or place, or a materially changed candidate pauses as usual. So does the first report of a carried row in a run started by a re-entry: an answer from an earlier run never counts, but once the owner lets this run go on for the row, the exception applies in this run.
2. **Main checkout and worktree, before the report is validated.** Run the tripwire against the baseline token you hold, and the input and worktree check (base, branch, worktree path, inputs). Any change, or a check that cannot run, stops the run; never decide that a change is harmless. After a builder, this step also runs the changed-path check below.
3. **Candidate**, when a candidate exists: the candidate check against the C you hold.
4. **Report validation** (format, Location line, the current C). Only now decide on a redispatch.

Run steps 2 and 3 again immediately before any dispatch that follows an owner pause or any other wait, because the main checkout or the worktree may have changed meanwhile.

**Changed-path check (every builder dispatch).** One check after every builder dispatch (round 0, a fix round and a redispatch alike) against a snapshot taken immediately before that dispatch. Each builder reports only the change of its own dispatch; what an earlier dispatch changed, you carry yourself (below). Take the snapshot: `H changed --worktree "W" --base "B" --manifest "M" --expect-set "E" --since "B"` must exit 0; keep its `tree` as S in your own state. As soon as the builder has returned, before any other dispatch, run the same command with `--since "S"`, which must exit 0: the `path` of each entry in its `changed` list is the net change of this dispatch (a rename shows as its old path deleted and its new path added). Compare those paths, normalized (repository-relative, `/` separators, no leading `./`, no trailing `/`), with (a) the paths in the "Changed files" of the builder's report (a `renamed from <old path>` line counts as both paths) and (b) the builder's scope: the owned files of its phases when the plan declares them, otherwise the paths its brief allows; for a fix round, the scope cook step 7.3 sets. With a usable report (in the Builder report format, with a "Changed files" section; full validation is still step 4; an unusable report is an invalid one and gets the redispatch below), a path changed but not reported, a path reported but not changed, or a changed path outside that scope stops the run: ask the owner, and never revert, delete or fix anything yourself. With an unusable or missing report, a changed path outside the scope still stops the run at once; otherwise keep those changed paths, normalized, in your own state as this dispatch's observed change O, and give the builder its one redispatch ("Worker failures" below) with a corrected brief that keeps the original task and scope, may name O as already changed, and asks for a report of only what this dispatch changes, never another dispatch's work. The redispatch has its own snapshot, kept as S2 (keep S as it is), and its own check against it, as above, with `--since "S2"`. Then run the command with `--since "S"` and compare that whole change with O and the redispatch's reported paths together: every path changed since S must be in one of them and in the scope; anything else stops the run for the owner. A second invalid builder report stops the run for the owner; there is no third attempt, and the run goes on only as the owner directs (a new dispatch takes its own snapshot). When the owner lets the run go on after any stop, first record in L each path named and the owner's decision about it, quoted. The next snapshot takes the worktree as it then is, so a path the owner let stand stays in the change and in the candidate, and is reviewed with it.

A parallel group (cook step 4.4) has one snapshot G before the group and one check once every member has returned, never while one still runs, in this order. First see which members' reports are usable (as above). If one is unusable or missing, a changed path outside every member's owned files stops the run at once; otherwise each such member gets its one redispatch, one member at a time: keep the paths changed since G inside its owned files as its observed change O, and redispatch it as above, up to its own S2 check (G kept as it is; a corrected brief that keeps its original task and asks only for its own change, never another member's); the aggregate comparison below replaces the S comparison. A second unusable report from a member stops the run for the owner. Then, with a usable report from every member (a redispatched member's new report in place of its unusable one, with its observed change O added), compare the group's aggregate change since G with all of them together: every changed path must appear in the report or the observed change of a member whose owned files hold it, every reported path must lie in its reporter's owned files, and every path reported by a member that was not redispatched must be changed since G (a redispatched member's report was already compared by its own check). That compares reports with ownership; it cannot tell which builder made a change in the shared worktree, so when that matters, build the phases one at a time. The check sees only the final tracked and non-ignored change of a dispatch or a group: not a change undone before the check, nor ignored files. It is an observation, not a lock or a sandbox.

## Counting

- **Round 0** is the first candidate after the build, checked by both gates. It is not a fix round. Both counters start at 0 in a new run; a gates-only re-entry continues them from the earlier runs (cook's Re-gate step 4). A gate has no fix round left when it has used its rounds or its count is unverified (cook's Re-gate step 4), until the owner adds rounds; every rule below about a gate that has used its 3 rounds applies to it.
- **A fix round for a gate** is one builder dispatch with the `fix` skill that carries at least one blocking item from that gate (a failing check or a `blocking` finding), followed by both gates on the new candidate. Add 1 to the gate's counter when the builder is dispatched. At cook's commit (cook step 8.4), a commit hook's code rejection, fixed by a builder, and a hook's change the owner takes as the new candidate, with no builder, each count as one fix round of the review gate: the first when its builder is dispatched, the second on the owner's yes; either way the run moves to round N+1. Each round adds 1 once to each gate it counts for, however many items it carries.
- One builder dispatch with blocking items from both gates adds 1 to each counter.
- `fix-now` items ride along: in a list that also carries blocking items they add no round of their own. A list with only `fix-now` items (the review gate passed, and Low or Info findings are left to fix) is one fix round of the review gate. Items the owner sends back to fixing from the end-of-run batch count like `fix-now` items. A `security` item the owner chose to fix goes into a fix list like a blocking item and counts as one fix round of the review gate, but it never makes that gate FAIL: the gate stays NOT RUN while the row is open. When that gate has no fix round left, escalate instead.
- Every new candidate goes through both gates again: the review always runs again, and the tester runs every required check the change can affect (when unsure, all required checks). A re-run does not add to a gate's counter unless that gate had items in the fix list.
- A new problem introduced by a fix belongs to the gate that found it; the counter continues, it does not restart.
- **At most 3 fix rounds per gate.** Stop and escalate to the owner when:
  - a gate still fails after its third fix round; or
  - a gate that has used its 3 rounds fails again on a candidate made in the other gate's fix round.
- **Escalate early** when the same root cause comes back, or a fix fails its recheck twice: go to the owner before the limit. Escalating early never adds rounds; the limit stays 3.
- **Check for an exhausted gate before writing a fix list.** If any gate that failed has used its 3 rounds, escalate first. Its items never go into a fix list, not even one started for the other gate.
- **At the ceiling no further fix runs for the review gate.** Once it has used its 3 rounds, its open `fix-now` items become `decide` (recorded as "fix-now, rounds used") and go to the owner's batch at the end of the run.
- **A `fix-now` item that does not get fixed leaves the fix list.** If the builder reports it not fixed or disputed, or the recheck does not confirm it closed, it becomes `decide` (recorded as "fix-now, not fixed: <reason>") and goes to the end-of-run batch; it never rides into another round on its own.
- Escalation gives what failed, what the rounds tried, the current evidence, and two to four options in the owner-question format ([owner-questions.md](owner-questions.md)).
- Only the owner can allow more rounds. Record it as "round 4, allowed by the owner: <quoted words>". The lead never extends the limit on its own.

## Worker failures and stale results

- **A worker that cannot be spawned** makes its gate NOT RUN (a missing tester: test gate NOT RUN; a missing reviewer: review gate NOT RUN). The lead never substitutes its own run or review, and a self-check never fills the gap.
- **An invalid or incomplete report** (wrong format, wrong Location, wrong or missing C, missing required fields) gets at most one redispatch with a corrected brief, per worker per round, after the checks above. A second invalid report makes that gate NOT RUN; for a builder, which has no gate, it stops the run for the owner (changed-path check above). Redispatches are not fix rounds; record them in the step log.
- **A reviewer whose read is refused** makes the review gate NOT RUN; the content is never handed over another way.
- **A stale result:** if the candidate check fails after a gate (for example a test wrote a file git does not ignore), that gate is NOT RUN for the candidate. Stop and ask the owner; never delete or revert what the worker wrote. Ignored outputs a check creates by design are listed, not counted as a change: they are not part of the candidate identity.
- **A NOT RUN check or gate** does not start a fix round. Stop the affected gate and ask for what is missing.
- **An unknown outcome.** When a step with an effect outside the candidate (anything outward, or a change to shared state) times out or hangs, nobody knows whether it happened. Inspect the state read-only, report it to the owner, and run the step again only after the owner reconfirms. Redispatching a worker after an invalid report is not a retry of such a step.

## Sorting non-blocking findings

When the lead consolidates a round's findings into the ledger, it gives every finding one disposition:

- `security`: a security finding of any severity or confidence. It is never sorted into the other groups. The run pauses and the finding goes to the owner at once (step 1 of "After every worker"); nothing is fixed for it until the owner has decided.
- `blocking`: a Critical, High or Medium finding whose failure path is shown or traced, and every failing required check, with its cause as evidence. It goes into the next fix list. Only a check that could not run (NOT RUN) goes to the owner instead of a builder.
- `verify`: a Critical, High or Medium finding marked `suspected` (a security finding is always `security`, never `verify`). The rule that confidence decides blocking lives in the Review report format ([report-formats.md](report-formats.md)); this is how the lead resolves it. Order: on the held C, every `verify` item is verified, or held for the owner (below), before the review gate has a result and before any fix list is written. The verifier is a worker, never you: the code-reviewer that raised it, briefed read-only with that item as its only focus and what would verify it; or, when only running something can tell, `portolan:tester` with one targeted check inside the confirmed check targets that writes nothing but declared, ignored outputs. With neither available, it cannot be verified. The checks of "After every worker" run before and after, security first. The verifier reports in its usual format, on its "Verification of" line, and gives the item one outcome: `shown` or `traced` (it becomes `blocking`), `ruled out` with evidence (it becomes `none`, or `decide` if a Low or Info defect remains) or `inconclusive`. Each item gets one verification per candidate; it is neither a fix round nor the redispatch of an invalid report (an invalid verification report gets that one redispatch as usual), and it is logged in L. Inconclusive, or a verification that cannot finish (no verifier, a refused read, a stale result): the item goes to the owner, and the review gate is NOT RUN for this candidate (FAIL if a `blocking` finding is open anyway). A held item never blocks or uses up a fix round that other blocking items (a failing required check or a `blocking` finding) make eligible, also when it is the only reason the review gate is NOT RUN: that round goes ahead without it. A security pause, a gate that is NOT RUN for a missing prerequisite and an exhausted gate still stop. It stays on the ledger as `verify (held)` on every later candidate until the owner decides it, and the decision goes into L, quoted; until then the review gate on any candidate is NOT RUN (FAIL if a `blocking` finding is open), never PASS, so nothing is committed. It is never put in a fix list or a builder brief, is not verified again on a new candidate, and never starts a fix round on its own. An unverified item never passes silently.
- `fix-now`: a Low or Info finding whose fix is simple, complete and local (below). It goes into the same fix list as the blocking items.
- `decide`: every other Low or Info finding. It waits for the owner's batch at the end of the run.
- `none`: a row that reports no defect, such as a confirmation that an acceptance criterion is met, or praise. It needs no action: it is never `decide`, never goes into a fix list or the batch, and closes at once. Reviewers list confirmations on their own line, not as findings; one that arrives in the findings table anyway is recorded as `none`. If the row names anything to change, however small, it is a finding: sort it as above.

The reviewer's suggested fix is one input to this choice, not the choice itself. The builder fixes only what the lead puts on its fix list. Every finding stays in the ledger with its evidence: each new version of a run's ledger keeps every row of that run's previous one, closed rows and owner decisions included, with their status, and never drops one.

**Fix now** needs all of these:

- the fix lies inside the task's scope and touches only files the task owns;
- it needs no owner decision, no new input, no approval and no dependency change;
- it changes no contract, schema, design or acceptance criterion;
- the round's recheck can confirm it.

A workaround is never `fix-now`: a retry, a longer timeout, a skip, a suppression, a catch-all handler, a flag or a manual step. Count a fix as a workaround unless the evidence shows the cause is gone. A workaround goes to `decide`, labelled "workaround", with what it leaves unsolved.

**Decide** is everything else: a fix that is not simple or not inside the scope, a partial fix, a problem that predates the change and lies outside the diff (labelled "pre-existing" or "pre-existing: unverified" as [report-formats.md](report-formats.md) says), a fix the recheck cannot confirm, and any finding outside the task's scope, however small. When in doubt, choose `decide`.

## Recheck

Every fix round ends with a targeted retest and recheck of the new candidate. The tester runs the required checks the fix can affect (see Counting). The review runs again with a recheck focus that the lead writes into the brief's Scope: the ids on the fix list and the files the fix changed.

- Where possible the reviewer that raised a finding rechecks it: resume that same `portolan:code-reviewer` with the new candidate (SendMessage); if it is gone, brief a new one with the ledger. Whoever rechecks is independent of the change: never its author, and never the builder that fixed it.
- **Bound to one candidate.** A resumed reviewer or tester gets the current candidate C and its evidence paths in the new message. A verdict holds only for the candidate it names; it is never carried over to another.
- **Late findings.** A new Critical, High, Medium or security finding counts wherever it is found. A new Low or Info finding on code the fix did not touch, outside the recheck focus, is `decide` by default. One the fix caused, or one inside the focus, is sorted like any other.

## End-of-run batch

When no further fix round will run, and before the end report, the lead puts every open `decide` item to the owner in one message, numbered. That message is a real reply to the owner, sent and visible before the end report: end your turn with it and wait for the owner's reply, and write the end report only after; it is never folded into the end report or assumed. An item whose choice is already recorded (earlier in the task's step log, or in the task's `decisions.md` for the same finding at the same place) is not asked again while the finding and the code it cites are unchanged; the recorded choice applies. If either changed, ask again. Each item gives its id, severity, one line on what is wrong, its evidence path, why it is `decide` (for a workaround: what it leaves unsolved) and the lead's recommended choice. The choices for each item are fixed, so the two-to-four-option rule of [owner-questions.md](owner-questions.md) does not apply here:

1. **Fix now**: a new fix round of the review gate while it has rounds left; once its rounds are used, a new cook run.
2. **Diagnose with `debug`**: the cause is not known yet.
3. **Track locally** in the task's `decisions.md`: during the run the choice is recorded in the step log only, and moves into `decisions.md` later, as cook step 8.3 says.
4. **File in an external tracker**: an outward action. The lead files only after the owner explicitly authorizes that filing, and never on its own.
5. **Drop**.

- Only the owner's choices are recorded, with the owner's quoted words, in the step log and in the next ledger version. An item the owner does not answer stays open.
- When no owner can answer (a headless run), the batch is not asked: every `decide` item stays open and listed in the end report, and nothing is written for it.

## Findings ledger

The lead keeps a ledger and writes a new version each round (a new file in the task's `reports/` folder, saved through cook's helper, role `lead`, subject `findings-r<N>`; earlier versions are never edited). One row per finding or failing check:

```text
| ID | Gate | Severity | Disposition | First seen | Status | Evidence |
|---|---|---|---|---|---|---|
| R0-1 | review | High | blocking | r0 <candidate> | open / fix claimed r1 / closed r1 (reviewer confirmed) / disputed / accepted by the owner: "<quoted words>" | <report path> |
| R0-2 | review | Low | fix-now | r0 <candidate> | open / fix claimed r1 / closed r1 (reviewer confirmed) | <report path> |
| R1-1 | review | Info | decide (late, outside the recheck focus) / decide (workaround: <what stays unsolved>) / decide (fix-now, rounds used) / decide (fix-now, not fixed: <reason>) | r1 <candidate> | open / owner chose <choice>: "<quoted words>" | <report path> |
| R0-4 | review | Info | none (no defect: confirms AC2) | r0 <candidate> | closed r0 (no action) | <report path> |
| R0-5 | review | Medium | verify (suspected: <what would verify it>) | r0 <candidate> | open / verified r0: blocking / ruled out r0: none (<evidence>) / owner asked | <report path> |
| T0-1 | test | n/a | blocking | r0 <candidate> | open / closed r1 (tester PASS) | <report path> |
| S0-1 | worker / review | n/a / <the worker's severity> | security | r0 <candidate, or none yet> | open, raised by <builder, tester, or reviewer (its own id)> r0: <one line, no secret value> / open, owner said: "<quoted words>" / closed by the owner: "<quoted words>" / closed r1 (reviewer confirmed) | <the worker's report path> |
```

- A builder's "fixed" is a claim. A finding is **closed** only when the reviewer confirms it on a later candidate; a failing check is closed only when the tester reports it PASS on a later candidate; a `security` row also closes as "Security rows" below says.
- **Security rows.** A `security` row recorded at a pause has the id `S<N>-<n>` (N the round), whoever raised it, and gate `worker` for a builder or tester or `review` for a reviewer, whose own id for the finding goes in the Status cell. The gate result updates that row by matching the finding, never by the report's id. A later report matches the row only while the row is open and only for the same failure at the same place; a different failure there, or one reported after the row closed, is a new row with a new id, and when in doubt add a new row. It has the saved report as its evidence, and the concern in one line in its Status cell with no secret value (say where it is instead). Every later version keeps it. Before a review gate result, put each open one to the owner, unless its pause in this run already did for this unchanged finding. That pause counts when it named the row's id and showed its current evidence, and the row records the owner's quoted answer (`open, owner said: "<quoted words>"`). That answer covers only this unchanged finding in this run. Ask again for a new or changed finding and in a run started by a re-entry; if the pause question was missing or incomplete, ask before the result. Any `security` row closes only in one of two ways. When the owner chooses a fix, it closes when a reviewer confirms that fix on a later candidate. When the owner accepts it or rules it out, it closes on that decision about this item, with the owner's quoted words. Words that only let the run go on, such as "go on", leave it open, and so does a later report that does not raise it again. An open one keeps the run's result from PASS (the result rule in report-formats.md).
- Only the owner can accept an open blocking finding. When you ask, say that if the run then reaches PASS with commit authority, the candidate is committed locally with that finding in it. Quote the owner's words; the finding stays in the end report under "Accepted by the owner".

## Round log

The step log (`reports/step-log.md` in the task folder) is append-only: append each result's row to it as its own log line, and assemble this table from those lines in the end report:

```text
| Gate | Round | Candidate | Items | Redispatches | Result |
|---|---|---|---|---|---|
| test | 0 | <id> | none | 0 | FAIL (2 checks) |
| review | 0 | <id> | none | 0 | FAIL (R0-1 High) |
| test, review | 1 | <id> | T0-1, T0-2, R0-1, R0-2 (fix-now) | 0 | PASS, PASS |
| review | 2 | <id> | R1-2 (fix-now only) | 0 | PASS |
```

Append the end-of-run batch to the step log as well: each item asked, the owner's choice with the owner's quoted words, or "not asked (<why>)". The end report lists it under the table.
