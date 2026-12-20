# Changelog

All notable changes to Portolan. Entries are grouped by theme, not by commit, and say what changes for you. Released versions live in monthly files under [docs/changelog/](docs/changelog/README.md); this file keeps only the unreleased changes and the index.

## [Unreleased]

### Added (hooks and core texts; #1)

- **What changes for you.** Installing the plugin adds four hooks: session-start gives the lead its core rules, subagent-start gives Portolan workers theirs, privacy-block asks before a Read or Grep aimed at a secret file (and blocks if the hook cannot run), and scout-block adds a heads-up when a search reaches into heavy folders such as `node_modules`.
- **Config.** Turn a hook off in `~/.claude/portolan.json`, for example `{"hooks":{"scout-block":false}}`. Only an exact `false` turns a hook off.
- **Requires** Claude Code 2.1.295 or later and Node 20.18.0 or later.

### Added (build loop: skills, agents and the cook helper; #2)

- **What changes for you.** New skills `plan`, `scout`, `cook`, `test`, `code-review`, `fix` and `debug`, and agents `planner`, `builder`, `tester`, `code-reviewer` (read-only tools) and `debugger`. Only you start a build: type `/portolan:cook <topic>`.
- **How cook works.** It builds in its own git worktree at `.portolan/worktrees/<topic>/` from a fixed base, keeps plans, decisions and run reports in the local `plans/<topic>/` folder, runs the test gate and then the review gate on the same candidate, and allows at most 3 fix rounds per gate. It never commits, pushes, merges or cleans up; it ends with a read-only handoff.
- **Review findings.** Critical, High and Medium block the review gate. Simple, in-scope Low and Info findings are fixed in the same round; the rest come to you in one batch at the end of the run. Security findings come to you first.
- **Your `.gitignore`.** The first time Portolan writes under `plans/`, it asks before adding `/.portolan/` and `/plans/` (under one comment line) to the root `.gitignore`, and never commits that change.
- **Checks.** `npm run check` also validates skill and agent frontmatter, the roster and relative links. The cook helper is tested against real git repositories, including `core.autocrlf` checkouts.
