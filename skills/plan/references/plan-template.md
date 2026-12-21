# Plan template

Copy the block below to `plans/<topic>/plan.md` in the target project and fill in every section. A section that does not apply says "none" and why. Write file paths in backticks, not as links, except the link to the task's decisions file. No placeholder may remain in a finished plan.

The Inputs table lists each input or approval with its source; it never holds a hash of the plan itself (cook pins every input's hash when it runs). A missing input the plan can name is a "pending gap" row there, naming who can supply it and the phases that wait; it is not an open question.

```markdown
# <Topic>: implementation plan

Status: draft | approved by the owner on <date> (decisions.md entry <n>)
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
### Phase 1: <name>
- Goal: <one line>
- Files: <create / modify paths>
- Docs: <documentation this phase changes, in the repository's conventions (it is reviewed with the code), or "none">
- Steps: <numbered, concrete>
- Covers: <AC ids>
- Required checks: <exact commands and expected result>
- Needs approval: <destructive migration, breaking API change or other irreversible change named exactly, with its recovery path (backup or rollback), or "none">
- Depends on: <phase ids, or "none">

## Required checks for the whole change
| Check | Command | Expected |
|---|---|---|
| <unit tests> | <exact command> | <exit 0, no failures> |

## Unverified criteria
- <AC id>: <why no required check covers it, or "none">

## Setup and check targets
- Setup commands: <each exact install or setup command the checks need, with what it writes (ignored outputs only) and what network access it needs, package install scripts included; or "none">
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
