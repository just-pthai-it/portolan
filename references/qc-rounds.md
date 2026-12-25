# QC round counting

Cook has every phase's change reviewed (portolan:code-reviewer) before it commits that phase. Before the last commit, two gates judge the whole change, one after the other: the **test gate** (portolan:tester), then the **review gate** (portolan:code-reviewer). What this file says about the review gate also holds for a phase's review. The candidate must be unchanged before and after each worker that judges it.

## After every worker

The same order applies after every worker run in cook: builder, fix-round builder, tester, reviewer, every redispatch, and a worker that returned an invalid report or none at all.

1. **Security first.** Read whatever came back for security findings or a security problem before anything else, even if the report is invalid or incomplete.
   - **Pause.** Report one of any severity to the owner at once, with its evidence and its row's id, and pause: dispatch nothing until the owner directs. Checks that run afterwards and show the candidate or the main checkout changed are reported separately, as possible staleness.
   - **Record before the pause.** Whoever raised the concern, and even if the report is otherwise invalid or stale or no gate result follows, record it before you end your turn to pause. First save that report as returned (report-formats.md), with every secret value replaced by where it is; if the report is invalid, its first line says so and names the row. Then save a new ledger version with a `security` row for it ("Security rows" below). Once the owner replies, save a new ledger version with the owner's quoted words in the row's status.
   - **Save failure.** If any of these saves fails, stop the run (report save failed) and give the concern as open in the end report (Outstanding findings, or the stop report's Open security concerns); never describe it as clear.
   - **Repeats (the only exception to the pause).** A later report from any worker that restates or mentions an open `security` row with nothing new does not pause the run again once the owner has let the run go on for that row in this run. Nothing new means the same failure at the same place, with the same facts, severity and scope, no new evidence or exposure, and no materially changed candidate. The report is saved as usual, redacted; add nothing to the row and send no notice: the row keeps its finding, its evidence and the owner's quoted answer. A first severity is nothing new either, when it is the only difference and the row has no severity in either its Severity or its Status cell: leave the Severity cell, add `severity <level>, given by <who> r<N>` to the Status cell, and name it with the open row in the end report. From then on that is the row's severity in every later comparison of a report with the row, so another level pauses, and so does a severity that reflects a new view of impact, urgency or exposure, or any doubt. Anything about that concern that is new, materially changed or uncertain, or any other security concern, anywhere in the report, free text included, pauses as usual and is recorded ("Security rows" below). Evidence about the fix the owner chose for that row (a builder's fix claim, a reviewer's check of it) is not by itself a new concern and does not pause. When that check fails, the fix goes on the next fix list as one more fix round, with the limit and the early escalation of "Counting" below, as long as the finding, the approved scope and the approach are the same and the next fix is concrete; a new or greater risk, another approach, a wider scope or any doubt pauses. A check that could not run is NOT RUN, not a failed fix. A builder's claim never closes the row, which closes only as "Security rows" says. A continued run asks again: an answer from an earlier run never counts.
2. **Main checkout and worktree, before the report is validated.** Run the tripwire against the baseline token you hold, and the input and worktree check (base, branch, worktree path, inputs). Any change, or a check that cannot run, stops the run; never decide that a change is harmless. After a builder, this step also runs the changed-path check below.
3. **Candidate**, when a candidate exists: the candidate check against the C you hold.
4. **Report validation** (format, Location line, the current C). Only now decide on a redispatch.

Run steps 2 and 3 again immediately before any dispatch that follows an owner pause or any other wait, because the main checkout or the worktree may have changed meanwhile.

**Changed-path check (every builder dispatch).** One check after every builder dispatch against a snapshot taken immediately before that dispatch. Each builder reports only the change of its own dispatch; what an earlier dispatch changed, you carry yourself (below). Take the snapshot: `H changed --worktree "W" --base "TIP" --manifest "M" --expect-set "E" --since "TIP"` must exit 0 (TIP: the last commit on cook's branch); keep its `tree` as S in your own state. As soon as the builder has returned, before any other dispatch, run the same command with `--since "S"`, which must exit 0: the `path` of each entry in its `changed` list is the net change of this dispatch (a rename shows as its old path deleted and its new path added). Compare those paths, normalized (repository-relative, `/` separators, no leading `./`, no trailing `/`), with (a) the paths in the "Changed files" of the builder's report (a `renamed from <old path>` line counts as both paths) and (b) the builder's scope: the owned files of its phases when the plan declares them, otherwise the paths its brief allows; for a fix round, the scope "Fix rounds" in cook sets. With a usable report (in the Builder report format, with a "Changed files" section; full validation is still step 4; an unusable report is an invalid one and gets the redispatch below), a path changed but not reported, a path reported but not changed, or a changed path outside that scope stops the run: ask the owner, and never revert, delete or fix anything yourself. With an unusable or missing report, a changed path outside the scope still stops the run at once; otherwise keep those changed paths, normalized, in your own state as this dispatch's observed change O, and give the builder its one redispatch ("Worker failures" below) with a corrected brief that keeps the original task and scope, may name O as already changed, and asks for a report of only what this dispatch changes, never another dispatch's work. The redispatch has its own snapshot, kept as S2 (keep S as it is), and its own check against it, as above, with `--since "S2"`. Then run the command with `--since "S"` and compare that whole change with O and the redispatch's reported paths together: every path changed since S must be in one of them and in the scope; anything else stops the run for the owner. A second invalid builder report stops the run for the owner; there is no third attempt, and the run goes on only as the owner directs (a new dispatch takes its own snapshot). When the owner lets the run go on after any stop, first record in L each path named and the owner's decision about it, quoted. The next snapshot takes the worktree as it then is, so a path the owner let stand stays in the change and in the candidate, and is reviewed with it.

A parallel group (cook step 4.6) has one snapshot G before the group and one check once every member has returned, never while one still runs, in this order. First see which members' reports are usable (as above). If one is unusable or missing, a changed path outside every member's owned files stops the run at once; otherwise each such member gets its one redispatch, one member at a time: keep the paths changed since G inside its owned files as its observed change O, and redispatch it as above, up to its own S2 check (G kept as it is; a corrected brief that keeps its original task and asks only for its own change, never another member's); the aggregate comparison below replaces the S comparison. A second unusable report from a member stops the run for the owner. Then, with a usable report from every member (a redispatched member's new report in place of its unusable one, with its observed change O added), compare the group's aggregate change since G with all of them together: every changed path must appear in the report or the observed change of a member whose owned files hold it, every reported path must lie in its reporter's owned files, and every path reported by a member that was not redispatched must be changed since G (a redispatched member's report was already compared by its own check). That compares reports with ownership; it cannot tell which builder made a change in the shared worktree, so when that matters, build the phases one at a time. The check sees only the final tracked and non-ignored change of a dispatch or a group: not a change undone before the check, nor ignored files. It is an observation, not a lock or a sandbox.

## Counting

- **A fix round** is one builder dispatch with the `fix` skill, then the checks and the review again on the new candidate. One list holds everything to fix: failing checks, `blocking` and `fix-now` findings, and items the owner chose to have fixed. A phase's first build is not a fix round. A commit hook's change that the owner takes is one, on the owner's yes, with no builder.
- **In a phase:** at most 3, shared by failed checks and findings, counted anew for each phase.
- **At the final gates:** at most 3 for each gate. A round counts once for each gate that has an item on its list: failing checks for the test gate; findings, `security` items and a commit hook's failure or change for the review gate. `fix-now` items that ride along with blocking items add nothing. A problem a fix introduces belongs to the gate that finds it.
- A continued run goes on with the count of an interrupted phase or gate. The count starts at 0 again only for new work the owner approved on a card: a phase dropped, or reopened by a changed plan, and the final gates after `run passed`.
- **Escalate** to the owner, before writing any fix list, when the phase or a gate that failed has used its 3 rounds. Its items go into no list, not even one for the other gate. Escalate early when the same root cause comes back, or a fix fails its recheck twice; that never adds rounds. Give what failed, what the rounds tried, the current evidence, and two to four options in the owner-question format ([owner-questions.md](owner-questions.md)).
- Only the owner can allow more rounds. Record it as "round 4, allowed by the owner: <quoted words>". The lead never extends the limit on its own.
- **A `fix-now` item never holds anything up.** With no round left it becomes `decide` (recorded as "fix-now, rounds used"). When the builder reports it not fixed or disputed, or the recheck does not confirm it closed, it becomes `decide` ("fix-now, not fixed: <reason>"). Either way it goes to the end-of-run batch.

## Worker failures and stale results

- **A worker that cannot be spawned** makes its gate NOT RUN (a missing tester: test gate NOT RUN; a missing reviewer: review gate NOT RUN). The lead never substitutes its own run or review, and a self-check never fills the gap.
- **An invalid or incomplete report** (wrong format, wrong Location, wrong or missing C, missing required fields) gets at most one redispatch with a corrected brief, per worker per round, after the checks above. A second invalid report makes that gate NOT RUN; for a builder, which has no gate, it stops the run for the owner (changed-path check above). Redispatches are not fix rounds; record them in the step log.
- **A reviewer whose read is refused** makes the review gate NOT RUN; the content is never handed over another way.
- **A stale result:** if the candidate check fails after a gate (for example a test wrote a file git does not ignore), that gate is NOT RUN for the candidate. Stop and ask the owner; never delete or revert what the worker wrote. Ignored outputs a check creates by design are listed, not counted as a change: they are not part of the candidate identity.
- **A NOT RUN check or gate** does not start a fix round. Stop the affected gate and ask for what is missing. A `verify` item or a `security` row that only waits for the owner does not hold back a fix round for other items.
- **An unknown outcome.** When a step with an effect outside the candidate (anything outward, or a change to shared state) times out or hangs, nobody knows whether it happened. Inspect the state read-only, report it to the owner, and run the step again only after the owner reconfirms. Redispatching a worker after an invalid report is not a retry of such a step.

## Sorting non-blocking findings

When the lead consolidates a round's findings into the ledger, it gives every finding one disposition:

- `security`: a security finding of any severity or confidence. It is never sorted into the other groups. The run pauses and the finding goes to the owner at once (step 1 of "After every worker"); nothing is fixed for it until the owner has decided.
- `blocking`: a Critical, High or Medium finding whose failure path is shown or traced, and every failing required check, with its cause as evidence. It goes into the next fix list. Two kinds of check go to the owner instead of a builder: one that could not run (NOT RUN), and one that ran and failed with cause `environment` ("Environment failures" below).
- `verify`: a Critical, High or Medium finding marked `suspected` (a security finding is always `security`, never `verify`). The rule that confidence decides blocking lives in the Review report format ([report-formats.md](report-formats.md)); this is how the lead resolves it, on the held C, before the review has a result and before any fix list is written. The verifier is a worker, never you: the code-reviewer that raised it, briefed read-only with that item as its only focus and what would verify it; or, when only running something can tell, `portolan:tester` with one targeted check inside the confirmed check targets that writes nothing but declared outputs. The checks of "After every worker" run before and after. The verifier answers on its report's "Verification of" line: `shown` or `traced` (the item becomes `blocking`), `ruled out` with evidence (it becomes `none`, or `decide` if a Low or Info defect remains) or `inconclusive`. Each item gets one verification per candidate, which is not a fix round. If it is inconclusive or cannot finish, the item is `verify (held)` and goes to the owner. Until the owner decides it, the review gate is NOT RUN (FAIL if a `blocking` finding is open) and nothing is committed; the item is not verified again and goes into no fix list. An unverified item never passes silently.
- `fix-now`: a Low or Info finding whose fix is simple, complete and local (below). It goes into the same fix list as the blocking items.
- `decide`: every other Low or Info finding. It waits for the owner's batch at the end of the run.
- `none`: a row that reports no defect, such as a confirmation that an acceptance criterion is met, or praise. It needs no action: it is never `decide`, never goes into a fix list or the batch, and closes at once. Reviewers list confirmations on their own line, not as findings; one that arrives in the findings table anyway is recorded as `none`. If the row names anything to change, however small, it is a finding: sort it as above.

The reviewer's suggested fix is one input to this choice, not the choice itself. The builder fixes only what the lead puts on its fix list. Every finding stays in the ledger with its evidence: each new version of the ledger keeps every row of the previous one, closed rows and owner decisions included, with their status, and never drops one.

**Fix now** needs all of these:

- the fix lies inside the task's scope and touches only files the task owns;
- it needs no owner decision, no new input, no approval and no dependency change;
- it changes no contract, schema, design or acceptance criterion;
- the round's recheck can confirm it.

A workaround is never `fix-now`: a retry, a longer timeout, a skip, a suppression, a catch-all handler, a flag or a manual step. Count a fix as a workaround unless the evidence shows the cause is gone. A workaround goes to `decide`, labelled "workaround", with what it leaves unsolved.

**Decide** is everything else: a fix that is not simple or not inside the scope, a partial fix, a problem that predates the change and lies outside the diff (labelled "pre-existing" or "pre-existing: unverified" as [report-formats.md](report-formats.md) says), a fix the recheck cannot confirm, and any finding outside the task's scope, however small. When in doubt, choose `decide`.

## Environment failures

A required check that ran and failed with cause `environment` stays FAIL, and no builder can remove that cause. Once the review of the held C is done, and before any fix list, give the owner the check, its evidence for that cause and these two choices, and dispatch nothing until the owner has answered:

1. The owner repairs the environment, which changes no code, test or configuration of the candidate. `portolan:tester` then runs, on the same C, that check and every required check the repair can affect, all of them when unsure, and both attempts stay recorded. A PASS replaces only a FAIL that evidence ties to the repaired cause; any other known FAIL on C stays. If the check fails again, or the effect of the repair is unclear, stop and report; there is no further rerun.
2. The owner has the test fixed: a normal item of the next fix list. The item says that the test itself is wrong because it depends on that environment, quotes the owner's choice, and says that what the test checks stays the same.

With neither, or with no owner to answer, the check stays FAIL. It goes to a builder only on choice 2, wherever these rules or cook let a failing check start a fix round. The cause alone never makes a check PASS. A cause that is not clear is `unknown`, and the check goes on the fix list.

## Recheck

Every fix round ends with the checks and a recheck of the new candidate. The review runs again with a recheck focus that the lead writes into the brief's Scope: the ids on the fix list and the files the fix changed.

- Where possible the reviewer that raised a finding rechecks it: resume that same `portolan:code-reviewer` with the new candidate (SendMessage); if it is gone, brief a new one with the ledger. Whoever rechecks is independent of the change: never its author, and never the builder that fixed it.
- **Bound to one candidate.** A resumed reviewer or tester gets the current candidate C and its evidence paths in the new message. A verdict holds only for the candidate it names; it is never carried over to another.
- **Late findings.** A new Critical, High, Medium or security finding counts wherever it is found. A new Low or Info finding on code the fix did not touch, outside the recheck focus, is `decide` by default. One the fix caused, or one inside the focus, is sorted like any other.

## End-of-run batch

When no further fix round will run, and before the last commit and the end report, the lead puts every open `decide` item to the owner in one message, numbered. That message is a real reply to the owner, sent and visible before the end report: end your turn with it and wait for the owner's reply, and write the end report only after; it is never folded into the end report or assumed. An item whose choice is already recorded (earlier in the task's step log, or in the task's `decisions.md` for the same finding at the same place) is not asked again while the finding and the code it cites are unchanged; the recorded choice applies. If either changed, ask again. Each item gives its id, severity, one line on what is wrong, its evidence path, why it is `decide` (for a workaround: what it leaves unsolved) and the lead's recommended choice. The choices for each item are fixed, so the two-to-four-option rule of [owner-questions.md](owner-questions.md) does not apply here:

1. **Fix now**: a new fix round of the review gate while it has rounds left; once its rounds are used, a new or changed phase in the plan, then `/portolan:cook <task>`.
2. **Diagnose with `debug`**: the cause is not known yet.
3. **Track locally** in the task's `decisions.md`: during the run the choice is recorded in the step log only, and moves into `decisions.md` later, as cook step 6.3 says.
4. **File in an external tracker**: an outward action. The lead files only after the owner explicitly authorizes that filing, and never on its own.
5. **Drop**.

- Only the owner's choices are recorded, with the owner's quoted words, in the step log and in the next ledger version. An item the owner does not answer stays open.
- The batch is left unasked for two reasons only, given in these words: `no owner could answer` (a headless run), and `the run stopped` (a stop whose report is due in the same turn, with items still open). Every `decide` item then stays open and listed in the end report, and nothing is written for it.

## Findings ledger

The lead keeps one ledger for the task, through every phase and run, and writes a new version each round (a new file in the task's `reports/` folder, saved through cook's helper, role `lead`, subject `findings-r<N>`; earlier versions are never edited). One row per finding or failing check:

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

- A builder's "fixed" is a claim. A finding is **closed** only when the reviewer confirms it on a later candidate; a failing check is closed only when the tester reports it PASS on a later candidate, or in the rerun "Environment failures" allows; a `security` row also closes as "Security rows" below says.
- **Security rows.** A `security` row recorded at a pause has the id `S<N>-<n>` (N the round), whoever raised it, and gate `worker` for a builder or tester or `review` for a reviewer, whose own id for the finding goes in the Status cell. The gate result updates that row's disposition and status by matching the finding, never by the report's id, and never its evidence; a report with nothing new adds nothing to it but a first severity ("Repeats" in step 1 of "After every worker"). A later report matches the row only while the row is open and only for the same failure at the same place; a different failure there, or one reported after the row closed, is a new row with a new id, and when in doubt add a new row. It has the saved report as its evidence, and the concern in one line in its Status cell with no secret value (say where it is instead). Every later version keeps it. Before a review gate result, put each open one to the owner, unless its pause in this run already did for this unchanged finding. That pause counts when it named the row's id and showed its current evidence, and the row records the owner's quoted answer (`open, owner said: "<quoted words>"`). That answer covers only this unchanged finding in this run. Ask again for a new or changed finding and in a continued run; if the pause question was missing or incomplete, ask before the result. Any `security` row closes only in one of two ways. When the owner chooses a fix, it closes when a reviewer confirms that fix on a later candidate. When the owner accepts it or rules it out, it closes on that decision about this item, with the owner's quoted words. Words that only let the run go on, such as "go on", leave it open, and so does a later report that does not raise it again. An open one keeps its phase from being committed and the run's result from PASS (the result rule in report-formats.md).
- Only the owner can accept an open blocking finding. When you ask, say that the change is then committed locally with that finding in it. Quote the owner's words; the finding stays in the end report under "Accepted by the owner".

## Round log

The step log (`reports/step-log.md` in the task folder) is append-only: append each result's row to it as its own log line, and assemble this table from those lines in the end report:

```text
| Phase or gate | Round | Candidate | Items | Redispatches | Result |
|---|---|---|---|---|---|
| phase 01 | 0 | <id> | none | 0 | FAIL (T0-1, R0-1 High) |
| phase 01 | 1 (fix 1/3) | <id> | T0-1, R0-1, R0-2 (fix-now) | 0 | committed <SHA> |
| test | 2 | <id> | none | 0 | PASS |
| review | 2 | <id> | none | 0 | FAIL (R2-1 Medium) |
| test, review | 3 (review fix 1/3) | <id> | R2-1 | 0 | PASS, PASS |
```

Append the end-of-run batch to the step log as well: each item asked, the owner's choice with the owner's quoted words, or "not asked (<why>)" with one of the two reasons in "End-of-run batch". The end report lists it under the table.
