---
name: docs
description: Write or update documentation (README, user or API docs, changelog, code comments), check whether existing docs are still right, or with init create a starting doc set. Use when a change alters behavior, setup, configuration or an interface that readers rely on, and before reading the docs when the owner asks in plain words, in any language, such as "is the README still right?", "review the README", "check our docs", "document ..." or "set up project docs". Not for requirements (spec), reviewing a change (code-review) or a question about what the code does.
argument-hint: "[init | what changed, or the doc to update or check]"
---

# Docs

Purpose: documentation that says what the code really does, in the place the repository's readers look, reviewed together with the change it describes.

## Principles

- Write for the reader: what changed for them and what, if anything, they must do. Not how the work went.
- Follow the repository's conventions: where docs live, their format and tone, how changelog entries are written. Never impose a structure it does not use, such as an `[Unreleased]` section (the one exception is `init` starting a changelog where none exists).
- Describe only what the change does. Never invent behavior, options, endpoints, limits or guarantees; a gap is a question for the owner (a worker puts it in its report). So is a doc that contradicts the code when nothing shows which is right: show both, because it may be a bug in the code.
- Keep secrets, local paths, private names, internal reports and transcripts out of documentation. The same goes for a security weakness that is not fixed: tell the owner instead, and describe it only when they ask for that knowing who can read it. A limitation the project already documents stays.
- Update what the change makes wrong, not only what it adds; remove text that no longer holds. Find the affected docs by searching for what changed (names, flags, paths, commands); edit those inside your scope, and list other affected docs in your report without editing them.
- Check that every identifier, path, command and link a doc names exists.
- A spec (`docs/specs/`, or where the project keeps its specs) says what must be built, not what is: only the `spec` skill changes it. Report a difference; do not edit it.

## Inside a cook run

The documentation a change needs is part of the plan's scope and travels with the candidate. The builder writes it in the worktree under its brief's rules, and the reviewer checks it in the same review round, against the code and the acceptance criteria. There is no separate docs gate. Once cook has finished, a docs change on its branch is ordinary work ("Standalone").

## Standalone

The lead edits documentation in the checkout the owner is working in, inside the agreed scope, and commits nothing; committing goes through the `git` skill with the owner's yes. Documentation for a change that goes to review is reviewed with that change.

## Check

When the owner asks whether docs are still right (all of them, one file or one topic), the lead reports first and edits nothing yet; never as part of a cook run.

- Compare what they say with the code, configuration and manifests. For a large set, use `scout` as in "Init". Run nothing the docs describe, except the link checker below. A dated record, such as a changelog entry or an old plan, is not wrong for being old.
- For links, use the project's own checker if it is installed. Read its script first, with the project files it runs, pre and post steps included; run it in a later call, and only when nothing in it writes, installs or downloads a tool. Otherwise name it and ask. When none has run, check local links yourself and list external ones as not checked.
- List each problem: where the doc says what, what the code shows (file and line), and the correction you suggest or, where nothing shows which is right, both sides as a question. Name what you did not check.
- The owner picks; edit only that, as in "Standalone".

## Init

`/portolan:docs init` gives a repository a starting doc set, built only from what the repository shows. The lead runs it as in "Standalone"; it is never part of a cook run.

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

Report each file created, each file present and left alone, each doc left out with the existing file that covers it, and the open questions.

## Report

List each file changed with one line on what it now says, anything you could not confirm from the code, and the questions for the owner (or "none").
