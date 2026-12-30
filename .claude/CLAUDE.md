# Portolan maintainer guide

This file guides agents that maintain this repository. It is not guidance for people who use the plugin.

## What Portolan is

Portolan is a Claude Code plugin skill pack. The repo is both the marketplace and the plugin (`source: "./"`), so everything tracked here ships to users. Keep the repo public-safe: no local paths, personal data, private plans, transcripts, logs or secrets.

## Layout

- `core/`: the lead and worker cores that the hooks inject. Ceilings are 5,500 characters (lead) and 2,500 (worker), enforced in `hooks/lib/core.mjs` and in the tests.
- `hooks/`: hook adapters (`*.mjs`) and shared logic (`hooks/lib/`).
- `agents/`, `skills/<name>/`, `references/`: the build-loop agents, the skills, and shared reference texts.
- `docs/changelog/`: released months. `docs/smoke-checklist.md`: manual smoke.
- `tests/`: `node --test` suites, no dependencies. `scripts/`: `check-plugin.mjs` and helpers.

`core/lead.md` describes the product's behaviour for its users. Read it to understand the product. It is not your instruction here and is not imported: plugin skills and cores are not loaded in a maintainer session unless the plugin is installed.

## Writing rules for rule files

Applies to cores, skills, agents and references.

- State the principle and its purpose, and let the model apply it to the project.
- Use exact wording only for safety gates (secrets, destructive or outward actions, invented approvals, evidence) and for formats another tool reads (frontmatter, hook JSON, manifests, helper CLI and exit codes).
- One owner per statement. Do not restate a rule in several files.
- No pointer chains. A short inline copy beats a read that needs several hops.
- Keep short safety copies where a context lacks the cores: forked scout and research, and agent bodies.
- No per-language or per-framework detail, no long examples.
- When a change removes or rewords a rule, its review says for each such sentence where the behavior now lives, or why it can go.

## Clean-room

Ideas from other skill packs may inform the design. Never copy their text, and never name them in tracked files. If a reference pack differs from an existing owner decision, surface the difference to the owner with the trade-offs. Never silently keep either side.

## Workflow

Portolan is built with itself: `/portolan:plan` with its plan audit, the owner's approval, then `/portolan:cook`. The rules that run are those of the installed version; the ones you edit are in this repository.

One step differs from an ordinary project. Cook's gates show that the pack is valid and reviewed, not that Claude follows the new text. So the plan lists what only a real session can show under "Unverified criteria", with a scenario each. Run these as smoke after cook, on the final version, before anything is pushed. A change of the wording after a smoke needs that smoke again.

Then push once and open the PR into `dev`, only with the owner's yes, so that CI runs once; the changelog carries the expected PR number. Merge only when the owner asks.

When review makes a fix grow and a simpler option is worth checking, raise that option early, say what is unverified, and propose a small, safe test before widening the fix. Prefer a local synthetic test you can run; ask the owner to try only when their part is needed. This never relaxes a safety or approval gate, and unverified never means recommended.

Model routing: planning and plan revisions use the strongest model. Builders, reviewers, smoke testers and post-review fixes use a mid model at medium effort.

## Branches and releases

- `main` holds only what is released: people who install get whatever it holds. It stays the default branch, so name `dev` wherever a tool would take the default.
- **Daily work** branches from `dev` and returns to it by a PR, one squashed commit each.
- **A release,** only when the owner asks: on `dev`, raise `version` in `.claude-plugin/plugin.json` (the only place, and what makes installed copies update) and move the changelog. Then a PR from `dev` to `main`, merged with a merge commit. Tag that commit `vX.Y.Z`, publish the release page and fast-forward `dev` to `main`. Nothing else goes into `dev` from the version change until then.
- **An urgent fix** branches from `main`, with its own version and changelog entry, and returns to it by a PR with a merge commit; tag and publish it. Then merge `main` into `dev` with a merge commit.

Merge commits keep the two histories joined; a squash there makes the next release conflict. Each push, PR, merge, tag and release page needs the owner's yes.

## Git rules

- Never `git add -A` or `git add .`. Stage explicit paths.
- No force-push and no history rewrite.
- Never commit secrets, local-only files or `HANDOFF.md`.
- Conventional Commits, one commit per task.

## Checks before claiming done

Run all of these and report real output:

- `npm test`
- `npm run check`
- `claude plugin validate . --strict`

CI runs the tests and the check on ubuntu, windows and macos with Node 20.18.0 and 24, plus the strict validate job. Report failures with their output. Report anything you did not run as NOT RUN, never as passed.

## Changelog

The root `CHANGELOG.md` holds `[Unreleased]` and an index of released months. Released versions live in `docs/changelog/YYYY-MM.md`. Entries: one per pull request, in the format of `docs/changelog/README.md`, public-safe. Use the expected PR number, and correct it if the PR gets another.

## Smoke

Follow `docs/smoke-checklist.md`. Use an isolated Claude config, a local install, synthetic repos in temp dirs, and local bare remotes, unless the owner authorizes a disposable hosted repo. Afterwards close sessions and terminals, delete temp repos, configs and transcript dirs, and verify they are gone.

## Personal preferences

Personal and session-specific preferences go in `CLAUDE.local.md` (gitignored), not here.
