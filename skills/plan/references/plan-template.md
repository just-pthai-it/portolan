# Plan template

A plan is two kinds of file in the task folder `plans/<task>/` (`<task>` is `YYMMDD-HHMM-<slug>`): `plan.md`, from the first block below, and one `phases/NN-<slug>.md` per phase, from the second (`NN` is the phase number with two digits, `01`, `02`). Fill in every section. A section that does not apply says "none" and why. Write file paths in backticks, not as links, except the links between the plan, its phase files and the decisions file. No placeholder may remain in a finished plan.

The Inputs table lists each input or approval with its source; it never holds a hash of the plan itself (cook pins every input's hash when it runs). A missing input the plan can name is a "pending gap" row there, naming who can supply it and the phases that wait; it is not an open question.

**Status.** `status` in the frontmatter is one of `draft`, `approved`, `blocked`, `completed` or `cancelled`. The planner writes `draft`, and any later change to `plan.md` or a phase file sets it back to `draft`. After that only the lead changes it: `approved` once the owner approved this content and the approval is an entry in `decisions.md`; `blocked` when a missing input or an owner decision holds up the whole plan; `completed` or `cancelled` only on the owner's word. Cook never changes it. Nothing in the task folder that cook pinned (the plan, the phase files, `decisions.md`) is edited while a cook run is active, the status included: cook re-checks every pinned hash until the run ends. A plan that must change in the middle of a run stops it; once the owner approves the change, cook goes on from its last commit ("Continue a run" in cook). The status is advisory, never an approval: cook builds only the input set the owner confirms when it pins the inputs.

**Phases stand alone.** Cook commits each phase before it builds the next, and a run may stop after any of them. So after each phase the code still builds and that phase's required checks pass, apart from problems already on the base, with nothing from a later phase; a phase that cannot do that is merged with another or moved. A parallel group counts as one phase here.

**Owned files and parallel groups.** A phase's owned files are every repository path it creates, changes or deletes, tests and docs included; a path ending in `/` covers everything under it. A phase changes nothing it does not own. Phases that share a parallel group letter may be built at the same time by separate builders, only when none depends on another (directly or through another phase), every phase they depend on comes earlier in the table, their owned files are disjoint (no path equal to or under another's, compared without regard to letter case) and their declared generated outputs are disjoint too. When in doubt, use "none": phases are then built one at a time in table order.

```markdown
---
title: <Title>
status: draft
created: <YYYY-MM-DD HH:MM, local time>
---

# <Title>: implementation plan

Decisions: [decisions.md](decisions.md)
Decision record: <path, or "none">
Base for the build: <branch or commit the plan was written against>

## Goal
<One paragraph: what changes for the user or system, and why.>

## Inputs
| Input or approval | Source | Approver | Date | Scope |
|---|---|---|---|---|
| Decision record | <path> | <approver, or "not approved"> | <date> | <what it covers> |
| Acceptance criteria | <path or "this plan"> | <approver> | <date> | <phases> |
| API contract (backend work) | <path, or "not needed"> | <approver> | <date> | <endpoints> |
| Design or wireframe (UI work) | <path or link, or "not needed"> | <approver> | <date> | <screens> |
| Plan approval | decisions.md entry <n> | <approver> | <date> | <phases approved> |
| <missing input> | pending gap: <who can supply it> | none | none | phases that wait: <ids> |

## Scope
- In: <files, modules and behavior that change>
- Out: <what must not change>

## Acceptance criteria
- AC1: <observable behavior, testable>
- AC2: ...

Each criterion is covered by a required check whose expected result comes from the criterion, or is listed under "Unverified criteria".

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

## Setup and check targets
- Setup commands: <each exact install or setup command the checks need, with what it writes (a file git then shows as new or changed stops the run) and what network access it needs, package install scripts included; or "none">
- Check targets: <databases, URLs and services the required checks touch, names only, or "local only">

## Risks
- <risk>: <mitigation>

## Assumptions
- <assumption>: reversible | needs owner approval

## Open questions
1. <question in the owner-question format>

## Decisions
Task decisions, including answers to the open questions, are entries in [decisions.md](decisions.md).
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
