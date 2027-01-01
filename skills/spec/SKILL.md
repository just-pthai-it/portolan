---
name: spec
description: Write, update or review the requirements document (spec) of an app or a feature, from an analyst's documents, the owner's answers or existing code. Use it first, before reading the documents, when the owner asks in plain words, in any language, such as "write a spec for ...", "make one spec from these documents", "write down what the app must do", "add ... to the spec", "the requirements changed, update the spec", "review this spec", "version 1 of the spec is finished" or "check the spec against the documents". Not for a vague idea (brainstorm), documentation of what the code does (docs) or how to build something (plan).
argument-hint: "[app or feature, documents or their addresses, or what changed] or [review, and which spec]"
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

These parts, in this order, each under its own heading. Goal and scope, features and use cases are always there; leave out any other part that is not needed. An existing spec keeps its order, and its old use cases stay as they are; new ones have the shape below. Where its rules have no ids, new ones get none either. Convert the whole spec to this order and shape, or only give its rules ids, only when the owner asks: no requirement changes, a line that is missing is a gap to ask about, and the file is a draft until the owner approves it again. A project's own template is used instead of this order and shape; where it has no place for other branches, failures or acceptance criteria, add them, and in a new spec rule ids too.

- **Goal and scope:** the goal; what the first version has and has not and, for a running app, what changes for its users and data.
- **Roles** and permissions.
- **Features,** and which come first. Later ones are only named.
- **Use cases** of each feature of the first version, each with main steps, other branches, failures, and acceptance criteria that someone can check, in the shape below.
- **Rules:** business rules, limits and calculations, each written once, under an id such as `R3`; use cases and acceptance criteria only name it. An id is unique in all files of the spec and stays with its rule when the text changes or moves. Of a removed rule only `R3: removed` stays, so that no other rule gets its id.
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
- Done when: <acceptance criteria that someone can check, with the ids of the rules they test>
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
3. Ask about every gap and every contradiction, showing both places, as `${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md` says. Number your suggestions 1, 2, 3 (`S<n>` is only for the findings of a review), so that one answer can settle several, and say under each number what it holds, its rules and limits included. A mark changes or goes only when the owner confirms, corrects or drops that point; a point left unanswered becomes an open question.
4. When nothing is marked "not confirmed" and no part contradicts another, unless an open question names it or the owner left it as it is, ask for the approval of that file in a dialog: its path, features and use cases, each open question and each original not read. The yes covers the requirements in that file, not its open questions, and no design, plan or API contract. Only then set the state to approved. Every approval question of this skill, also for a change, offers the review below as a third option, after the refusal and the yes. Choosing it approves nothing: ask again afterwards, also when no review came about, about the text as it then is.

## When something changes

Update an existing spec, never write it anew. First show edits made to it since its approval, as git shows them; when the approved text was never committed, say that this cannot be told. Then look at each address, and next to it, for a newer original. Without a version or date, read it again and compare it with the spec. Asked to check the spec against the originals, compare each one, changed or not, report each difference, and edit only what the owner picks.

Show what changed and what it touches, then update only that. Where it meets a decision of the owner, show both and ask. The file is a draft again, "Latest change" says what waits, and the owner approves only that, in a dialog as in step 4 above; a yes to a sketch in the chat is not that approval. A change the owner turns down is taken out again: that point reads as before and names the owner as its source. State and approval date return only when no other change is left in the file. Once every change is settled, the row in `sources.md` gets the new version.

## Review the spec

Only when the owner asks for it or picks it at an approval. An independent agent looks for contradictions and gaps in the spec itself; comparing it with the originals is the check above. You add its findings to the spec as open questions at once, and change a requirement only on the owner's answer.

All reviews of one spec share a task folder F, `.portolan/tasks/YYMMDD-HHMM-spec-review-<spec name>/` ("Task folders" in `${CLAUDE_PLUGIN_ROOT}/references/gates.md`). Find it by its name and, only when that leaves a doubt, by the "Spec" line of its reports. Each review gets the next number `<n>`, one that no copy, draft or report in F has. The last review is the one whose copy is called `reviewed-<n>`; one that stopped before that does not count and is done again.

**How much is read.** The whole spec when there is no last review (say so), when parts of it were not written yet at the last review, when the owner asks, or when it changed a lot, such as new roles, and the owner agrees to your suggestion. Otherwise only what changed; when nothing differs from the last copy and the last review read every file, say so, name the questions still open, delete the new copy and stop.

1. Copy the spec's files, without `archive/` and `sources.md`, with a file command to `F/drafts/reviewing-<n>/`. After an earlier review, compare its copy with this one: `git diff --no-index --output="F/drafts/reviewed-<n>.diff" "<last copy>" "<this copy>"`; exit 1 only means that they differ.
2. Dispatch a new `portolan:spec-reviewer` with: the whole spec or what changed; the spec's path; what is not written yet, such as a feature group of this version that no file holds; and by absolute path the files of the copy and, as far as they exist, the difference, the earlier reports and `F/decisions.md`. Name no model: it runs on this session's. Without the agent or its report, or when it reports NOT RUN, there was no review: say why, delete the new copy and stop.
3. Save its report as returned: write it to `F/drafts/spec-review-<n>.md`, then run `MSYS_NO_PATHCONV=1 node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs" report-save --repo "<root>" --task "<F's name>" --run none --role spec-reviewer --subject "review-<n>" --from "<draft>"` (in PowerShell or cmd without the first word). When it cannot save, as without git, the draft is the report.
4. Write every finding at once under "Open questions" of each file it concerns, with the same number in all of them, in the spec and in the copy, so that later only other edits differ:

   ```markdown
   - **S<n>** (<places>) <what is wrong, with the report's example>. <The question, or "Proposed correction: ...">. Blocks: <what, or "nothing">.
   ```

   Then rename the copy to `reviewed-<n>`, which finishes the review, and delete the older copies and the difference.
5. Tell the owner as text, before any question dialog: all open `S` questions, those that block something first, which ones were missed before, what was not read, the report's notes, and where the report is when it could not be saved. Then ask as in step 3 of "Write and ask". With an answer, also one typed into the spec, correct the spec and take the question out of every file. One that the owner leaves as it is goes out too, also of the copy, with an entry in `F/decisions.md` ([template](${CLAUDE_PLUGIN_ROOT}/skills/plan/references/decisions-template.md)), so that no later review raises it again.

## Close a version

Only when the owner says that a version is finished. Copy the approved files and `sources.md` to `archive/<version>/` next to the spec, and in each copied spec file change only the `State:` line, to "archived, version <version>". The current files stay as they are. Never copy a draft: name each one and ask whether the owner approves it first or leaves it out. Never edit or overwrite an archive, and read one only when the owner asks for it.

## End

Commit nothing; suggest a commit, so that others can name a version. To build from the spec, the user gives its address to `/portolan:plan`.
