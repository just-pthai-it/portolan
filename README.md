# Portolan

Portolan is a skill pack for coding agents, installed as a Claude Code plugin. It guides the agent to plan before building, stop when an input is missing, verify every claim with fresh evidence, get an independent review, and leave decisions to the owner.

## Status

This is slice 1 of v0.1. It ships hooks only: the four hooks below and the lead and worker rules they inject. Portolan's skills and agents (`portolan:planner`, `portolan:builder` and the rest) arrive in later slices. Until then, the lead rules tell Claude to say when a Portolan worker or skill is not installed and to do the work inline instead of silently substituting another agent. v0.1 is released when all slices have landed.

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

Manual checks before a release: `docs/smoke-checklist.md`.

## License

MIT. See `LICENSE`.
