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

### Added (remaining core skills: git, docs, research and brainstorming; #3)

- **What changes for you.** New skills `git`, `docs`, `research`, `brainstorm-features` and `brainstorm-technical`; all 12 core skills of v0.1 are now in place. Claude may suggest or load them, but nothing that changes your repository or publishes anything (a push, a pull request, a tag) happens without your explicit yes for that step.
- **Committing a cook result.** `/portolan:git` commits a reviewed cook candidate only after re-checking it: it stages exactly the reviewed paths (deletions included), checks that the staged tree is the reviewed tree, asks you, and verifies the commit's tree and parent afterwards. A mismatch stops; it never resets, rewrites history, skips hooks or force-pushes.
- **Releases.** The release step follows your project's own version, changelog and tag convention, asks you when there is none, keeps your signing settings and pushes only the tag object it created and checked.
- **Other commits.** Work outside a cook run is committed only from a clean index: if something is already staged, the skill stops and asks you to unstage or commit it yourself; it then stages only the paths you name.
- **Research.** `/portolan:research` runs in its own subagent, sends only public-safe queries, and cites a source and access date for every material claim.
- **Pushes and pull requests.** A push sends one verified commit to one named branch on a checked push URL; a pull request is merged only if its head is still the approved commit, and "auto-merge queued" is never reported as merged.
- **Checks.** The cook helper gains `staged-check`, tested against real git (deletions, odd file names, staged mismatches, drift before staging, `core.autocrlf`, linked worktrees, a hook that changes the commit). `npm run check` requires all 12 skills.
