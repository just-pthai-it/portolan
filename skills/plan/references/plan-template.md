# Plan template

A plan is two kinds of file in the task folder `.portolan/tasks/<task>/` (`<task>` is `YYMMDD-HHMM-<slug>`): `plan.md`, from the first block below, and one `phases/NN-<slug>.md` per phase, from the second (`NN` is the phase number with two digits, `01`, `02`). Fill in every section. A section that does not apply says "none". Write file paths in backticks, not as links, except the links between the plan, its phase files and the decisions file. No placeholder may remain in a finished plan.

**Size.** The owner must be able to read `plan.md` in a few minutes, unless they chose one large plan: say each thing once, and leave the detail to the phase files. When the owner split the work, the plan covers only the chosen part, and the others stand under "Later parts", without phases or criteria. Order and grouping can still change; the newest plan's list counts.

The Inputs table lists each input or approval with its source. A missing input the plan can name is a "pending gap" row there, naming who can supply it and the phases that wait; it is not an open question.

**UI (a graphical interface, not a command line) without a design.** The design row then says "none" and where the look comes from: the existing app or screen or, for a new app, a few basic colours and one font, which the planner proposes and the owner approves with the plan. Write "none" only when the inputs record the owner's choice, or for a small change to an existing screen when the request names the screen and the controls; a new screen or dialog is never a small change. Otherwise it is an open question: draw first, or build without a design? After "draw first" the design is a pending gap. "not needed" means only that the plan has no UI work. A wireframe that shows no look keeps its path in the row, with the same words on the look after it. Never give the look as a path: cook pins every file the Inputs table names, and no phase could then change it. A phase's steps may name such files.

**UI with a design from the `design` skill.** Its `design.md` stands on the "From" line with its fingerprint, also when it is in this repository, and the design row says `see "From"`, for a wireframe also where the look comes from. A phase that builds a screen names its page, and holds in words the areas, states and values that matter.

**A spec or an analyst's documents.** Cook works from the plan only, so write into it what the phases need from them: criteria, rules, limits, failures. The "From" line under "Acceptance criteria" names them, and the acceptance-criteria row says "this plan". A suggestion marked "not confirmed", an open question or a change that the spec's state says is waiting is not a criterion: ask, and tell the owner when the spec is a draft. Never name them in the Inputs table, wherever they are: cook pins every file named there, and stops at a URL or a path outside the repository. An API contract or another design file in this repository keeps its own row. A design that stands elsewhere, such as a link, goes on the "From" line too, and its row says `see "From"`; the phases hold in words what matters from it.

**The "From" line** says exactly where each spec, design or document is and which version you read, whoever made it. A file's address is its repository and the path inside it. The repository is written `host/owner/name`, from the `fetch` URL that `H remote-url --repo "<its root>" --remote origin` prints (H as in the plan skill), and nothing else of that URL. In every other case (no repository, no `origin`, a local path, or no URL printed) it is only a folder's name: the repository's or, without one, that of the folder that holds the file; never read a remote's URL another way. A page's address is its URL without any password or token. The version is the file's last commit, or "uncommitted, read <date>" when it is new or has uncommitted changes; for a page or a file outside git, the version or modified date it shows, else "no version shown, read <date>", or "not opened, given <date>" when you could not open it. For a drawing made with the `design` skill it is the fingerprint.

**Status.** `status` in the frontmatter is one of `draft`, `approved`, `blocked`, `completed` or `cancelled`. The planner writes `draft`, and any later change to `plan.md` or a phase file sets it back to `draft`. After that only the lead changes it: `approved` once the owner approved this content and the approval is an entry in `decisions.md`; `blocked` when a missing input or an owner decision holds up the whole plan; `completed` or `cancelled` only on the owner's word. Cook never changes it. Nothing in the task folder that cook pinned (the plan, the phase files, `decisions.md`) is edited while a cook run is active, the status included: cook re-checks every pinned hash until the run ends. A plan that must change in the middle of a run stops it; once the owner approves the change, cook goes on from its last commit ("Continue a run" in cook). The status is advisory, never an approval: cook builds only the input set the owner confirms when it pins the inputs.

**Phases stand alone.** Cook commits each phase before it builds the next, and a run may stop after any of them. So after each phase the code still builds and that phase's required checks pass, apart from problems already on the base, with nothing from a later phase; a phase that cannot do that is merged with another or moved. Cook runs every phase's checks again after the last phase: name checks that later phases leave valid, or merge the phases, and list under "Required checks for the whole change" only additional ones. A parallel group counts as one phase here.

**Owned files and parallel groups.** A phase's owned files are every repository path it creates, changes or deletes, tests and docs included; a path ending in `/` covers everything under it. A phase changes nothing it does not own. Phases that share a parallel group letter may be built at the same time by separate builders, only when none depends on another (directly or through another phase), every phase they depend on comes earlier in the table, their owned files are disjoint (no path equal to or under another's, compared without regard to letter case) and their declared generated outputs are disjoint too. When in doubt, use "none": phases are then built one at a time in table order.

**Checklist.** For the planner, the lead and the auditor.

- Each requirement and acceptance criterion of this plan has a phase and a required check that can show it, with the expected result taken from the criterion, never from what the code does now; or it is listed as unverified.
- Nothing contradicts an input, a decision or another part of the plan.
- Steps say what changes and, for a case they handle, the case and the expected result.
- Names that several phases share (functions, types, endpoints) are stated, and the same everywhere.
- No feature or behavior that no requirement or decision asks for. A structure the owner chose is not extra.
- An assumption that needs approval is an open question; "Assumptions" holds only reversible ones.
- A breaking API change names who is affected.
- Files and functions the plan says already exist do exist.
- Phases, owned files and parallel groups follow the rules above.
- Nothing goes badly wrong when the plan is followed exactly. Serious risks only, such as exposed data, lost data, no way back, real cost or an outward action, with how each would happen.
- A choice that this plan makes and that is hard to change later, such as a framework, a database or the way to sign in, stands under "Lasting choices"; one the project already has does not. One that the inputs do not settle is an open question.

Questions:

- Is there a better or simpler way for this project?
- Is anything outdated for the versions in use?
- Can the owner understand `plan.md` in a few minutes?
- When the plan has code to write or change: is it sound?
- When it has code: can the later features that the plan, the app's spec or the owner names be added without rebuilding? For these a shape, such as a column or a name, may change now; the feature itself is not built, and no other one is guessed.

```markdown
---
title: <Title>
status: draft
created: <YYYY-MM-DD HH:MM, local time>
---

# <Title>: implementation plan

Decisions: [decisions.md](decisions.md)
Base for the build: <full commit id the plan was written against, the "Base" of the first brief; a later change of the plan keeps it>

## Goal
<One paragraph: what changes for the user or system, and why.>

## Inputs
| Input or approval | Source | Approver | Date | Scope |
|---|---|---|---|---|
| <other document, such as a decision record the project keeps> | <path> | <approver, or "not approved"> | <date> | <what it covers> |
| Acceptance criteria | <path or "this plan"> | <approver> | <date> | <phases> |
| API contract (backend work) | <path, "this plan" (add a section "API contract" with only what an input states or the owner decided; the rest is an open question; its approver is "approved with the plan"), or "not needed"> | <approver> | <date> | <endpoints> |
| Design or wireframe (UI work) | <path in this repository, `see "From"`, "none: <where the look comes from, in words>", or "not needed"> | <approver; for "none", who chose it, or "the request" for a small change to an existing screen> | <date> | <screens> |
| <missing input> | pending gap: <who can supply it> | none | none | phases that wait: <ids> |

## Scope
- In: <files, modules and behavior that change>
- Out: <what must not change>

## Lasting choices
- <choice this plan makes that is hard to change later>: <version, if it has one>; <source checked and date, never in the Inputs table, or "not checked: <why>">; or "none"

## Acceptance criteria
From (a reference, not an input of the build): <one line each: what it is; its address; the version read; or "none">
- AC1: <observable behavior, testable>
- AC2: ...

## Phases
| Phase | File | Owned files | Depends on | Parallel group |
|---|---|---|---|---|
| 01 <name> | [phases/01-<slug>.md](phases/01-<slug>.md) | `<path>`, `<directory>/` | none | none |
| 02 <name> | [phases/02-<slug>.md](phases/02-<slug>.md) | `<path>` | 01 | <A, or none> |

## Required checks for the whole change
| Check | Command | Expected |
|---|---|---|
| <unit tests> | <exact command> | <exit 0, no failures> |

## Unverified criteria
- <AC id>: <why no required check covers it, or "none">

## Later parts
- <part>: <what it adds, in one line>; or "none"

## Setup and check targets
- Setup commands: <each exact install or setup command the checks need, with what it writes (a file git then shows as new or changed stops the run) and what network access it needs, package install scripts included; or "none">
- Check targets: <databases, URLs and services the required checks touch, names only, or "local only">

## Risks
- <risk>: <mitigation>

## Assumptions
- <reversible assumption>

## Open questions
1. <question in the owner-question format>
```

```markdown
# Phase <NN>: <name>

Plan: [plan.md](../plan.md). Owned files, dependencies and parallel group: the plan's phase table.

- Goal: <one line>
- Docs: <documentation this phase changes, in the repository's conventions (it is reviewed with the code), or "none">
- Steps: <numbered, concrete>
- Covers: <AC ids>
- Required checks: <exact commands (tests, lint, build) and expected result; they must pass before any later phase exists, so name a test command only when it has tests to run by then>
- Generated outputs: <paths the checks write, or "none"; a file git then shows as new or changed makes the result stale>
- Needs approval: <destructive migration, breaking API change or other irreversible change named exactly, with its recovery path (backup or rollback), or "none">
```
