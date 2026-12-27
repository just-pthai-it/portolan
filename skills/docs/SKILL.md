---
name: docs
description: Write or update the documentation a change needs, such as the README, user or API docs, configuration notes, changelog entries and code comments, following the repository's own conventions; with init, create a starting set of project docs from what the repository shows. Use when a change alters behavior, setup, configuration or an interface that users or maintainers rely on, or when the owner asks for documentation or a doc set.
argument-hint: "[init | what changed, or the doc to update]"
---

# Docs

Purpose: documentation that says what the code really does, in the place the repository's readers look, reviewed together with the change it describes.

## Principles

- Write for the reader: what changed for them and what, if anything, they must do. Not how the work went.
- Follow the repository's conventions: where docs live, their format and tone, how changelog entries are written. Never impose a structure it does not use, such as an `[Unreleased]` section (the one exception is `init` starting a changelog where none exists).
- Describe only what the change does. Never invent behavior, options, endpoints, limits or guarantees; a gap is a question for the owner (a worker puts it in its report).
- Keep secrets, local paths, private names, internal reports and transcripts out of documentation. The same goes for a security weakness that is not fixed: tell the owner instead, and describe it only when they ask for that knowing who can read it. A limitation the project already documents stays.
- Update what the change makes wrong, not only what it adds; remove text that no longer holds. Find the affected docs by searching for what changed (names, flags, paths, commands); edit those inside your scope, and list other affected docs in your report without editing them.
- Check that every identifier, path, command and link a doc names exists.

## Inside a cook run

The documentation a change needs is part of the plan's scope and travels with the candidate. The builder writes it in the worktree under its brief's rules, and the reviewer checks it in the same review round, against the code and the acceptance criteria. There is no separate docs gate. Once cook has finished, a docs change on its branch is ordinary work ("Standalone").

## Standalone

The lead edits documentation in the checkout the owner is working in, inside the agreed scope, and commits nothing; committing goes through the `git` skill with the owner's yes. Documentation for a change that goes to review is reviewed with that change.

## Init

`/portolan:docs init` gives a repository a starting doc set, built only from what the repository shows. The lead runs it standalone in the checkout the owner is working in; it is never part of a cook run.

The set, under `docs/`:

- `project-overview-pdr.md`: purpose, users and requirements, as far as the repository states them.
- `codebase-summary.md`: layout, entry points and main modules.
- `code-standards.md`: the conventions the code already follows.
- `system-architecture.md`: the components and how they connect.
- `deployment-guide.md`: how it is built, configured and shipped.
- `project-roadmap.md`: planned work, as written down somewhere in the repository.
- `project-changelog.md`: only when the repository has no changelog at all; it starts with an empty unreleased section.

Principles:

- Follow an existing convention first: a docs folder with other names, decision records, a changelog, an architecture note. Where an existing file covers the same purpose as a doc in the set (such as `CHANGELOG.md` for `project-changelog.md`, or `docs/architecture.md` for `system-architecture.md`), skip that doc without asking and report which existing file covers it. Ask the owner only when it is unclear whether a file covers a doc, or when the convention conflicts with the set.
- Create only missing files. Never overwrite or edit an existing doc here; list it as present.
- Write only facts observed in the code, configuration, manifests, CI and existing docs, each traceable to a path. Never invent goals, users, requirements, dates, environments or roadmap items: what the repository does not show goes under "Open questions" in that doc. An overview or roadmap that is mostly open questions is a correct result.
- Gather the facts with the `scout` skill, one question per area, rather than reading the whole repository yourself.
- No framework-specific sections and no splitting by size.
- Run nothing the docs describe to confirm a fact (no build, install or deploy), and publish nothing.
- Copy no secret or private path from what you read; describe the fact without it.
- Never write through a symlink or into a path that is not a regular file; report it instead.
- Commit nothing; committing goes through the `git` skill with the owner's yes.

Report each file created, each file present and left alone, each doc left out with the existing file that covers it, and the open questions.

## Report

List each file changed with one line on what it now says, anything you could not confirm from the code, and the questions for the owner (or "none").
