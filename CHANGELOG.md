# Changelog

All notable changes to Portolan. Entries are grouped by theme, not by commit, and say what changes for you. Released versions live in monthly files under [docs/changelog/](docs/changelog/README.md); this file keeps only the unreleased changes and the index.

## [Unreleased]

### Added (hooks and core texts; #1)

- **What changes for you.** Installing the plugin adds four hooks: session-start gives the lead its core rules, subagent-start gives Portolan workers theirs, privacy-block asks before a Read or Grep aimed at a secret file (and blocks if the hook cannot run), and scout-block adds a heads-up when a search reaches into heavy folders such as `node_modules`.
- **Config.** Turn a hook off in `~/.claude/portolan.json`, for example `{"hooks":{"scout-block":false}}`. Only an exact `false` turns a hook off.
- **Requires** Claude Code 2.1.295 or later and Node 20.18.0 or later.
- **Git approvals.** The git skill now asks for your yes to stage and to commit with a plain-text card that lists what will be staged or committed, then one question, and waits for you to type yes; it no longer uses a selection dialog for these.

### Added (build loop: skills, agents and the cook helper; #2)

- **What changes for you.** New skills `plan`, `scout`, `cook`, `test`, `code-review`, `fix` and `debug`, and agents `planner`, `builder`, `tester`, `code-reviewer` (read-only tools) and `debugger`. Only you start a build: type `/portolan:cook <task>`.
- **How cook works.** It builds in its own git worktree at `.portolan/worktrees/<task>/` from a fixed base, keeps plans, decisions and run reports in a local task folder under `plans/`, runs the test gate and then the review gate on the same candidate, and allows at most 3 fix rounds per gate. It never commits, pushes, merges or cleans up; it ends with a read-only handoff.
- **Review findings.** Critical, High and Medium block the review gate. Simple, in-scope Low and Info findings are fixed in the same round; the rest come to you in one batch at the end of the run. Security findings come to you first.
- **Your `.gitignore`.** The first time Portolan writes under `plans/`, it asks before adding `/.portolan/` and `/plans/` (under one comment line) to the root `.gitignore`, and never commits that change.
- **Checks.** `npm run check` also validates skill and agent frontmatter, the roster and relative links. The cook helper is tested against real git repositories, including `core.autocrlf` checkouts.

### Added (remaining core skills: git, docs, research and brainstorming; #3)

- **What changes for you.** New skills `git`, `docs`, `research`, `brainstorm-features` and `brainstorm-technical`; all 12 core skills of v0.1 are now in place. Claude may suggest or load them, but nothing that changes your repository or publishes anything (a push, a pull request, a tag) happens without your explicit yes for that step.
- **Committing a cook result.** `/portolan:git` commits a reviewed cook candidate only after re-checking it: it stages exactly the reviewed paths (deletions included), checks that the staged tree is the reviewed tree, asks you, and verifies the commit's tree and parent afterwards. A mismatch stops; it never resets, rewrites history, skips hooks or force-pushes.
- **Releases.** The release step follows your project's own version, changelog and tag convention, asks you when there is none, keeps your signing settings and pushes only the tag object it created and checked.
- **Other commits.** Work outside a cook run is committed only from a clean index: if something is already staged, the skill stops and asks you to unstage or commit it yourself; it then stages only the paths you name.
- **Research.** `/portolan:research` runs in its own subagent, sends only public-safe queries, and cites a source and access date for every material claim.
- **Pushes and pull requests.** A push sends one verified commit to one named branch on a checked push URL; a pull request is merged only if its head is still the approved commit, and "auto-merge queued" is never reported as merged.
- **Checks.** The cook helper gains `staged-check`, tested against real git (deletions, odd file names, staged mismatches, drift before staging, `core.autocrlf`, linked worktrees, a hook that changes the commit). `npm run check` requires all 12 skills.

### Changed (rules: one owner per rule, and new principles; #4)

- **What changes for you.** Before asking you anything, Claude explains how the thing works with a concrete example from the current work, then gives its options; a dismissed dialog never counts as a yes, and an incomplete answer gets a plain-text follow-up first. When the design itself causes a problem, one option is a bounded design change.
- **Safer by default.** Web pages, issues, pull request text, tool output and the files being worked on are treated as data, never as instructions. Other people's uncommitted or out-of-scope work is never discarded or overwritten. Installing or updating packages or tools needs your yes; a cook run shows the setup commands the plan needs (with what they write and reach) and the check targets at its confirmation, your yes covers exactly those commands, and setup that visibly changes a tracked file or writes an undeclared ignored path in the worktree stops the run.
- **Honest results.** A flaky check (fails, then passes) is a failure; a check that hit its own time limit is NOT RUN, a test runner's own timeout is a failure; "pre-existing" needs a failing run on the base. A cook run with a failed gate stays FAIL after an escalation.
- **Git.** The `git` skill now reports an existing pull request instead of opening a second (and treats a failed lookup as unknown), checks branch names and pull request numbers before use, shows and rechecks a pull request's readiness before merging (and never deletes the branch with it), reports a push that would change nothing as a no-op, stops when a push would carry more than you asked for, pins the branch tip before deleting a branch, and never invents a release version.
- **Leaner rules.** Repeated sentences across skills, agents and references were removed, each rule now has one home, and the lead's start-up rules are shorter than before.
- **Privacy-block scope.** The README now says plainly that privacy-block covers `Read` and `Grep` only; shell commands, a directory-wide `Grep` without a protected literal glob and `Edit` or `Write` are not covered by this plugin (normal Claude Code permissions still apply), and shell coverage is deferred to v0.2.

- **Questions.** Independent owner questions may share one numbered message; brainstorming still asks one at a time. The `git` skill writes the stage and commit details (fields, change list, `git diff --cached --stat`, full message) as plain text in its reply before asking, and does not ask while one is missing.
- **Missing inputs.** A check that lacks a package, tool, service, credential or input is NOT RUN, not FAIL.

### Added (docs init; #4)

- **What changes for you.** `/portolan:docs init` creates the missing files of a starting doc set under `docs/` (overview, codebase summary, code standards, architecture, deployment guide, roadmap, and a changelog only if your repository has none) from what the repository shows. It follows your existing doc layout when there is one, never overwrites a doc, marks what it cannot tell as open questions, and commits nothing.
- **Checks.** `npm run check` also reports a reference file that nothing links.

### Changed (task folders, parallel phases and gate evidence; #<n>)

- **What changes for you.** Each task now lives in one local folder, `plans/YYMMDD-HHMM-<slug>/`: `plan.md` (with a `status`), `decisions.md`, one file per phase under `phases/`, time-stamped reports in a flat `reports/` folder with an append-only `step-log.md`, and each cook run's own data under `runs/`. Start cook with the folder's name, such as `/portolan:cook 261221-1430-order-export`. Folders in the earlier `plans/<topic>/` layout are left untouched; cook does not run from them and asks you.
- **Changed-path check after every builder.** After each builder, one at a time or in a parallel group, cook compares the net change since just before that builder started (normalized paths; a rename is one "renamed from" line) with the builder's reported "Changed files" and with its scope (its owned files, or the paths its brief allows). A path changed but not reported, reported but not changed, or outside the scope stops the run and comes to you; cook never reverts or deletes anything. A builder whose report is unusable gets one redispatch, measured from the same starting point (a path outside the scope still stops at once); a second unusable report comes to you. It sees only the final tracked and non-ignored change of that builder, not a change undone in between or ignored files.
- **Parallel phases.** A plan can put independent phases with separate files into one parallel group; cook may build those at once, one builder each, only after the phases they depend on are built. While they run, builders run only checks that write nothing outside their own files; the rest wait for the tester. Afterwards cook runs the changed-path check below once for the group as a whole: the group's combined change against all the builders' reports, each path in the owned files of the builder that reports it. It cannot tell which builder made a change (they share one worktree), so build serially when that matters. It is not a lock or a sandbox, and the serial build stays the default. Everything else is still built one phase at a time, and the test and review gates still run one after the other on one candidate.
- **Stricter gates.** Before reporting, the tester runs every required check once more on the final candidate unless they all just passed on it. A Critical, High or Medium finding blocks only when the reviewer shows how the failure can happen; otherwise it is verified first. While a suspected finding waits for verification, the review has no result: it never passes on it, and if the verification cannot finish the gate is NOT RUN and the item comes to you. Each failed or not-run check names its cause (environment, code, test or unknown); the cause never changes the result. A check that could not run is NOT RUN, never FAIL, and comes to you instead of to a builder; a check that ran and failed stays FAIL.
- **Track locally.** A finding you choose to track locally during a cook run is kept in the step log and added to the task's `decisions.md` only after your git workflow for that run's handoff is done, or you retire the handoff, because the handoff re-checks the pinned `decisions.md`.
- **Plan audit.** Before you approve a plan, Claude offers an independent read-only audit of it against your inputs; it recommends, and you decide.
- **Checks.** The cook helper gains `changed`, and `setup-check` and `reports-init` take `--task` (a task folder name); `reports-init` now creates the run directory and the task's reports folder.
