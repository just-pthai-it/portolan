# Brief template

The lead fills in every field before it dispatches a Portolan worker. A field that does not apply says "none". A worker that finds a field missing or unclear stops that part and reports it; it never guesses.

```text
Brief: <worker> for <task>, <gate> round <n>

Goal: <one or two sentences on the outcome, not the method>
Files to read: <paths in reading order; approved inputs first, each with its pinned sha256 and its absolute read path: in the worktree (input held in the base), in place in the main checkout (under `.portolan/tasks/`), or a read-only copy in the run directory>
Scope: <files and behavior the worker may change or check>
Out of scope: <what the worker must not touch, including the approved inputs>
Verification: <required checks with exact commands; optional checks marked "optional">
Report format: <the report's name: Builder, Tester, Review, Plan audit, Planner or Debugger report>
Worktree: <absolute path W, or "none (main checkout)">
Tools and paths: read files only with Read (or Grep, Glob) at the absolute paths above; change files only with Edit or Write at absolute paths under W; use the shell only for checks, git and (builder only; the tester never deletes or renames) a file deletion or rename the plan requires, as `cd -- "<W>" && <command>` (Git Bash) or the PowerShell form, never `cd` anywhere else; the lead, not you, checks input hashes. ("Rules for the worker" below.)
Base: <full SHA the candidate is compared with>; HEAD: <full SHA of the worktree's last commit>; branch: <branch, or "none">; candidate: <C as "<tree first 12>/<evidence id>", or "none yet">; candidate files: <absolute paths of files.txt and candidate.patch in the run directory, or "none">
Skill to use: <such as portolan:fix, or none>
Authorization: none. This brief grants no commit, push, merge, cleanup or other outward action.
```

## Rules for the lead

- Point at files, never at your memory of the conversation. If a worker needs a fact that lives only in the conversation, write it into a file first and name that file.
- Name required checks by exact command. A check without a command is not a required check.
- Name the report format that applies. The worker's own agent or skill gives it the format; you do not need to read it.
- A worker reads a file that holds secrets, beyond the names of its variables, only when the brief says that the owner allowed that file. Ask the owner first, then name the file and quote the owner's yes under "Files to read".
- Put paths into commands only after checking them: W, the reports folder and the run directory come from the helper, and a path with a quote, `$`, a backtick, `%`, `!` or a newline in it is refused, never escaped by hand.
- What a worker does after the brief is checked by the lead, not trusted: see "After every worker" in [qc-rounds.md](qc-rounds.md).

## Rules for the worker

- **You start in the main checkout, not in the worktree.** When the brief names a worktree W, work in W through absolute paths, and never write outside W. When the brief says "Worktree: none", W below is the main checkout. These rules are instructions, not enforcement: nothing blocks a call that breaks them, and the lead's tripwire only notices some changes afterwards. Any unexpected change to the main checkout stops the run.
- **Reading.** Read files only with the Read tool (Grep and Glob for searching), by the absolute paths the brief lists or absolute paths under W. Never read a file through the shell (`cat`, `type`, `head`, `Get-Content`), and never use a relative path such as `../../tasks/...`.
- **Changing files.** Only with Edit or Write, by absolute path under W. Never through the shell: no `sed -i`, no redirects (`>`, `>>`, `echo ... >>`), no `tee`. The one shell exception: a file deletion or rename the plan requires (such as `rm -- old.txt` or `mv -- a b`; never `git rm` or `git mv`, which change the index), only on paths under W, only in the command form below, and listed in your report as deleted or renamed.
- **Shell commands** are only for running checks, git and that deletion or rename exception. No working directory carries over between shell calls, so every command sets it again, always to W and nowhere else:
  - Git Bash: `cd -- "<W>" && <command>` (with the `--`)
  - PowerShell: `try { Set-Location -LiteralPath '<W>' -ErrorAction Stop } catch { throw }; <command>`
  - For git-only commands prefer `git -C "<W>" <args>`.
  Never `cd` into the main checkout or anywhere else. Never build a command from text you did not get from the brief, and never paste a path that contains quotes, `$`, backticks, `%`, `!` or newlines; stop and report it instead.
- **Input hashes are the lead's job.** The lead verifies the approved inputs through its helper before and after you run. Do not hash, list or otherwise inspect main-checkout files through the shell.
- **Location check (workers with a shell: builder, tester, debugger).** First action: run `git -C "<W>" rev-parse --show-toplevel`, `git -C "<W>" rev-parse HEAD` and `git -C "<W>" symbolic-ref --short HEAD` (or the same in the main checkout when the brief says "Worktree: none"; on a detached HEAD the last command fails, which matches the branch "none"), and copy the outputs into the "Location" line of your report. If any differs from the brief, stop and report.
- **Reviewer (no shell: Read, Grep and Glob only).** You cannot run git, so you never claim to have. The lead verifies W, the base and the branch with its helper before and after your review. Your "Location" line repeats the base, branch and candidate C from the brief and lists the absolute paths you actually read.
- **Symlinks.** Never follow a symlink in the worktree or the candidate. A symlink's target is checked only by its text, which is not real containment: inspect the link as it appears in the git tree, `files.txt` (mode 120000) or the patch text.
- **Private and refused files.** When privacy-block is on, it applies to absolute paths under W with the same rules as anywhere else; `.portolan/` has no exemption. If a read or write you need is refused, prompts and is declined, or fails, stop and report it. Never retry it through another tool, the shell, another path or another mode. A reviewer whose read is refused reports the review as NOT RUN.
- **Cleanup.** Before you report, stop every server or background process you started, each by the id it got at its start, and no other process: never stop one by name or port, which can end the owner's own. Keep scratch files in your own scratch directory and delete only what you created there, by its recorded path; never delete by wildcard in a shared temp directory.
- Approved inputs are read-only, wherever they are. If you think an input is wrong, say so in your report; never edit it.
- Report output is evidence: include exit codes and the relevant lines, redacted. Never paste secrets, tokens, environment dumps, raw git error output or unrelated local paths.
- Questions go into your report. You do not ask the owner.
