---
name: docs
description: Write or update the documentation a change needs, such as the README, user or API docs, configuration notes, changelog entries and code comments, following the repository's own conventions. Use when a change alters behavior, setup, configuration or an interface that users or maintainers rely on, or when the owner asks for documentation.
argument-hint: "[what changed, or the doc to update]"
---

# Docs

Purpose: documentation that says what the code really does, in the place the repository's readers look, reviewed together with the change it describes.

## Principles

- Write for the reader: what changed for them and what, if anything, they must do. Not how the work went.
- Follow the repository's conventions: where docs live, their format and tone, how changelog entries are written. Never impose a structure it does not use, such as an `[Unreleased]` section.
- Describe only what the change does. Never invent behavior, options, endpoints, limits or guarantees; a gap is a question for the owner (a worker puts it in its report).
- Keep secrets, local paths, private names, internal reports and transcripts out of documentation.
- Update what the change makes wrong, not only what it adds; remove text that no longer holds. Find the affected docs by searching for what changed (names, flags, paths, commands); edit those inside your scope, and list other affected docs in your report without editing them.
- Check that every identifier, path, command and link a doc names exists.

## Inside a cook run

The documentation a change needs is part of the plan's scope and travels with the candidate. The builder writes it in the worktree under its brief's rules, and the reviewer checks it in the same review round, against the code and the acceptance criteria. There is no separate docs gate. A docs change after a PASS is a new candidate: cook builds it again and runs the affected gates.

## Standalone

The lead edits documentation in the checkout the owner is working in, inside the agreed scope, and commits nothing; committing goes through the `git` skill with the owner's yes. Documentation for a change that is not yet reviewed is reviewed with that change.

## Report

List each file changed with one line on what it now says, anything you could not confirm from the code, and the questions for the owner (or "none").
