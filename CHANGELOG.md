# Changelog

All notable changes to Portolan. Unreleased changes have one entry per pull request, newest first, named by what changed for you. Released versions live in monthly files under [docs/changelog/](docs/changelog/README.md); this file keeps only the unreleased changes and the index.

## [Unreleased]

### An independent review of your spec (#45)

- Added: Say "review this spec", or type `/portolan:spec review`, and an agent that did not write the spec and can only read files looks for contradictions between flows, missing cases and criteria that nobody can check. Claude puts all findings into the spec's open questions at once, each with an example and with what it blocks. No requirement changes until you answer. The agent runs on the model and effort of your session.
- Added: The next review checks your corrections, what changed since and what depends on it. An old problem that turns up then is marked as missed before, so you can tell it from one that a change caused. Ask for a review of the whole spec whenever you want one.
- Changed: Each time Claude asks you to approve a spec or a change to it, you can choose to have it reviewed first.
- Changed: In a new spec each rule has a fixed id, such as `R3`, which use cases and acceptance criteria name. Your existing specs stay as they are; ask if you want ids there too.
- Changed: When Claude has more than four questions at once, it asks them all in one message and you answer by number, instead of one dialog after another. Approvals still come in a dialog.

### Task folders in `.portolan/tasks/` (#44)

- BREAKING: Portolan now keeps its task folders, with plans, decisions and reports, in `.portolan/tasks/` instead of `plans/`, and looks for them only there. For new work you need to do nothing, and your old files stay where they are. To go on with an old task, move its folder and correct the paths in its plan; the text below does both. Until then `/portolan:plan` and `/portolan:cook` do not find it, and `git` cannot tell whether cook has finished its branch: it refuses to commit or push that branch while cook's worktree exists, and no longer holds you back once the worktree is gone. So finish a running cook task, and push a finished branch, before you update, or move the folder right after.
- Changed: Claude can move the old folders for you. Send it this text:

  ```text
  Portolan now keeps its task folders in `.portolan/tasks/` instead of `plans/`. Move every
  folder in `plans/` whose name looks like `YYMMDD-HHMM-<name>` to `.portolan/tasks/`, with its
  name unchanged. Leave everything else in `plans/` where it is, and overwrite nothing: stop if a
  folder of that name is already there. Before you move anything, show me the list and whether git
  tracks these files, and wait for my yes. In each moved `plan.md` and its `phases/`, change paths
  that start with `plans/<that folder>/` to the new place, and change nothing else. Commit nothing.
  ```

- Changed: In `.gitignore`, the line `/.portolan/` is now enough. Keep `/plans/` as long as old task folders are in there: they can hold raw run data that nobody has checked for secrets. If you want to commit your task folders, the README says which lines to use instead; with `/.portolan/` alone, git ignores them.
- Changed: A `plans/` folder of your own project is now like any other, so `/portolan:code-review` also covers it. Files of old task folders that stay in `plans/`, neither committed nor ignored by git, now count like any other new file: code reviews include them, and bringing `main` into a branch stops because of them. Move them, or have git ignore them. Everything under `.portolan/` is left out, committed task folders included.

## Released months

- [January 2027](docs/changelog/2027-01.md): 0.1.2
- [December 2026](docs/changelog/2026-12.md): 0.1.1, 0.1.0
