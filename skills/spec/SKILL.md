---
name: spec
description: Write or update the requirements document (spec) of an app or a feature, from an analyst's documents, the owner's answers or existing code. Use it first, before reading the documents, when the owner asks in plain words, in any language, such as "write a spec for ...", "make one spec from these documents", "write down what the app must do", "add ... to the spec", "the requirements changed, update the spec", "version 1 of the spec is finished" or "check the spec against the documents". Not for a vague idea (brainstorm), documentation of what the code does (docs) or how to build something (plan).
argument-hint: "[app or feature, documents or their addresses, or what changed]"
---

# Spec

The lead writes this with the owner, in the repository where the documents are kept. Purpose: one text that says what the product must do, for any repository that builds it.

It lives in `docs/specs/`, or where the project already keeps its specs. A small app is one file. A large one has `overview.md` (goal, scope, roles, features, screens, general needs) and one file per feature group (use cases, rules, data). `archive/` next to it holds closed versions: neither the current spec nor an original. Ask when it is unclear whether another file there is the spec or an original.

## Sources

- Every requirement names its source: the owner with the date, an original with the place in it, or the code. A point without one is an open question, or your suggestion, marked "(suggested, not confirmed)". Neither is a requirement. "None" is a point too: write it only when a source says so. A whole use case or list that you made up gets one mark at its head, and each line in it that has a source names it. Once confirmed, the mark becomes "(suggested, confirmed <date>)". Never name one source for a whole file. No secret or personal data from an original goes into the spec.
- Never edit an original or copy it into the repository. `sources.md`, next to the spec, lists each one, without any secret, also not inside a link:

```markdown
| Original | Address (path from this repository, or URL) | Version used |
|---|---|---|
| <name> | <address> | <commit, version or modified date; else "none, read <YYYY-MM-DD>"; or "not read"> |
```

- Any format: find a way to read it, converting only in a temporary folder outside the repository that you delete after, or ask the user for help. They set up access to a private address. Name what you could not read; never guess what it says.
- Of a large set, read first what cuts across it (roles, permissions, rules). Then take one feature group at a time, check it against that, and write it down before the next.
- Code but no documents: draft from what `scout` finds (one scout question per area). When code and spec disagree, ask which is wrong.
- "Business points" from the `decisions.md` of a build are a source without a row: show each against the spec, and take in what the owner confirms.

## Content

These parts, in this order, each under its own heading. Goal and scope, features and use cases are always there; leave out any other part that is not needed. An existing spec keeps its order, and its old use cases stay as they are; new ones have the shape below. Convert the whole spec to this order and shape only when the owner asks: no requirement changes, a line that is missing is a gap to ask about, and the file is a draft until the owner approves it again. A project's own template is used instead of this order and shape; where it has no place for other branches, failures or acceptance criteria, add them.

- **Goal and scope:** the goal; what the first version has and has not and, for a running app, what changes for its users and data.
- **Roles** and permissions.
- **Features,** and which come first. Later ones are only named.
- **Use cases** of each feature of the first version, each with main steps, other branches, failures, and acceptance criteria that someone can check, in the shape below.
- **Rules:** business rules, limits and calculations, each written once; a use case only names them.
- **Screens,** their purpose and how they connect.
- **Data:** fields and their limits.
- **General needs** such as web or mobile, languages, offline use, sign-in and outside services.
- **Open questions,** each in the file it concerns.

Never layout, colours, API, database tables or architecture.

```markdown
### <Use case, such as "Customer cancels an order">

- Who: <role>
- Steps: <the main steps, numbered>
- Other branches: <the other ways through it>
- Failures: <what can go wrong, and what happens then>
- Done when: <acceptance criteria that someone can check>
- Source: <for the lines that name no other and are not marked as suggested>
```

When a flow has many branches, states or roles, add a Mermaid diagram below its text. The text is what counts, and a change to it changes the diagram too.

Each file starts with its state:

```markdown
# <App or feature group>

- State: <draft | approved>
- Approved: <YYYY-MM-DD, or "not yet">
- Latest change: <one line, with the use cases and screens it touches>
```

The text holds only the latest version. A requirement changed or added after the approval, by hand too, makes the file a draft until the owner approves it.

## Write and ask

1. An idea without a clear purpose goes to `brainstorm` first; do not ask again what it settled. With a clear one and no documents or code, ask a few root questions: who uses it, what for, what the first version has.
2. Write the draft. Where two sources disagree, write it as an open question with both places, never as a requirement. For a large app, get the overview approved first, then go group by group.
3. Ask about every gap and every contradiction, showing both places, as `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md` says. Number your suggestions, so that one answer can settle several, and say under each number what it holds, its rules and limits included. A mark changes or goes only when the owner confirms, corrects or drops that point; a point left unanswered becomes an open question.
4. When nothing is marked "not confirmed" and no part contradicts another, ask for the approval of that file in a dialog: its path, features and use cases, each open question and each original not read. The yes covers the requirements in that file, not its open questions, and no design, plan or API contract. Only then set the state to approved.

## When something changes

Update an existing spec, never write it anew. First show edits made to it since its approval, as git shows them; when the approved text was never committed, say that this cannot be told. Then look at each address, and next to it, for a newer original. Without a version or date, read it again and compare it with the spec. Asked to check the spec against the originals, compare each one, changed or not, report each difference, and edit only what the owner picks.

Show what changed and what it touches, then update only that. Where it meets a decision of the owner, show both and ask. The file is a draft again, "Latest change" says what waits, and the owner approves only that, in a dialog as in step 4 above; a yes to a sketch in the chat is not that approval. A change the owner turns down is taken out again: that point reads as before and names the owner as its source. State and approval date return only when no other change is left in the file. Once every change is settled, the row in `sources.md` gets the new version.

## Close a version

Only when the owner says that a version is finished. Copy the approved files and `sources.md` to `archive/<version>/` next to the spec, and in each copied spec file change only the `State:` line, to "archived, version <version>". The current files stay as they are. Never copy a draft: name each one and ask whether the owner approves it first or leaves it out. Never edit or overwrite an archive, and read one only when the owner asks for it.

## End

Commit nothing; suggest a commit, so that others can name a version. To build from the spec, the user gives its address to `/portolan:plan`.
