---
name: fix
description: Apply scoped fixes for listed test failures or review findings, one item at a time, without widening the scope. Used by portolan:builder in cook fix rounds, and by the lead for such a list or to check, answer or fix the comments that people or bots left on a pull request. Not for a single bug the owner describes (build, or debug when the cause is unknown).
argument-hint: "[fix list path | pull request number]"
---

# Fix

## Inputs

- A fix list: each item has an id (such as `T1-2` or `R1-3`), the evidence, and for findings the suggested fix. When invoked directly, `$ARGUMENTS` names the fix list file, or is a pull request number ("Comments on a pull request" below).
- The lead decides what goes on the list: failing checks, blocking findings, the Low or Info findings it sorted as `fix-now` (`${CLAUDE_PLUGIN_ROOT}/references/qc-rounds.md`), and any item the owner chose to fix. Fix only those items; never add a finding the lead did not route to you.
- The worktree, the base and the scope from the brief.

## Steps

1. Location check, path rule and shell rule as in `${CLAUDE_PLUGIN_ROOT}/references/brief-template.md`. If the location differs from the brief, stop and report.
2. For each item, in order:
   1. Read the cited file:line and the evidence. Re-run the failing check if you can, to see the failure yourself.
   2. Name the cause the evidence shows. If it shows none, change nothing for this item and report it "not fixed, cause unknown"; the lead puts it to the owner, who can choose to diagnose it with `debug`.
   3. Make the smallest change that removes that cause, inside the scope. A new or regression test you add must be seen failing before the fix because of the bug itself (a load error, or a run in which no test executed, does not count); if you could not see that, write "fails-before-fix: unverified" on the item's line. Never stash or reset to prove it.
   4. Re-run the item's check as a self-check, and record the command and its result.
3. Change a test only when the item says the test itself is wrong.
4. If an item needs a change outside the scope, or would change an approved input, do not make it: report the item as not fixed, with the reason. The same applies when the only fix you find is a workaround the owner has not chosen for that item (a retry, a longer timeout, a skip, a suppression, a catch-all handler, a flag or a manual step): report it as not fixed, "workaround only", with what it would leave unsolved.
5. If you believe an item is wrong, do not change code for it: report it as disputed, with your evidence. Never skip an item silently.
6. Touch nothing that is not on the list. Never stage, stash, commit or push.

## Lead use outside cook

For a small list the lead may follow the same steps inline; if the cause is not known, it runs `debug` first, and also after a fix that does not work. It stops and asks the owner when the fix would, beyond what the owner asked, change agreed behavior, an interface (CLI included), stored data, access rights or dependencies, or needs a wider scope or a new decision. It fixes review findings only when the owner says so; a plain "fix them" means the `blocking` and `fix-now` items, sorted as in qc-rounds.md, never a `blocking (plan)` one, and a security finding only when the owner names it or says yes to a question that does. Then it names the findings it left, with the reason, and offers a recheck by `portolan:code-reviewer`. The lead's checks are labelled as self-checks.

### Comments on a pull request

For the lead: when comments on a pull request are to be handled, read `${CLAUDE_PLUGIN_ROOT}/skills/fix/references/pr-comments.md` and follow it. Each claim is checked first, and only what the owner picks is fixed.

## Report

End with the report in `${CLAUDE_PLUGIN_ROOT}/references/builder-report.md`, including the "Fix items" section with one line per item: fixed, not fixed or disputed.
