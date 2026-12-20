# Decision record template

Follow the target repository's convention for decision records if it has one. Otherwise save the record under `docs/decisions/<date>-<topic>.md`. Write file paths in backticks, not as links. Only the owner accepts a decision; until then the status is "proposed".

```markdown
# <Topic>: decision record

- Date: <date>
- Status: proposed | accepted by the owner on <date> | superseded by <path>
- Scope: <what this record decides>

## Context
<The problem, constraints and facts. Mark each external fact with its source.>

## Decisions
### D1. <Decision>
- <What is decided, concretely enough to plan from.>

Rejected:
- <Alternative>: <why not>

## Open questions
1. <question in the owner-question format>

## Next step
<What happens once this is accepted, such as "plan with the plan skill".>
```
