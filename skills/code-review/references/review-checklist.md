# Review checklist

Work through every item for the candidate. An item that does not apply needs no finding. Cite file:line for every finding.

## Fit
- Each acceptance criterion the change claims is met; quote the code that meets it.
- The change stays inside the plan's scope. Files outside the changed-file list or the plan's scope are a finding.
- The approved inputs (plan, contracts, designs and others) are unchanged by the candidate.
- Nothing presented as done is a stub or a fake; a mock the plan agreed to is labelled as one.

## Contracts and gates
- Backend: endpoints, request and response shapes, error cases and auth match the approved contract exactly.
- UI: structure and states match the approved design or wireframe; without one, the look is the one the plan names, else the existing app's. Only when the change touches a graphical interface, read [ui.md](../../build/references/ui.md) and judge the change by it. A state that misleads or blocks the user is wrong behavior. The same gap in several places is one finding; taste is none. You see code, not the screen: put layout, focus order, screen-reader output and any contrast you did not calculate from both colour values under "not reviewed".
- A destructive migration or a breaking API change without explicit owner approval in the inputs is a Critical finding.
- No invented requirement, endpoint, business rule or permission.

## Correctness
- Edge cases: empty, missing, very large, concurrent and repeated inputs, as relevant.
- Error paths are handled and surfaced, not swallowed.
- Resources are released; no obvious race or ordering bug.
- Speed only where the code itself shows the growth, such as a query per row.

## Tests
- New behavior has tests that would fail without the change.
- Tests assert the promised behavior or contract, not wording, and take their expected values from the acceptance criteria, not from the code's current output. Each acceptance criterion maps to a required check or is listed as unverified.
- No test was deleted, skipped, weakened or loosened (thresholds, timeouts, expected values) to pass.
- No test depends on the machine, network or time without control.

## Reach
- Trace the callers, shared state and consumers of the changed code: they, and data already stored, still work. Name the callers you traced on the Confirmations line. What you could not trace goes under "not reviewed" in your report.

## Security
- No secret, token or credential in code, tests, fixtures or logs; no personal data in logs, nor another person's in errors, and no internals (such as a stack trace or a query) in what a remote client sees.
- Input validation at trust boundaries; no injection (SQL, shell, path traversal, template); no field accepted that the client must not set, such as an owner or a role; no server request to a URL the user gives without a check of where it goes.
- Authorization checks on every new access path, also against reading or changing another user's object by its id, where there are several users.
- A new or changed symlink (mode 120000): where its target text points, and whether anything reads or writes through it.

## Hygiene
- New files are intended: no debug output, scratch files, stray logs or generated artifacts.
- Dependency, lockfile and config changes are justified by the plan.
- Names and structure follow the surrounding code; a structure the owner approved wins. Duplication is a Low finding unless it causes a bug.
- User-facing docs changed where behavior changed.
