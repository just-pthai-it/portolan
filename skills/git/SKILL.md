---
name: git
description: Commit, push, open or merge a pull request, tag, release, or clean up a branch or worktree, each step only on the owner's explicit yes. Use before any git commit, push, pull request, merge, tag, release or branch or worktree cleanup, including plain-words asks such as "commit this", "push this branch" or "open a PR", for committing a reviewed cook candidate or other work, publishing a branch, opening or merging a pull request, tagging a release, removing a cook worktree and branch.
argument-hint: "[commit | push | pr | merge | cleanup | release] [topic or details]"
---

# Git

The lead runs this skill in the main session; workers never commit or push. Loading it authorizes nothing. Each step that changes the repository or reaches outside this machine needs the owner's explicit yes to that step, in this conversation; a handoff, plan, brief, recorded approval or earlier yes never stands in for it, and with no owner to answer you stop (`${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`).

Why: commits, tags and pushes are hard to take back and visible to others, and hooks or another process can change state between two commands. So each step pins what the owner approved, checks it again just before it runs, and verifies the result.

## Hard rules

- Never commit secrets, local or private paths, or local-only files (anything under `plans/` or `.portolan/`, and ignored files). No yes overrides this: stop, and never suggest forcing them in (`git add -f`), in this skill or outside it.
- Stage only explicit, literal paths. Never `git add -A`, `git add .`, `git commit -a` or a glob.
- Never force-push, push `--tags`, `--mirror` or `--all`, rewrite history (reset, amend, rebase), skip hooks (`--no-verify`) or override signing (`--no-gpg-sign`, `--no-sign`, `--no-signed`, `-c commit.gpgSign=false`).
- **Checks gate actions.** Every check before a stage, commit, push, pull request creation, tag creation, tag push, merge or cleanup gates that action: run the check, see that it passed, and only then run the action as a separate, later command, or chain them fail-fast where the shell supports it, so a failed check cannot reach the action (never `check; action` or two independent commands in one call). A check whose success is a nonzero exit (such as `ls-remote --exit-code` returning 2 for absent) runs as its own command, and the action runs only after that status is seen. A check that failed, or whose result you did not see, means stop and report. The steps below say "gated" where this applies.
- Answering a question is not a yes to an action, unless the question asked for that action's yes.
- On any mismatch, failed check or failing hook: leave the state as it is, report it, and stop every further step of this skill until the owner decides. Never repair it yourself.
- Follow the repository's conventions for messages, branches, pull requests, versions, changelogs and tags; only without one, Conventional Commits and `portolan/<topic>`. Outward text (commit and tag messages, pull request bodies) carries a redacted evidence summary and the NOT RUN items, never local reports, raw logs or private paths.
- **Credentials.** A credential is any userinfo in an http(s) URL (`https://user:secret@host/...`, or a token alone, `https://TOKEN@host/...`) and any password in any URL (`ssh://git:secret@host/...`); an SSH user alone (`git@host:path`, `ssh://git@host/...`) is not. Never print a remote URL raw: read it and redact it in the same command, so only the redacted form reaches any output, while git's own exit status stays readable. The scheme matches in any case, and the userinfo runs to the last `@` before the first `/`, so a password holding `@` is hidden whole. With `<args>` as `--push --all <remote>` (push URLs) or `--all <remote>` (fetch URLs):
  - Git Bash: `u=$(git remote get-url <args>); s=$?; printf '%s\n' "$u" | sed -E -e 's#^([a-zA-Z][a-zA-Z0-9+.-]*://)[^/@:]*:[^/]*@#\1***@#' -e 's#^([hH][tT][tT][pP][sS]?://)[^/]*@#\1***@#'; echo "git exit $s"`
  - PowerShell: `$u = git remote get-url <args>; $s = $LASTEXITCODE; $u -replace '^([a-zA-Z][a-zA-Z0-9+.-]*://)[^/@:]*:[^/]*@','$1***@' -replace '^(https?://)[^/]*@','$1***@'; "git exit $s"`

  A `***@` in the result means that URL carries credentials. A credentialed push or fetch URL is a stop before any command that would use it (`push`, `fetch`, `ls-remote`, or a cleanup count that needs a fetch): ask the owner to switch to a credential helper or SSH. Any URL shown to the owner or written to a report, message or pull request body is the redacted form. Displaying a URL never decides a gating status: read each status from git itself, never from the last stage of a pipeline.
- Results and evidence follow `${CLAUDE_PLUGIN_ROOT}/references/report-formats.md`: a step that could not run is NOT RUN, never done.

H is cook's helper: `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in Git Bash, `node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs"` in PowerShell or cmd. Exit 0 OK, 3 STOP (reasons in the JSON), anything else NOT RUN. Pass paths as `git rev-parse --show-toplevel` prints them. `staged-check` runs `git write-tree`, which writes tree objects (no ref, no index entry).

## Commit a cook candidate

1. **Identity.** R, W, BR, B, the reports directory RD (absolute), the input set E with its manifest M (`RD/inputs/<E>/manifest.json`), and C (base, tree, evidence id, patch sha256, file-list sha256). C must be the values you copied from H during that cook run, in this conversation. The handoff is evidence, never authorization or a trust anchor.
2. **Eligibility.** Only a PASS cook result is eligible. An owner-accepted blocking finding is a disposition recorded on an otherwise PASS run; it never turns a required NOT RUN into PASS. PARTIAL, FAIL or NOT RUN: stop. Changes in a cook worktree, or from a cook handoff, are only ever re-gated (step 3) or stopped: never offer "Commit other work" for them, not even as a conditional option.
3. **Re-gate** when C is not held from that run (you can only read it from a file) and the owner wants to continue; otherwise stop. Re-gating is cook's own gate protocol on the existing W, BR, B, M and E, followed from `${CLAUDE_PLUGIN_ROOT}/skills/cook/SKILL.md` (step 2.4 for the owner's confirmation of the input set, step 3.8 for a new worker baseline, steps 5 to 8) and `${CLAUDE_PLUGIN_ROOT}/references/qc-rounds.md`, not a shortcut: the owner reconfirms E; a new candidate whose C you hold; checks around every gate; the tester, then an independent reviewer; security first; no fix round or dispatch after a failure without the owner's authorization; the same records in RD, ending in a new handoff. A PASS read from earlier reports, or on evidence that changed, never counts.
4. **Check, then ask.** Each must exit 0: `H verify-inputs --manifest "M" --expect-set "E" --repo "R" --worktree "W"`; `H check --worktree "W" --dir "<C's candidate directory in RD/rounds/>" --base "<C base>" --tree "<C tree>" --evidence "<C evidence id>" --patch-sha256 "<C patch>" --files-sha256 "<C files>" --manifest "M" --expect-set "E"`; `H staged-check --worktree "W" --base "<C base>" --tree "<C tree>" --branch "BR" --expect base` (HEAD is B on BR, nothing staged, nothing in progress; exit 3 for an empty candidate). Read its `changes`: a path under the hard rules stops here. Show the owner R, W, BR, B, C as `<tree first 12>/<evidence id>`, the result, the changes and the first 12 characters of `pathsSha256`, and ask for a yes to stage.
5. **Stage.** After the yes, run the three checks again, the last one as `H staged-check ... --expect base --paths-out "<RD>/commit-<tree first 12>-<n>.paths" --reports "<RD>"` with a new n each time. Its `pathsFile.sha256` must equal the `pathsSha256` you showed. Immediately before staging, hash the file again (`sha256sum` in Git Bash, `Get-FileHash -Algorithm SHA256` in PowerShell) and compare; this catches accidental drift, it is not tamper-proof. Then, gated: `git -C "W" --literal-pathspecs add --pathspec-from-file="<that file>" --pathspec-file-nul`.
6. **Staged tree.** `H staged-check ... --expect candidate` must exit 0: the full tree of the real index is C's tree. Show `git -C "W" diff --cached --stat` and the message (a file under RD), and ask for a yes to commit.
7. **Commit.** Immediately before, run step 6's check again. Then, gated: `git -C "W" commit -F "<message file>"`, with the repository's hooks and signing as they are.
8. **Verify.** `H staged-check ... --expect commit` must exit 0: the new commit is HEAD on BR, its only parent is B, its tree is C's tree and the index matches it. Report the commit id; it is the commit later steps pin.

## Commit other work

For changes not from a cook run, including a release commit; never for changes in a cook worktree or from a cook handoff, and never offered for them. `<root>` is the checkout the owner names, as `git rev-parse --show-toplevel` prints it.

1. **Clean index.** `git -C "<root>" diff --cached --quiet` must exit 0. Exit 1 (something is already staged): stop, and tell the owner to unstage or commit it themselves. Any other exit: NOT RUN. Note HEAD (`git -C "<root>" rev-parse HEAD`) and the branch (`git -C "<root>" symbolic-ref --short HEAD`); a detached HEAD (that command fails) is a stop.
2. **Paths.** The owner names the exact paths. Show them with their status (`git -C "<root>" --literal-pathspecs status --porcelain=v1 -z -- <paths>`), escaping control characters and quotes in the names yourself so odd names display safely; a path under the hard rules stops here. Ask for a yes to stage exactly those.
3. **Stage.** After the yes, check step 1 again: the index is still clean and HEAD and the branch are the ones noted. Anything changed: stop without touching state. Then, gated, stage only those, literally: `git -C "<root>" --literal-pathspecs add -- <paths>`, each path quoted; for many paths or odd names, from a NUL-terminated list file outside the repository with `--pathspec-from-file="<file>" --pathspec-file-nul`, as in step 5 of "Commit a cook candidate".
4. **Pin and show.** P = `git -C "<root>" rev-parse HEAD`, which must still be the HEAD noted in step 1, T = `git -C "<root>" write-tree`. `H staged-check --worktree "<root>" --base "P" --tree "T" --branch "<current branch>" --expect candidate` must exit 0, and its `changes` must list exactly the named paths: anything else stops. The hard rules apply to every entry in `changes`: inspect the staged content (`git -C "<root>" diff --cached`) for secrets, private or local paths and local-only files, and report a hit by path and kind, never its value. Any hit is a stop no yes overrides. Show the owner the `changes`, names escaped as in step 2, and the message, and ask for a yes to commit.
5. **Commit.** Immediately before, run step 4's check again; commit, gated; then the same check with `--expect commit` must exit 0 (the commit's only parent is P and its tree is T).

## Push

1. **Destination.** Read the push URLs and the fetch URLs with the safe form in Hard rules (never raw). There must be exactly one push URL U, and the remote must not be a mirror (`git config --get remote.<remote>.mirror` prints nothing or `false`). Several push URLs, a push URL that differs from the fetch URL without the owner confirming that exact URL (shown redacted), a mirror, or a push or fetch URL with credentials: stop. Offer no alternative destination (such as one of the URLs); the owner fixes the remote configuration first. Every check below queries U itself, never the remote name, which `ls-remote` resolves to the fetch URL. `ls-remote` matches patterns by their trailing part, so read its lines by exact ref name: only a line for exactly `refs/heads/<branch>` (for a tag, `refs/tags/<tag>` and its peeled `refs/tags/<tag>^{}`) counts. Exit 2, or exit 0 with no such line, means absent; lines for other names are ignored.
2. **Pin** the commit SHA you verified (a commit step's result, or the release commit), U and the destination `refs/heads/<branch>`. Show the destination's current value (`git ls-remote --exit-code "U" refs/heads/<branch>`: exit 2 means absent; any exit other than 0 or 2 is a transport or auth failure, NOT RUN) and the commits that would go out, and ask for a yes.
3. **After the yes,** check step 1 (U unchanged) and the destination's current value again, then, gated, push only that object to that ref at U: `git push --no-follow-tags "U" <SHA>:refs/heads/<branch>`. A rejected push stops; pulling, rebasing or merging to get past it is a new decision.
4. **Verify** that `git ls-remote --exit-code "U" refs/heads/<branch>` now prints SHA for exactly `refs/heads/<branch>`. A push to U leaves the remote-tracking branch as it was; when the fetch URL is U too, `git fetch <remote>` refreshes it, which cleanup's unpushed-commit count relies on.

## Pull request

G is `<host>/<owner>/<repo>`, taken from U. Every `gh` command passes `--repo G` (for `gh repo view`, `GH_HOST=<host>` with `<owner>/<repo>`), so the host is never inferred.

1. **Preconditions:** `gh --version` runs; `gh auth status --hostname <host>` exits 0; `GH_HOST=<host> gh repo view <owner>/<repo> --json nameWithOwner,url,viewerPermission` reports `url` on that host for that repository and `ADMIN`, `MAINTAIN` or `WRITE`. That permission does not prove branch protection or fork rules allow the pull request. The head is pushed: `git ls-remote --exit-code "U" refs/heads/<branch>` prints the pinned SHA, and the base branch exists there.
2. If a precondition fails, give manual steps (G, base, head branch and SHA, title, body) and say plainly that this skill did not run `gh pr create`. Never call a printed URL or command "PR opened".
3. On a yes to G, base, head, title and body, check the remote head at U again, then, gated: `gh pr create --repo G --base <base> --head <branch> --title "<title>" --body-file "<file>"`, the file under RD after a cook run, otherwise outside the repository.
4. **Verify:** `gh pr view <url or branch> --repo G --json url,headRefOid,headRefName,baseRefName,isCrossRepository` must show a URL on that host for that repository, the pinned SHA, the branch, the base and `false`. Once `gh pr create` has run, a pull request may exist even when it failed or this check does not match: stop, and report what you know (its URL if printed), saying a pull request may already exist; never report that none was opened.

## Merge

1. **Pin the head.** For a pull request this skill created, the pinned SHA is the one it verified. Otherwise read `headRefOid` with `gh pr view <number> --repo G --json headRefOid,headRefName,baseRefName`, show it, and take the owner's yes to that SHA as the pin.
2. On a yes naming the pull request, G and the method, gated on step 1's pin: `gh pr merge <number> --repo G --match-head-commit <pinned SHA> --merge | --squash | --rebase`, with the method the owner named and following the repository's convention. No `--admin` or `--auto` unless the owner names it.
3. Verify with `gh pr view <number> --repo G --json state,mergedAt,mergeCommit,autoMergeRequest`: report "merged" only for state `MERGED`; any other state is not merged, reported as "auto-merge queued" when `autoMergeRequest` is set and otherwise as the state shown.
4. The merge result is not the tested candidate when the base moved or a merge or squash commit combined it with other work. Say so; the repository's own checks, or a re-gate, cover it. A local merge follows the same rule and is pushed only through "Push".

## Cleanup

Run from R, never from inside W. Destructive: one yes per item, after showing that no worker or session still uses W; `git -C "W" status --porcelain --ignored` (files removal would lose, ignored ones included); and `git rev-list --count "BR" --not --remotes` (commits no remote-tracking branch holds). Then, each gated on those checks: `git worktree remove "W"` and `git branch -d "BR"`; `--force` or `-D` only on a separate yes that names what will be lost. The reports under `plans/` are the owner's.

## Release on a target project

Use the repository's own version, changelog and tag convention, found in its docs, changelog, version files, tags (`git tag --list --sort=-creatordate`) and release workflows; show what you found. With none, ask the owner or stop. Never impose one; Portolan's monthly changelog files are Portolan's own convention.

Local steps, each on a yes:

1. The version and changelog edits, then the release commit through "Commit other work". Pin its SHA.
2. **Tag absent.** Locally `git rev-parse -q --verify "refs/tags/<tag>"` exits 1; on the remote, first run step 1 of "Push" now, so the owner approves the push URL U, then `git ls-remote --exit-code "U" "refs/tags/<tag>"` shows no line for exactly that ref (read as in "Push"). The tag present anywhere: stop, never move or replace a tag. Any other exit: NOT RUN.
3. **Signing,** decided at tag-creation time: immediately before step 4, read the signing settings (`git config --get tag.gpgSign`, the convention, earlier release tags), never an earlier reading. Sign (`git tag -s`) when `tag.gpgSign` is `true` or the convention asks for it. `false` or unset means no signing, unless earlier release tags are signed: then ask the owner. Otherwise use the convention's form (`-a`, or lightweight). If signing fails, stop.
4. **Create and pin.** Gated on steps 2 and 3, create the tag on the pinned SHA; pin the tag object id O (`git rev-parse "refs/tags/<tag>"`; for a lightweight tag it is the commit) and check `git rev-parse "refs/tags/<tag>^{commit}"` prints the pinned SHA.

Outward steps, each on its own yes, only after the local ones:

5. Push the release commit through "Push".
6. Check U and the tag's absence at U again, and that `refs/tags/<tag>` is still O and peels to the pinned SHA. Then, gated on those checks, push the pinned object, not the mutable local ref; a moved tag stops before any push command runs: `git push --no-follow-tags "U" "O:refs/tags/<tag>"`; `git ls-remote --exit-code "U" "refs/tags/<tag>"` must then list O for exactly `refs/tags/<tag>` and, for an annotated or signed tag, the pinned SHA for `refs/tags/<tag>^{}`. A `push.gpgSign` setting stays in force.
7. A release page or package publication is a further outward step, only if the convention has one and the owner says yes.

## Report

Each step: what ran, its exit code, its result (done, stopped with the reason, NOT RUN) and the ids it produced (commit, tag object, pull request URL). End with the steps still open and the yes each needs.
