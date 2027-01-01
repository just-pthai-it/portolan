# Update a branch from `main`

For the lead only. Brings a newer base branch, called `main` here, into the owner's branch: by rebase when the branch was never pushed, otherwise by merge. Load the `git` skill first: its hard rules, approval cards, H and U hold here. The aim is to lose no commit: a backup comes first, nothing is force-pushed, and the result is compared with the backup.

## Prepare

1. **The branch.** With a merge or a rebase in progress in its checkout, go to "An update left half done". `H branch-state` must exit 0; its `tip` is OLD, and its `checkout` is where every command below runs. `git status --porcelain` there prints nothing except untracked `.portolan/`, whole or in part. Otherwise stop and say why. With no checkout, look for a rebase in progress ("An update left half done"); if there is none, ask the owner to check the branch out. Updating `main` itself is not covered.
2. **The base.** With more than one remote, ask which one holds `main`; U and G come from that one. The base is the branch the owner named; else the base of the open pull request, when `gh` can tell (`gh pr list --repo G --head <branch> --state open --json number,baseRefName`); else the default branch at the remote (`git ls-remote --symref "U" HEAD`). Always fetch it from there (`git fetch --no-tags "U" "refs/heads/<base>"`) and pin M, the commit of `FETCH_HEAD`; only with no remote at all is M the local branch. Stop when `git merge-base M OLD` finds nothing, and when `git ls-tree --name-only <commit> .gitmodules` prints something for OLD or M: submodules are not covered.

   When `git merge-base --is-ancestor M OLD` exits 0, the branch already holds M: say so and end. If a backup of it exists that you did not compare in this session, offer "Compare and test" with the backup's commit as OLD.
3. **The way.** For every remote, read the branch at its push URL from `H remote-url`, and at its fetch URL when that differs: `git ls-remote --exit-code "<URL>" "refs/heads/<branch>"` (exit 2: absent). Unless `git merge-base --is-ancestor <that commit> OLD` exits 0, stop: the remote has work that is missing here. This holds for a commit git does not know, too. Then:
   - **fast-forward** when OLD is an ancestor of M: the branch has no commits of its own;
   - **rebase** when all of this is sure: the branch is absent at every remote, `git branch -r --contains <oldest commit of M..OLD>` prints nothing, and `git rev-list --merges --count M..OLD` prints 0;
   - **merge** otherwise. A rebase of a pushed branch would need a force push: say so when the owner wants one.
4. **Files in the way.** Git overwrites files it ignores without a word. `H files-in-way --repo "<checkout>" --from OLD --to M` must exit 0. Exit 3: `paths` (the first 50 of `count`) names local files that are also files of `main` or of a commit of the branch, and could be lost; stop, show them, and let the owner move them out of the checkout (another name inside it can stop the next try). Any other exit is NOT RUN: stop.
5. **One card:** the branch and OLD; the base with its URL and M, and how many commits it brings; the way and why; the backup's name; the files both sides changed (in both `git diff --name-only M...OLD` and `OLD...M`), where conflicts can come; and the checks that run afterwards, by command and by what they touch: the plan's required checks for a branch from cook, else the project's documented tests. For a rebase also: the branch's commits get new ids; signatures are lost when `git log --pretty=raw M..OLD` shows a `gpgsig` line and `commit.gpgSign` is not `true`; for a branch cook finished, cook's result no longer counts for it.

## Update

After the yes, repeat steps 1, 3 and 4; M stays the pinned commit. Then, each gated on the one before:

1. `git branch "<branch>-backup-<n>" OLD`, with the number after the highest one. Then, as a command of its own, `git rev-parse` of it must print OLD.
2. OPTS is `-c rebase.updateRefs=false -c rerere.enabled=false -c merge.directoryRenames=false`. Give it to every rebase and merge command below, `--continue` too: without it git may move the backup, put in an old solution unseen, or write a new file into a folder that `main` renamed, over an ignored file there.
   Rebase: `git OPTS rebase --merge M`.
   Merge: `git OPTS merge --no-ff -m "Merge branch '<base>' into <branch>" M`.
   Fast-forward: `git merge --ff-only M`.

**At a conflict** (`git diff --name-only --diff-filter=U` lists the files), each time git stops:

1. Read both sides and why each was made. Never say "ours" or "theirs" to the owner: in a rebase, git's "ours" is `main` with the commits already moved, and the branch's commit is `REBASE_HEAD`. Write a solution into the conflicted files only, unstaged. For a binary or deleted file there is nothing to combine: the solution is one side.
2. One card: for each file what `main` did, what the branch did and the solution, with `git diff` as the command that shows it whole. The first option undoes the update and says that this drops the solutions made so far and any edit in that checkout; the second takes the solution; neither is marked as recommended, and the owner can type another one.
3. On a yes: `git diff --check` shows no conflict marker (git does not refuse them), stage exactly these files, then `GIT_EDITOR=true git OPTS rebase --continue`, or the same with `merge --continue` (PowerShell: set `$env:GIT_EDITOR='true'` first).
4. On a no: `git rebase --abort` or `git merge --abort`; then the branch is at OLD again and the status is as before.

When git stops for another reason (a hook, signing, a file in the way), change nothing: report it, and undo only on the owner's yes.

## Compare and test

The backup must still be at OLD. Tell the owner the result in plain words first, such as "3 commits unchanged, 1 changed (what), none lost"; the output comes after it.

- **Rebase:** `git range-diff --no-color --creation-factor=100 M..OLD M..<branch>`, one line for each commit. `=` is unchanged. Read each `!`: name what the commit itself adds or removes differently, not lines around it. `<` means that the commit is gone. That is right only when `main` holds its change: `git cherry M OLD` marks it `-`, or the rebase said "patch contents already upstream". Any other is lost. Show any other sign and stop. When no commit is left, `range-diff` fails; judge each commit by the same two signs.
- **Merge:** the new commit's parents are OLD and M, so no commit is lost. `git OPTS show --remerge-diff --format= <that commit>` shows every line that differs from git's own merge, in files without a conflict too; nothing printed means no difference. When git does not know the option (before 2.36), this comparison is NOT RUN; the report says so.
- **Fast-forward:** the branch is at M; there was nothing to lose.
- **Renamed folders,** after a rebase or a merge: a file that the branch added stays in its folder when `main` renamed that folder. Name each file of `git diff --name-only --no-renames --diff-filter=A M <branch>` whose folder, or one above it, `main` no longer has: `git ls-tree -d <commit> "<folder>"` prints something for `git merge-base M OLD` and nothing for M. The owner decides whether it moves.

If something is lost that the owner did not choose, stop, show it, and offer to go back. Otherwise load the `test` skill and run the checks from the card by it.

Report: the way, the old and new commit, the comparison, each check with its result, and the backup's name. Say that green tests prove only what they test: a function renamed on `main` that the branch still calls gives no conflict. When both sides changed the same file, suggest a review. Pushing is a step of its own.

## Go back

Only on the owner's yes, and only while each remote lacks the branch or has it at a commit that OLD contains; once the update is pushed, going back would need a force push, so stop. OLD is here the commit of that update's backup, the one with the highest number whose update was not undone, unless the owner names another, and never the `tip` of now; the card shows which. Steps 1 and 4 of "Prepare" must hold, step 4 with `--from HEAD --to OLD`. The card names the commit now, OLD, and the commits made since the update. Then, with both steps repeated after the yes and each gated on the one before: `git branch "<branch>-updated-<n>" HEAD`, which keeps the updated state, and `git reset --keep OLD`; HEAD must be OLD.

Never delete a backup or updated branch unasked. When the owner asks: a card with its name, its commit and the commits that no other branch holds, then `git branch -D`.

## An update left half done

Look in every worktree that `git worktree list` shows. It is one of these only when a backup branch is at the old commit: for a rebase the one in `git rev-parse --git-path rebase-merge/orig-head` (`head-name` beside it names the branch, `onto` is M), for a merge HEAD (`MERGE_HEAD` is M). Any other rebase or merge in progress is the owner's: leave it. Show what is solved and what is open, and ask on one card, with the options in this order: leave it, go on, or undo, which drops the solutions made so far and any edit in that checkout.
