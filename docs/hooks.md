# Hooks in detail

What each hook does, what a project you open can change, and what privacy-block and scout-block miss. For the short version, see the [README](../README.md).

## The four hooks

| Hook | Default | What it does |
|---|---|---|
| session-start | on | Adds the lead rules at the configured session events (startup, resume, clear, compact). |
| subagent-start | on | Adds the worker rules to Portolan's own agents (`portolan:*`) only. |
| privacy-block | off | Asks before `Read`, or a `Grep` aimed at one file, touches a secret file, and before a `Grep` whose glob names a secret file (such as `**/.env`). Secret files include `.env` and `.env.local`, SSH private keys (`id_rsa`, `id_ed25519` and suffixed names such as `id_rsa_work`), `*.pem`/`*.key`/`*.p12`/`*.pfx`, `.netrc`, `.npmrc`, `.pypirc`, `.git-credentials`, `.pgpass`, `credentials.json` and `.aws/credentials`. |
| scout-block | on | Tells Claude when a `Grep` or `Glob` search goes into `node_modules`, `dist`, `.venv` and similar. A single-file `Read` is not flagged. It never blocks. |

Feedback mode is a switch too, not a hook; it is off by default. When it is on, session-start and subagent-start add a short text to their rules, so that Claude and Portolan's agents tell you when they notice that Portolan's workflow was not followed, or that one of its rules is unclear, contradicts another or is not needed. They report only what they notice, so a missing report does not mean that every rule was followed. Claude notes each case in `.portolan/feedback.md`. That file may name screens or features of your project, so read it before you pass it on.

Every hook has a 10-second timeout. If privacy-block stalls past it, Claude Code blocks the call, on or off (`onFailure: "block"`); the other hooks are simply skipped.

## Trust assumption

The hooks assume a trusted environment. A project's own settings (for example `.claude/settings.json`) can set `env` for hook processes:

- **`PATH` and `NODE_OPTIONS`.** A project you open can run a different `node`, or load extra code into the hooks.
- **A switch you never saved.** The project can turn session-start, subagent-start or scout-block off, or privacy-block or feedback mode on. A choice you saved wins, so a project cannot use the switch variable to turn off a privacy-block you turned on. Saving the options dialog once stores all five switches, also those you left as they were.

Open only projects you trust; privacy-block is not a security boundary.

## Turning a hook on or off

Each hook, and feedback mode, has a switch in the plugin's options, and the defaults above apply until you change one. So you can ignore the note "5 userConfig options not yet set" that an install from the shell prints. To open the options, type in a session:

    /plugin configure portolan

Change a value with the left and right arrow keys, then choose Save. The same switches are rows in `/config`; search for `portolan`. Claude Code saves your choice in your user settings, for all your projects. It takes effect the next time that hook runs, without a restart; for session-start, and for feedback mode in the main session, that is the next start, `/clear` or compaction.

privacy-block checks its switch before it reads its input: while it is off, it exits quietly even if the input is malformed. While it is on, malformed input (for example a `Read` call without a file path, or with an empty one) blocks the call.

## What privacy-block does and does not do

It is a confirmation step, not a security boundary (see the trust assumption above).

In short: privacy-block covers `Read` and `Grep` only. Bash and PowerShell commands, a directory-wide `Grep` without a protected literal glob, and `Edit` or `Write` are not covered by this plugin; Claude Code's normal permissions still apply to them. Shell coverage is deferred to v0.2.

- When on, it returns "ask" in every permission mode. Whether Claude Code shows the prompt under `bypassPermissions` is not guaranteed by the docs.
- The prompt reason is generic and never repeats the path; the permission prompt already shows the target.
- Matching is lexical. A relative path is resolved against the session's working directory, and `.` and `..` are normalized, but the file system is not consulted: a renamed or symlinked secret file is not detected.
- Paths follow your OS's rules. On Windows, drive-less paths (`\x\.env`, `/x/.env`) and drive-relative paths (`C:x\.env`) are not resolved against a drive. Their `.` and `..` parts are normalized and the file name is checked, so a secret file name is still caught, but a rule that depends on the parent folder (such as `.aws\credentials`) may not be. On macOS and Linux a backslash is an ordinary file-name character.
- `*.pem` also matches public certificates, by design.
- `.env` templates are allowed: `.env.example`, `.env.sample`, `.env.template` and `.env.dist`, in any letter case.
- A `Grep` glob is checked only when its last part is a plain file name (`.env`, `**/.env`). A glob with a wildcard in its last part (`*.env`, `{.env,x}`) is not analysed, and a folder rule such as `.aws/credentials` does not apply to a glob.
- A `Grep` over a whole directory, or a `Grep` without a path, can still read a secret file unless its glob names one.
- Shell commands (Bash, PowerShell), MCP tools and file writes are not checked.

## What scout-block does not do

It is a lexical heuristic for `Grep` and `Glob` only, and its heads-up is for Claude; you may not see it.

- Folder names match in any letter case on Windows, and exactly on macOS and Linux (`Build/` is not flagged there).
- Patterns starting with `!` are exclusions and are skipped.
- Globs are not fully parsed: `{dist,src}/**` is not expanded.
- A search without an explicit path, run from a working directory that is already inside a heavy directory, is not detected.
