# Portolan

Portolan is a plugin for Claude Code that makes it work like a careful team: plan before building, stop when something is missing, prove every claim with fresh output, have someone else review the work, and leave the decisions to you.

You pick the path. For a bigger change, you approve a plan and Portolan builds it step by step, with tests and an independent review. For a small one, just ask Claude directly: the separate test and review steps are then not required, and Claude says what it checked and what it did not.

**What is new:** see the [changelog](CHANGELOG.md).

## Before you install

- **Claude Code 2.1.295 or later.** With an older version, a privacy-block that cannot run, crashes or times out lets the read go ahead instead of blocking it. Validated with 2.1.358 on Windows, which is not a compatibility promise; on macOS and Linux only the automated tests run.
- **Node.js 20.18.0 or later on your PATH.** On Windows this must be a real `node.exe`, not a `.cmd` shim. Node 20 is past its end of life, so use a maintained LTS release if you can (tested with 20.18.0 and 24).
- **Without Node, Claude Code blocks every `Read` and `Grep` call while the plugin is enabled, even if you never turned privacy-block on.** That hook needs Node to find out whether it is on, and it is set to block when it cannot run. The other hooks are simply skipped, so Portolan's rules are missing too. Install Node, or disable the plugin.
- **Use it on projects you trust.** A project's own settings can change how hooks run ([details](docs/hooks.md#trust-assumption)).

## Install

Inside Claude Code:

    /plugin marketplace add just-pthai-it/portolan
    /plugin install portolan@portolan

It asks where to install; the default (for you, in all your projects) is fine. Or from a shell:

    claude plugin marketplace add just-pthai-it/portolan
    claude plugin install portolan@portolan

The shell install notes "5 userConfig options not yet set". You can ignore it: every option has a default. After installing, start a new session, so that Portolan's rules load.

Then add this line to your project's `.gitignore`, or ask Claude to. It covers Portolan's local working files: plans and reports, cook's worktrees and your notes. Without it, `git add .` picks those up, raw run data and saved security notes included. Portolan never writes a `.gitignore` on its own, and works the same without it.

    /.portolan/

If you want to commit your task folders, with their plans, decisions and reports, use these four lines instead. The last two keep out the raw data of each run, which nobody has checked for secrets, and scratch files.

    /.portolan/*
    !/.portolan/tasks/
    /.portolan/tasks/*/runs/
    /.portolan/tasks/*/drafts/

Reports and the step log can hold paths of your machine, so look at them before you publish them.

**Permission prompts.** In auto mode, where a terminal session normally starts, Claude Code decides most permission requests itself. In manual mode, it also asks before Claude reads Portolan's own files, which lie outside your project (you can allow that folder for the session), and each time Portolan runs its helper script. With `claude -p`, which normally starts in manual mode, nobody can answer: cook stops at the latest at its setup card, and `/portolan:research` gets no web access unless your settings allow `WebSearch` and `WebFetch`.

To update, open `/plugin` and choose **Update now**, or run `claude plugin update portolan@portolan` in a shell and then `/reload-plugins` in an open session, or restart it. Auto-update for third-party marketplaces is off by default.

## Quick start

Say you want to export orders as CSV. You need a git repository with at least one commit: cook builds from your last commit, not from uncommitted edits.

1. **Work out what you want.** Type `/portolan:brainstorm export orders as CSV`. Claude asks one question at a time and writes down what you decide. Skip this when you already know.
2. **Get a plan.** After step 1, type the `/portolan:plan` command that Claude suggests; if you skipped it, type `/portolan:plan order-export`. Claude asks what is still open, then writes a plan in phases into a folder such as `.portolan/tasks/261226-1430-order-export/`. Read it, ask for changes, and say that you approve it.
3. **Build it.** Type `/portolan:cook` with that folder's name, here `/portolan:cook 261226-1430-order-export`. A dialog shows the branch, the phases and the setup commands; nothing is created before your yes. Then, in one separate git worktree, each phase is built, checked, reviewed by an agent that did not write it, and committed to a local branch. The last commit comes only after the whole change is tested and reviewed. On the way, Claude Code may ask for permission to run commands, and cook stops for you when it needs a decision, for example on a security finding.
4. **Read the report.** It says PASS, PARTIAL (something could not run or was not built) or FAIL, with the evidence, and names the branch and the folder with the code, so you can try it there. Your own checkout stays on its branch.
5. **Publish it.** Once cook has made its last commit, the branch is an ordinary one: change something in that folder first if you like, and ask for a commit. Then say "push the cook branch and open a pull request". Claude asks for your yes before each step. The pull request needs the `gh` CLI, signed in. Later, say "merge the pull request" and "clean up the cook worktree".

Even a small build takes a while, because several agents build, check and review it. For a tiny change, just ask Claude.

If a run stops, type the same `/portolan:cook` command again: it goes on after the last commit.

## Which one to use

| You want to | Use |
|---|---|
| change something small | just ask Claude, or `/portolan:build` |
| find the cause of a bug | `/portolan:debug` |
| build something with several steps | `/portolan:plan`, then `/portolan:cook` |
| clear up a vague idea, or how to build something | `/portolan:brainstorm` |
| turn an analyst's documents, or your answers, into one requirements document | `/portolan:spec` |
| have a spec checked for contradictions and gaps | say "review this spec", or `/portolan:spec review` |
| see the screens before anything is built | `/portolan:design` |
| understand part of the code | `/portolan:scout` |
| get a second opinion on a change | `/portolan:code-review` |
| deal with comments on a pull request | say "look at the comments on pull request 12", or `/portolan:fix 12` |
| bring a new `main` into your branch | say "update this branch from main" |
| remember something for later | say "record this bug", or `/portolan:note` |

Only `cook` has to be typed by you. Claude can also start the others when they fit what you ask, and saves a note only when you ask for it.

## All skills

| Skill | What it does |
|---|---|
| `/portolan:brainstorm` | Works out with you what to build and, where a choice matters, how, one question at a time. |
| `/portolan:spec` | Writes one requirements document (spec) into `docs/specs/` from an analyst's documents, your answers or existing code, asks you about gaps and contradictions, and updates it when an original changes. On request, an independent agent reviews the spec; what it finds goes into the spec's open questions, and you decide. |
| `/portolan:design` | Draws the screens as linked HTML pages in `docs/design/`, as a grey wireframe or with the full look. For a new app you first pick one of a few looks. Checks the pages in your installed Chrome or Edge before you see them. You say what to change, and approve by screen. |
| `/portolan:plan` | Asks you what is open, then writes a plan in phases. For several features at once it first asks how to split them, so that you can read each plan in a few minutes. When it asks for your approval, you can have an independent agent audit the plan first. |
| `/portolan:cook` | Builds an approved plan phase by phase in a worktree, with checks, reviews and local commits. |
| `/portolan:build` | Makes a small, clear change directly, with its tests, and says what was checked and what was not. |
| `/portolan:scout` | Maps the code for one question, read-only. |
| `/portolan:research` | Looks things up on the web and in documentation, first for the version your project uses; every material claim has a source and a date, and queries carry no private names or paths. |
| `/portolan:test` | Runs the required checks: PASS, FAIL or NOT RUN, with the output. |
| `/portolan:code-review` | Has `portolan:code-reviewer`, which can only read files, review your branch, your uncommitted work, a pull request or one commit. Fixes nothing until you say so. |
| `/portolan:fix` | Fixes listed failures and findings, and nothing else. Has the comments on a pull request checked first, and fixes the ones you pick. |
| `/portolan:debug` | Finds the root cause from evidence before code is changed. Fixes only a confirmed cause, and names other places with the same mistake. |
| `/portolan:git` | Commits, pushes, opens or merges a pull request, answers its comments, updates a branch from `main`, cleans up a cook worktree, or cuts a release, each step on your yes. |
| `/portolan:docs` | Updates the documentation a change needs. Ask "is the README still right?" and it lists what is wrong, then corrects what you pick. `/portolan:docs init` creates a starting set under `docs/` and never overwrites a file. |
| `/portolan:note` | Saves a note, an issue or a security item on this machine, lists what is open, and marks an item done when you say so. |

## What Portolan does not do on its own

- **It asks first.** Commits outside cook, pushes, pull requests, replies to comments, merges, cleanup and releases each wait for your yes. Your yes at the start of a cook run covers what its dialog lists, such as the worktree, the setup commands and that run's local commits, never a push or a merge. Closing a dialog is not a yes: the question stays open.
- **It never force-pushes, skips commit hooks or rewrites your branches on its own.** Only when you ask can cook drop its own unpushed commits, or Claude rebase an unpushed branch onto a new `main`. The old commits stay under another branch name.
- **It does not hide a failure.** A check that already failed or could not run before the work, and that the plan neither needs nor is meant to fix, does not hold back cook's commit, but it stays FAIL or NOT RUN in the report.

These are instructions that Claude follows, not a sandbox. Good to know:

- Claude and Portolan's agents are told not to read files that hold secrets, such as `.env`, beyond the names of their variables, unless you allow it. For a prompt when `Read` or `Grep` targets such a file by name, turn on privacy-block below; it has gaps.
- `/portolan:git` stops when a remote URL holds a password. It does not notice a token inside a plain path or used as the SSH user name.
- Plans, reports and notes are plain text files under `.portolan/`, not encrypted. What you do not commit exists only there: deleting that folder loses it.

[Cook in detail](docs/cook.md) covers the checks and their limits, what happens when a run stops, the files in a task folder, the agents and their models, and more on the other skills.

## Hooks

| Hook | Default | What it does |
|---|---|---|
| session-start | on | Gives Claude Portolan's working rules when a session starts. |
| subagent-start | on | Gives Portolan's own agents their rules. |
| scout-block | on | Tells Claude when a search goes into a heavy folder such as `node_modules`. It never blocks. |
| privacy-block | off | Asks you before Claude uses `Read` or `Grep` on a file that looks secret by its name, such as `.env` or a private key. |

**Feedback mode** is one more switch, off by default, not a hook: Claude and Portolan's agents tell you when they notice that Portolan's workflow was not followed, or that one of its rules is unclear, contradicts another or is not needed, and note it in `.portolan/feedback.md`. It comes with the rules of session-start and subagent-start, so it needs them on.

To change a switch, type `/plugin configure portolan` in a session, or search for `portolan` in `/config`. It applies to all your projects.

- **Turning off session-start or subagent-start** removes the rules they carry. The skills still work, but Claude or its agents then lack the common rules on evidence, approvals and secrets.
- **privacy-block is a confirmation step, not a security boundary.** Shell commands, file writes and most searches over a whole folder are not covered.

[Hooks in detail](docs/hooks.md) lists the files it recognizes, what it misses, and what a project you open can change.

## Development

    npm test          # unit and adapter tests (Node built-ins only)
    npm run check     # custom static checks
    claude plugin validate . --strict

`npm run check` checks that hook targets, `${CLAUDE_PLUGIN_ROOT}` paths and relative Markdown links in the plugin's Markdown name existing files, but not paths written only in backticks or in HTML. It also reports a reference file that nothing links; `references/skill-index.md` is the one deliberate exception.

Manual checks before a release: `docs/smoke-checklist.md`.

## License

MIT. See `LICENSE`.
