# Result rule

Each required check, and each gate, is PASS, FAIL or NOT RUN. Precedence, highest first:

1. Any required check or gate FAIL: the result is FAIL.
2. Otherwise, any required check or gate NOT RUN (including a stale or invalid result, a missing worker, or a comparison that could not run), or, in a cook run, a phase of the plan not built, or (for the cook run's result only, never a worker's own report) an open `security` row in the run's last ledger version or a raised security concern no ledger holds, whenever it was raised: the result is PARTIAL.
3. Otherwise, a blocking finding the owner explicitly accepted: the result is PASS, listed with "accepted by the owner" and the owner's quoted words.
4. Otherwise: PASS.

Optional checks are reported separately and never change the result. A file that went missing or a check that could not run is never a PASS.

How a check's outcome counts:

- Every FAIL and NOT RUN carries one cause: `environment` (a missing or broken prerequisite, such as a tool, service, credential, network access or setup), `code` (the code under test), `test` (the check itself is wrong, or ran no test) or `unknown`. Flaky and pre-existing are evidence written next to the cause, never results or causes of their own. A cause never changes the result.
- A check that fails and then passes on a rerun is FAIL (flaky). Every attempt is reported. The one exception is the rerun after the owner repaired the environment ("Environment failures" in [qc-rounds.md](qc-rounds.md)).
- A wait limit you set yourself that runs out makes the check NOT RUN (timed out), unless a failure was already seen; a test runner's own per-test timeout is a FAIL.
- A check that cannot run because something it needs is missing (a package, tool, service, credential or input) is NOT RUN, cause `environment`, naming what it needs, even when the attempt exits non-zero (such as a module-not-found error); never FAIL, and nothing is installed, mocked, stubbed or skipped around it to make it run. It never goes to a builder; qc-rounds.md says when it goes to the owner. A refused access and a stale or invalid report are NOT RUN too. A real assertion failure stays FAIL, whatever its cause; qc-rounds.md says who handles it. A runner skip caused by a missing input, and a tool that left no readable result, are also NOT RUN. A different check never stands in for one that could not run.
- Where nothing it needs is missing, a test check whose output shows that no test executed (none found, all filtered out or all skipped) is never a PASS, whatever its exit code. It is FAIL only when the work being checked (a phase, or at the final gates the plan) was meant to add those tests or make them run, as its steps or criteria say; naming the command as a required check is not enough. Otherwise, or when unsure, it is NOT RUN, handled like any check that could not run. Its cause is `test`. A run that broke before its tests, such as on a compile error, stays FAIL.
- A NOT RUN that the lead decides itself (a stale or invalid report, a missing worker, its own wait limit, a check target not confirmed) has no tester row: the lead gives its cause where it records it, `environment` when a worker, an access, a prerequisite or a confirmation is missing, otherwise `unknown`.
- "Pre-existing problems" in [qc-rounds.md](qc-rounds.md) says when a FAIL or NOT RUN is "pre-existing"; without that proof it is "pre-existing: unverified".
