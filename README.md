# Portolan

Portolan is a skill pack for coding agents, installed as a Claude Code plugin. It guides the agent to plan before building, stop when an input is missing, verify every claim with fresh evidence, get an independent review, and leave decisions to the owner. You pick the path: a plan built with cook always goes through the test and review gates; when you ask the main session directly, those gates are not mandatory, and it tells you what it checked and what it did not.

## Status

v0.1 is complete, pending release. It ships the four hooks below, the lead and worker rules they inject, all 12 core skills and five agents. v0.1.0 is tagged once the manual smoke checklist (`docs/smoke-checklist.md`) has been run and the owner approves the release. If a Portolan skill is not installed, the lead rules tell Claude to say so and do the work inline instead of silently substituting another one.

## Requirements

- Claude Code 2.1.295 or later. Older versions ignore `onFailure`, so when privacy-block cannot run, crashes or times out, the call would go ahead (fail open) instead of being blocked. Tested with Claude Code 2.1.353: that is the version this release was validated with, not a compatibility promise until the smoke tests set a supported floor.
- Node.js 20.18.0 or later on your PATH. On Windows this must be a real `node.exe`; a `.cmd` shim does not work. Node 20 is past its upstream end of life: use a maintained LTS release if you can (CI tests 20.18.0 and 24).
- If Node is missing: for matched `Read` and `Grep` calls while the plugin is enabled, the privacy hook fails closed and Claude Code blocks the call. This happens even if you set `privacy-block` to `false`, because the config cannot be read without the runtime. The other hooks do not block; their context is simply missing. Install Node, or disable the plugin.

## Install

Inside Claude Code:

    /plugin marketplace add just-pthai-it/portolan
    /plugin install portolan@portolan

Or from a shell:

    claude plugin marketplace add just-pthai-it/portolan
    claude plugin install portolan@portolan

The Claude Code plugin docs also describe a direct user-scope install form for v2.1.339 and later.

## Update

Open `/plugin` and choose **Update now**, or run in a shell:

    claude plugin update portolan@portolan

After a shell update, run `/reload-plugins` in an open session, or restart it. Auto-update for third-party marketplaces is off by default.

## Skills and agents

| Skill | Started by | What it does |
|---|---|---|
| `/portolan:plan` | you or Claude | Runs the Q&A with you, then `portolan:planner` writes the plan into a task folder in your project, `plans/YYMMDD-HHMM-<slug>/` (`plan.md`, one file per phase, `decisions.md`). Before you approve, it offers an independent read-only audit of the plan (not run when a file it would read is a symlink or lies under one). |
| `/portolan:scout` | you or Claude | A read-only code map for one question, run by the built-in Explore agent. |
| `/portolan:cook` | you | Builds an approved plan in a worktree at `.portolan/worktrees/<task>/`, runs the test and review gates with at most 3 fix rounds each, reports PASS, PARTIAL or FAIL, commits a PASS candidate to the task branch in the worktree (local only), and writes a read-only end-of-run record. |
| `/portolan:test` | you or Claude | Runs the required checks; each is PASS, FAIL or NOT RUN, with the command output as evidence. |
| `/portolan:code-review` | you or Claude | Independent review by `portolan:code-reviewer`, which can only read files. |
| `/portolan:fix` | you or Claude | Scoped fixes for listed failures and findings. |
| `/portolan:debug` | you or Claude | Root cause from evidence; small bugs inline, larger ones through `portolan:debugger`. |
| `/portolan:git` | you or Claude | Holds the checked commit flow cook uses for its own commit (under your yes on cook's setup card), commits other work, pushes, opens or merges a pull request, cleans up a cook worktree, or cuts a release in your project's own convention. Every other step waits for your explicit yes; it never force-pushes, rewrites history or skips hooks. Its merge question says how many commits of the target branch the pull request lacks, and the state of the checks. It stops when a remote URL holds a password or has an unusual form (shown as `URL withheld`); a token inside a plain path or as the SSH user name is not detected. |
| `/portolan:docs` | you or Claude | Updates the documentation a change needs, in your project's conventions. Inside cook, docs are part of the candidate and reviewed with it. `/portolan:docs init` creates the missing files of a starting doc set under `docs/` from what your repository shows, never overwrites an existing doc, marks what it cannot tell as open questions, and commits nothing. |
| `/portolan:research` | you or Claude | Web and documentation research by the built-in general-purpose agent. Queries carry no private names or paths, and every material claim comes with its source and access date. |
| `/portolan:brainstorm-features` | you or Claude | Works out with you what to build, one question at a time, and records the decisions in the task folder's `decisions.md`, then ends by suggesting `/portolan:plan` (or `brainstorm-technical` first). |
| `/portolan:brainstorm-technical` | you or Claude | Works out with you how to build it, one question at a time, and ends by suggesting `/portolan:plan`. |

The agents (`portolan:planner`, `portolan:builder`, `portolan:tester`, `portolan:code-reviewer`, `portolan:debugger`) are dispatched by the main session with a written brief; you do not call them directly. By default the planner asks for Opus, the others for Sonnet at medium effort. Ask for another model or effort when you want one; settings of your Claude Code installation can take precedence ([subagent docs](https://code.claude.com/docs/en/sub-agents)).

Cook is meant to be started by you: Claude does not load it on its own, and typing `/portolan:cook <task>` at the start of a message runs it, where `<task>` is the task folder's name, such as `261221-1430-order-export`. This is a workflow guard, not a security boundary.

### How a cook run works

1. You approve a plan, then type `/portolan:cook <task>`.
2. Cook checks the repository without changing anything, records the exact content (a hash) of every approved input, and shows you a plain-text card with the base commit, the branch (`portolan/<task>` by default), the worktree path, the inputs, the scope and the commit message convention. The card ends with the line "Commit: on PASS, the lead makes one local commit of the candidate to BR in W; if a commit hook rejects it for a code failure in this change, the lead unstages the candidate's paths in W, has that failure fixed as a review fix round and commits again on PASS, and if the hook changes files and you take that change on its card, the lead re-gates it and commits it once on PASS; nothing is pushed, and no pull request, merge, cleanup or other commit follows" and one question: type yes (the run and that commit), yes without the commit, or no. Nothing is created before your answer; you can change the base or the branch there.
3. It creates the worktree from that exact commit with `git worktree add` (which can run your repository's checkout hooks; use cook on trusted repositories), and creates a fresh run directory at `plans/<task>/runs/<run-id>/` for the run's own data; reports go to the task's `reports/` folder. The session is not moved into the worktree: workers start in your main checkout and work in the worktree through absolute paths, setting the directory in every shell command. That is an instruction, not enforcement. Cook's tripwire compares your main checkout (HEAD, its branch, staged entries, status and the content of changed files) before and after setup and after every worker, and stops on any unexpected change. It is a tripwire, not a guard: it misses ignored files, file changes in `.portolan/` and the task's own folder (a separate check catches changed inputs there), changes undone before the next check, sibling worktrees and other sessions.
4. The builder builds the plan's phases one after another. Phases the plan puts in one parallel group (no dependency between them, no shared file or generated output) may be built by several builders at once, each only after the phases it depends on are built, running only checks that write nothing outside its own files. After every builder, in a group or alone, cook compares the paths actually changed with the builder's reported changes and its scope, and stops and asks you about a path changed but not reported, reported but not changed, or outside the scope; it never reverts anything. It sees only the final tracked and non-ignored change: it is not a lock or a sandbox, and the serial build stays the default. The tester, then the reviewer, check the same candidate: the final state of tracked files plus new files git does not ignore, recorded by git itself as a tree (so line endings, the executable bit and symlinks count). Cook keeps the candidate's identity in its own state and checks the evidence files against it, not against a file on disk. Until its commit step, cook never stages anything, and it stops if the candidate, the inputs or the index change underneath it. Submodules, changed symlinks pointing outside the worktree and paths git cannot represent safely make the run NOT RUN. The builder fixes; the gates run again. Critical, High and Medium findings block when the reviewer shows how the failure can happen (one without that is verified first, never fixed or passed on a guess); a Low or Info finding with a simple fix inside the task is fixed in the same round, and every other one comes to you in a single list at the end, where you choose what happens to it. Security findings of any severity come to you at once.
5. Before it reports, the tester runs every required check once more on the final candidate, unless they all just passed on it. Each failed or skipped check names its cause (environment, code, test or unknown), which never changes its result; a check that could not run, such as one missing a tool or service, is NOT RUN and comes to you, never to a builder. A check that ran and failed because of the environment comes to you too: you repair the environment and the affected checks run again, or you have the test fixed. Cook reports the result. On PASS, with every phase built and every required check passed, and if you said yes to the commit at setup, the lead commits the candidate once to the task branch in the worktree, with no stage or commit question: it re-checks the inputs and the candidate, stages exactly its paths (deletions included), checks that the staged tree is the reviewed tree, commits with your repository's hooks and signing, and then checks the commit's tree and parent, because a hook can change a commit. It then reports the commit, its files and its diff summary. If a commit hook rejects the commit for a test or lint failure in the change itself, cook unstages exactly the candidate's paths, has a builder fix that failure as one review fix round (within the usual 3), runs the tester and a fresh review on the new candidate, and commits again on PASS, under the same setup yes. If the hook changed files without committing, cook shows you the exact change on a card when it is safe to take, and otherwise stops; if you take it, cook unstages exactly the paths the card showed, and the change becomes the new candidate, tested and reviewed, and committed once on PASS (also one review fix round). Cook unstages nothing in any other case. At the limit of 3 rounds, neither happens: the run stops and comes to you. A commit the hook changed is kept, comes to you and is never called verified; any other rejection (such as a missing tool, a configuration, environment or signing failure, or an unclear reason), or one whose outcome is unknown, stops and comes to you. Nothing is reset, amended or committed with hooks skipped. Those two hook cases are fix rounds, not stops; after any stop your setup yes is spent, and a later commit needs a new setup card. A stopped commit is recorded with where the branch was seen and the paths left staged, and is never published. FAIL, PARTIAL, NOT RUN or a setup answer without the commit make no commit. The end report gives the result and the commit outcome (committed and verified, not committed, or stopped) separately. A later commit of that work is a gates-only re-gate on the same worktree, offered only when no commit outcome is unknown, nothing may still be running there, and its branch is still at the base with nothing staged; anything else comes to you. Cook writes a read-only end-of-run record: the base, the branch, the candidate's identity and file list, the excluded inputs, the evidence and the commit. Cook never pushes, merges, opens a pull request or cleans up: those are separate `git` steps, each with your yes, starting only from a commit that is committed and verified (in a later session, only after you confirm that exact commit on a card, because the record alone is a claim).

Your part in a build is the brainstorm, approving the plan, starting cook (with its setup card), deciding the review findings that come to you and answering the card for a commit hook's change if one comes; there are no other manual steps.

Plans, task decisions and reports live in task folders under `plans/`, and worktrees under `.portolan/`. Portolan never writes a `.gitignore`. Add these two lines to yours, or ask Claude to:

    /.portolan/
    /plans/

They are Portolan's local working files. Portolan works the same without them, but `git add .` then picks these files up, raw run data included.

A `/portolan:code-review` outside cook does not cover changes under `plans/`. Cross-task architecture decisions go to `docs/decisions/` (or your repository's convention) and are committed. In a non-interactive run (`claude -p`), cook stops at the confirmation and creates nothing. Portolan's privacy hook applies to files in the worktree exactly as in your main checkout.

### Task folders

Each task gets one folder, `plans/YYMMDD-HHMM-<slug>/` (the local time it was created, then a short name): `plan.md` with a `status` (draft, approved, blocked, completed or cancelled; advisory, never an approval, and cook never changes it), `decisions.md`, one file per phase in `phases/`, a flat `reports/` folder of time-stamped reports with an append-only `step-log.md` (cook's helper saves each report, from a scratch copy in `drafts/`, and records the save order in `order.log`; a later re-entry reads in that order, and the time in a name is only a label), and `runs/<run-id>/` with each cook run's own data (input copies, candidates and the handoff). Folders in the earlier `plans/<topic>/` layout are left as they are; cook does not run from them and asks you instead. Nothing cook pinned (the plan, the phase files, `decisions.md`) is edited while a cook run is active, so a finding you choose to track locally during a run goes into `decisions.md` only once cook's commit step is over, and not after a stopped commit (it is then listed as pending). The default branch `portolan/<task>` is a convention, not a guarantee: cook refuses a branch or worktree that already exists, and asks when a slug matches more than one folder.

## Hooks

| Hook | What it does |
|---|---|
| session-start | Adds the lead rules at the configured session events (startup, resume, clear, compact). |
| subagent-start | Adds the worker rules to Portolan's own agents (`portolan:*`) only. |
| privacy-block | Asks before `Read`, or a `Grep` aimed at one file, touches a secret file, and before a `Grep` whose glob names a secret file (such as `**/.env`). Secret files include `.env` and `.env.local`, SSH private keys (`id_rsa`, `id_ed25519` and suffixed names such as `id_rsa_work`), `*.pem`/`*.key`/`*.p12`/`*.pfx`, `.netrc`, `.npmrc`, `.pypirc`, `.git-credentials`, `.pgpass`, `credentials.json` and `.aws/credentials`. |
| scout-block | Tells Claude when a `Grep` or `Glob` search goes into `node_modules`, `dist`, `.venv` and similar. A single-file `Read` is not flagged. It never blocks. |

Every hook has a 10-second timeout. If privacy-block stalls past it, Claude Code blocks the call (`onFailure: "block"`); the other hooks are simply skipped.

### Trust assumption

The hooks and the config gate below assume a trusted environment. A project's own settings (for example `.claude/settings.json`) can set `env` for hook processes, including `CLAUDE_CONFIG_DIR`, `PATH` and `NODE_OPTIONS`. A project you open can therefore point Portolan at a different `portolan.json` (and turn a hook off), run a different `node`, or load extra code into the hooks. Open only projects you trust; privacy-block is not a security boundary.

### Turning a hook off

Create `portolan.json` in your Claude config directory. That is `$CLAUDE_CONFIG_DIR/portolan.json` when `CLAUDE_CONFIG_DIR` is set to an absolute path (on Windows: a drive path such as `D:\cfg` or a UNC path), and `~/.claude/portolan.json` otherwise (an empty or relative `CLAUDE_CONFIG_DIR`, or a drive-less `\cfg` on Windows, is ignored):

    { "hooks": { "scout-block": false } }

Only an exact `false` turns a hook off. A missing or malformed file keeps every hook on. No project-level config override is consulted.

privacy-block checks this config before it reads its input: when it is turned off, it exits quietly even if the input is malformed. When it is on, malformed input (for example a `Read` call without a file path, or with an empty one) blocks the call.

### What privacy-block does and does not do

It is a confirmation step, not a security boundary (see the trust assumption above).

In short: privacy-block covers `Read` and `Grep` only. Bash and PowerShell commands, a directory-wide `Grep` without a protected literal glob, and `Edit` or `Write` are not covered by this plugin; Claude Code's normal permissions still apply to them. Shell coverage is deferred to v0.2.

- It returns "ask" in every permission mode. Whether Claude Code shows the prompt under `bypassPermissions` is not guaranteed by the docs.
- The prompt reason is generic and never repeats the path; the permission prompt already shows the target.
- Matching is lexical. A relative path is resolved against the session's working directory, and `.` and `..` are normalized, but the file system is not consulted: a renamed or symlinked secret file is not detected.
- Paths follow your OS's rules. On Windows, drive-less paths (`\x\.env`, `/x/.env`) and drive-relative paths (`C:x\.env`) are not resolved against a drive. Their `.` and `..` parts are normalized and the file name is checked, so a secret file name is still caught, but a rule that depends on the parent folder (such as `.aws\credentials`) may not be. On macOS and Linux a backslash is an ordinary file-name character.
- `*.pem` also matches public certificates, by design.
- `.env` templates are allowed: `.env.example`, `.env.sample`, `.env.template` and `.env.dist`, in any letter case.
- A `Grep` glob is checked only when its last part is a plain file name (`.env`, `**/.env`). A glob with a wildcard in its last part (`*.env`, `{.env,x}`) is not analysed, and a folder rule such as `.aws/credentials` does not apply to a glob.
- A `Grep` over a whole directory, or a `Grep` without a path, can still read a secret file unless its glob names one.
- Shell commands (Bash, PowerShell), MCP tools and file writes are not checked.

### What scout-block does not do

It is a lexical heuristic for `Grep` and `Glob` only, and its heads-up is for Claude; you may not see it.

- Folder names match in any letter case on Windows, and exactly on macOS and Linux (`Build/` is not flagged there).

- Patterns starting with `!` are exclusions and are skipped.
- Globs are not fully parsed: `{dist,src}/**` is not expanded.
- A search without an explicit path, run from a working directory that is already inside a heavy directory, is not detected.

## Development

    npm test          # unit and adapter tests (Node built-ins only)
    npm run check     # custom static checks
    claude plugin validate . --strict

`npm run check` checks that hook targets, `${CLAUDE_PLUGIN_ROOT}` paths and relative Markdown links (inline and reference-style) in the plugin's Markdown name existing files. Paths written only in inline code (backticks) or in HTML are not checked. It also reports a reference file that no core, agent, skill or other reference links; `references/skill-index.md` is the one deliberate exception, a lookup for maintainers that nothing loads.

Manual checks before a release: `docs/smoke-checklist.md`.

## License

MIT. See `LICENSE`.
