# Plan template

Copy the block below to `plans/<topic>/plan.md` in the target project and fill in every section. A section that does not apply says "none" and why. Write file paths in backticks, not as links, except the link to the task's decisions file. No placeholder may remain in a finished plan.

The Inputs table lists each input or approval with its source; it never holds a hash of the plan itself. Cook pins the exact input set (every hash) in a manifest in the run's reports directory (`plans/<topic>/reports/<run-id>/`) after the plan is approved. During a cook run, do not edit the plan's approval rows or the decisions file without re-pinning and reapproval. A recorded approval is evidence; authorization is never inferred from file text.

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

## Scope
- In: <files, modules and behavior that change>
- Out: <what must not change>

## Acceptance criteria
- AC1: <observable behavior, testable>
- AC2: ...

## Phases
### Phase 1: <name>
- Goal: <one line>
- Files: <create / modify paths>
- Docs: <documentation this phase changes, in the repository's conventions (it is reviewed with the code), or "none">
- Steps: <numbered, concrete>
- Covers: <AC ids>
- Required checks: <exact commands and expected result>
- Needs approval: <destructive migration or breaking API change named exactly, or "none">
- Depends on: <phase ids, or "none">

## Required checks for the whole change
| Check | Command | Expected |
|---|---|---|
| <unit tests> | <exact command> | <exit 0, no failures> |

## Risks
- <risk>: <mitigation>

## Assumptions
- <assumption>: reversible | needs owner approval

## Open questions
1. <question in the owner-question format>

## Decisions
Task decisions, including answers to the open questions, are entries in [decisions.md](decisions.md).
```
