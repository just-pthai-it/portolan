---
name: fix
description: Apply scoped fixes for listed test failures or review findings, one item at a time, without widening the scope. Used by portolan:builder in cook fix rounds, and by the lead for a small known fix.
argument-hint: "[fix list path]"
---

# Fix

## Inputs

- A fix list: each item has an id (such as `T1-2` or `R1-3`), the evidence, and for findings the suggested fix. When invoked directly, `$ARGUMENTS` names the fix list file.
- The worktree, the base and the scope from the brief.

## Steps

1. Location check, path rule and shell rule as in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`. If the location differs from the brief, stop and report.
2. For each item, in order:
   1. Read the cited file:line and the evidence. Re-run the failing check if you can, to see the failure yourself.
   2. Make the smallest change that resolves the item, inside the scope.
   3. Re-run the item's check as a self-check, and record the command and its result.
3. Never weaken, skip or delete a test to make it pass. Change a test only when the item says the test itself is wrong.
4. If an item needs a change outside the scope, or would change an approved input, do not make it: report the item as not fixed, with the reason.
5. If you believe an item is wrong, do not change code for it: report it as disputed, with your evidence. Never skip an item silently.
6. Touch nothing that is not on the list. Never stage, stash, commit or push.

## Lead use outside cook

For a small known fix the lead may follow the same steps inline. The change still needs the test and review gates before it counts as done, and the lead's checks are labelled as self-checks.

## Report

End with the "Builder report" from `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`, including the "Fix items" section with one line per item: fixed, not fixed or disputed.
