# Review checklist

Work through every item for the candidate. An item that does not apply needs no finding. Cite file:line for every finding.

## Fit
- Each acceptance criterion the change claims is met; quote the code that meets it.
- The change stays inside the plan's scope. Files outside the changed-file list or the plan's scope are a finding.
- The approved inputs (plan, decision record, contracts, designs) are unchanged by the candidate.

## Contracts and gates
- Backend: endpoints, request and response shapes, error cases and auth match the approved contract exactly.
- UI: structure and states match the approved design or wireframe.
- A destructive migration or a breaking API change without explicit owner approval in the inputs is a Critical finding.
- No invented requirement, endpoint, business rule or permission.

## Correctness
- Edge cases: empty, missing, very large, concurrent and repeated inputs, as relevant.
- Error paths are handled and surfaced, not swallowed.
- Resources are released; no obvious race or ordering bug.

## Tests
- New behavior has tests that would fail without the change.
- No test was deleted, skipped, weakened or loosened (thresholds, timeouts, expected values) to pass.
- No test depends on the machine, network or time without control.

## Security
- No secret, token or credential in code, tests, fixtures or logs.
- Input validation at trust boundaries; no injection (SQL, shell, path traversal, template).
- Authorization checks on every new access path.
- A new or changed symlink (mode 120000) is reviewed from its target text in the patch: where it points, and whether anything reads or writes through it. Never open it.
- Every security finding is marked as such; the lead reports it to the owner at once.

## Hygiene
- New files are intended: no debug output, scratch files, stray logs or generated artifacts.
- Dependency, lockfile and config changes are justified by the plan.
- Names and structure follow the surrounding code. Duplication is a Low finding unless it causes a bug.
- User-facing docs changed where behavior changed.
