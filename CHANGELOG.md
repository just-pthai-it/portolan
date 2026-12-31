# Changelog

All notable changes to Portolan. Unreleased changes have one entry per pull request, newest first, named by what changed for you. Released versions live in monthly files under [docs/changelog/](docs/changelog/README.md); this file keeps only the unreleased changes and the index.

## [Unreleased]

### Drawings checked before you approve them (#41)

**Design**

- Changed: Before you see its pages, `/portolan:design` checks them in your installed Chrome or Edge for content that runs off the screen and cut text, from phone to wide size. A full design is also checked with text at 200% and with the Tab key. Claude corrects what it finds, and names what stays, with the reason, when it asks for your approval. Nothing to install; without such a browser, Claude says that nobody has looked.
- Changed: After each approval Claude suggests a commit before it draws the next change, so that each approved version can be committed on its own.
- Fixed: Icons and other pictures that Claude made could be cropped without anybody noticing. It now looks at each one.

**Spec**

- Fixed: A changed spec could be marked as approved after you only said yes to a sketch in the chat. Claude now asks for that approval in a dialog.

### One question for commits and push (#40)

- Changed: Ask for several commits, a push and a pull request at once, and `git` asks once for all of them: the question shows each commit with its files and message, and where it goes. A single commit takes one question instead of two. All checks still run in between, and Claude stops when something is no longer as shown.

### Plans that say where they come from (#39)

- Changed: A plan names every spec, design and document it was made from with a full address and the version read: a file by its repository (such as `github.com/owner/name`, or the folder's name when there is no safe address), its path and its commit; a page by its URL and the version or date it shows, or the day it was read, or as not opened.
- Fixed: A design that is only a link, such as a Figma page, could stop cook. The plan now keeps the link as a reference, and holds in words what the build needs from it.

## Released months

- [December 2026](docs/changelog/2026-12.md): 0.1.1, 0.1.0
