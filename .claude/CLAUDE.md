# Portolan maintainer guide

This file guides agents that maintain this repository. It is not guidance for people who use the plugin.

## What Portolan is

Portolan is a Claude Code plugin skill pack. The repo is both the marketplace and the plugin (`source: "./"`), so everything tracked here ships to users. Keep the repo public-safe: no local paths, personal data, private plans, transcripts, logs or secrets.

## Layout

- `core/`: the lead and worker cores that the hooks inject. Ceilings are 5,000 characters (lead) and 2,500 (worker), enforced in `hooks/lib/core.mjs` and in the tests.
- `hooks/`: hook adapters (`*.mjs`) and shared logic (`hooks/lib/`).
- `agents/`, `skills/<name>/`, `references/`: the build-loop agents, the skills, and shared reference texts.
- `docs/decisions/`: architecture decisions, the source of truth.
- `docs/plans/`: per-PR plans. `docs/changelog/`: released months. `docs/smoke-checklist.md`: manual smoke.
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

Brainstorm, then plan (written by a strong model and reviewed independently), then owner approval, then one builder per task, each followed by a spec review and a quality review, with one commit per task. Then a review of the whole branch, fixes, and manual smoke with cleanup, all before anything is pushed. Then push once and open the PR, only with the owner's yes, so that CI runs once; the changelog carries the expected PR number. Merge only when the owner asks. Release only when the owner asks.

When review makes a fix grow and a simpler option is worth checking, raise that option early, say what is unverified, and propose a small, safe test before widening the fix. Prefer a local synthetic test you can run; ask the owner to try only when their part is needed. This never relaxes a safety or approval gate, and unverified never means recommended.

Model routing: planning and plan revisions use the strongest model. Builders, reviewers, smoke testers and post-review fixes use a mid model at medium effort.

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

The root `CHANGELOG.md` holds `[Unreleased]` and an index of released months. Released versions live in `docs/changelog/YYYY-MM.md`. Entries use `### Added|Changed|Fixed|Removed (<theme>; #PR)`, one per theme, public-safe. Use the expected PR number, and correct it if the PR gets another. Details are in `docs/changelog/README.md`.

## Smoke

Follow `docs/smoke-checklist.md`. Use an isolated Claude config, a local install, synthetic repos in temp dirs, and local bare remotes, unless the owner authorizes a disposable hosted repo. Afterwards close sessions and terminals, delete temp repos, configs and transcript dirs, and verify they are gone.

## Where decisions live

- `docs/decisions/`: architecture and owner decisions.
- `docs/plans/`: one plan per PR. Later fix commits may supersede blocks of a plan.
- `CHANGELOG.md`: what changed for users.

Personal and session-specific preferences go in `CLAUDE.local.md` (gitignored), not here.
