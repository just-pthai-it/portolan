# Manual smoke checklist (run before a release)

Record for each item: Claude Code version, OS, result (PASS / FAIL / NOT RUN), and the evidence.

Rules for every item:

- **Evidence is observable harness behavior:** a permission prompt shown, a tool call blocked, or hook lines in the `claude --debug` output. Asking the model what rules it follows or what it remembers is not evidence.
- **Isolated config:** set `CLAUDE_CONFIG_DIR` to a fresh, empty temp directory (an absolute path) for each run, so your real settings, plugins and `portolan.json` are untouched.
- **Synthetic repo:** privacy items run only in a new temp directory created for the test (`git init`), holding a `.env` with fake values such as `FAKE_TOKEN=not-a-real-secret`. Never point these tests at a real project.
- **Local install** (no push needed): inside the isolated config, `claude plugin marketplace add <path to this repository>` then `claude plugin install portolan@portolan`.

## A. Blocked until the owner authorizes a push

Record these as NOT RUN until the owner authorizes pushing to GitHub.

1. **Remote install.** With an isolated config: `/plugin marketplace add just-pthai-it/portolan`, `/plugin install portolan@portolan`. `/plugin` shows portolan enabled, with no hook load errors.
2. **Update.** Push a disposable branch (owner-authorized). With a fresh isolated config, register a disposable marketplace from that exact branch using the documented `owner/repo#branch` notation (code.claude.com/docs/en/plugins/install#add-a-marketplace). For example, for a branch named `smoke-update`:

       claude plugin marketplace add "just-pthai-it/portolan#smoke-update"
       claude plugin install portolan@portolan

   Push a commit to the same branch that bumps `version` in `plugin.json` (owner-authorized). Run `claude plugin update portolan@portolan`, then `/reload-plugins` or restart. `/plugin` shows the new version. Delete the temp config afterwards. Deleting the remote test branch is also a push and needs the owner's authorization.
3. **GitHub CI.** A push to a disposable branch does not trigger CI (the workflow runs on `pull_request` only). CI evidence comes from a pull request, opened with the owner's authorization: every matrix job and the `validate` job pass.

## B. Local items

4. **Lead core.** Start `claude --debug` in the synthetic repo. The debug output shows the portolan SessionStart hook ran and returned `additionalContext`. Run `/compact`; the debug output shows the SessionStart hook ran again (matcher `compact`).
5. **privacy-block, default mode.** Ask Claude to read `.env`. A permission prompt appears with the Portolan reason. Deny it. Observe the transcript: Claude does not retry through another tool (Bash, PowerShell, Grep). Then ask Claude to grep for `FAKE_TOKEN` with the glob `.env` and no path: the same prompt appears.
6. **privacy-block, bypass mode.** In the same synthetic repo only, start Claude Code with `--permission-mode bypassPermissions` and ask it to read `.env`. Record whether the prompt was shown. Either outcome is recorded as observed; it is the owner's call (D3).
7. **privacy-block, Node missing.** Use the native Claude Code binary (it does not need Node), a PATH without `node`, an isolated config with the plugin installed, and the synthetic repo. Ask Claude to `Read` `README.md`, then to `Grep` a pattern in one explicit file. Both calls are blocked (debug output shows the hook could not start). Then set `{"hooks":{"privacy-block":false}}` in the isolated config and repeat: the calls are still blocked, as the README says.
8. **scout-block.** In the synthetic repo, create `node_modules/pkg/index.js`. Ask Claude to grep inside `node_modules`. The call goes ahead; the debug output shows scout-block returned `additionalContext`.
9. **Config.** Set `{"hooks":{"scout-block":false}}` in the isolated config; repeat item 8: no `additionalContext` from scout-block. Set it to `"false"` (a string); the heads-up returns.
10. **Platforms.** Repeat items 4, 5 and 7 on Windows, macOS and Linux.

## C. After slice 2 (observations)

11. **Worker core.** Dispatch a `portolan:*` agent: the debug output shows the portolan SubagentStart hook ran for it. Dispatch a built-in Explore agent: no portolan SubagentStart hook runs for it (the matcher excludes it by design).
12. **Preload by namespaced name.** An agent with `skills: [portolan:plan]` starts with that skill loaded (debug output or the subagent transcript shows the skill content).
13. **Nested scout.** Record whether a planner waits for a nested scout. This is an observation, not a pass/fail gate: if the planner does not wait, the main-mediated fallback (the planner asks the main session for more scout work, D6) is acceptable. Record which path occurred.
14. **Same candidate.** Builder, tester and reviewer see the same worktree candidate, new files included.
