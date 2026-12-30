# Changelog

All notable changes to Portolan. Unreleased changes have one entry per pull request, newest first, named by what changed for you. Released versions live in monthly files under [docs/changelog/](docs/changelog/README.md); this file keeps only the unreleased changes and the index.

## [Unreleased]

### Clearer reports from cook (#37)

- Changed: Cook's reports are in the language you write in, labels included. The end report also names what the plan lists as unverified, so that next to a PASS you see what is left to try yourself.
- Fixed: On Windows, when another program kept a worktree's folder from being deleted and only the empty folder was left, removing it again asked you to discard uncommitted work. It no longer does.

### One drawing for web and phone (#36)

- Changed: `/portolan:design` draws a web app that also works on phones once, with responsive pages. The start page shows every screen at phone and at wide size, side by side. If it is not clear, Claude asks whether you mean that or a mobile app of its own.
- Changed: Only an app of its own gets its own folder: `web/` and `mobile/` when you know both from the start, or a subfolder such as `docs/design/mobile/` when it comes later. The first drawing does not move, and the second takes its screen names and texts and, in a full design, its colours and fonts.
- Changed: The style sheet, script, pictures and fonts of a new drawing stand in its `assets/` folder. Drawings you already have keep their layout unless you ask.
- Changed: `looks.html` is deleted once you have picked a look. Commit it before you choose if you want to keep the others.

### Room to talk before you choose (#35)

- Changed: When you close a dialog, Claude stops and asks in text what is unclear. It talks with you in text and opens a new dialog only when you are ready to choose. A clear answer in your own words is enough.
- Changed: When you answer only some of the questions in a dialog, Claude finishes only the work that needs none of the open ones, then asks about those in text. It starts nothing for them on its own, not even a trial.
- Changed: Every question and approval card, cook's included, is wholly in the language you write in.

### Specs that are easier to read and to keep (#34)

- Added: Say that a version of the spec is finished, and Claude keeps a copy of the approved files in `archive/<version>/` next to the spec. The current spec stays where it is.
- Added: A Mermaid diagram below a flow with many branches, states or roles.
- Changed: Every new spec has its parts in the same order and its use cases in one shape. A spec you already have keeps its order and its use cases, and new ones get the shape; ask, and Claude converts the whole spec. If your project has its own template, Claude uses that, and adds other branches, failures and acceptance criteria where it has no place for them.

## Released months

- [December 2026](docs/changelog/2026-12.md): 0.1.0
