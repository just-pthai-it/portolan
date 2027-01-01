# Task decisions template

Every task folder gets `decisions.md`, next to `plan.md`. It records the task-level decisions: what a brainstorm or the plan's questions settled (scope, acceptance criteria, technical choices), plan approval, naming, permission to run more fix rounds, installing dependencies, and any other approval the owner gives for this task. Decision records that the project keeps are inputs: read those that matter, and add to them only when the owner asks.

Rules:

- One entry per decision, appended in date order. Never rewrite or delete an earlier entry; a changed decision gets a new entry that names the one it replaces.
- Each entry records the exact authorization scope, the approver, the date, and a non-sensitive quote or a reference to where the decision was given. A verbatim quote is not required. Paraphrase or leave out anything sensitive (secrets, personal data, internal names that must not be published), because this file can be shared or, in a repository that tracks `.portolan/tasks/`, committed.
- **Business points.** When the work starts from a spec or an analyst's documents, a decision on what the product does (such as a rule, a limit or a role) that they leave open, or that departs from them, goes under "Business points" instead of into the table. The developer can take these points to the analyst or the spec's repository, if they want: nothing waits for it. An approval always goes into the table. New table rows go above this part. Leave it out when there are no such points.

```markdown
# <Topic>: task decisions

Plan: [plan.md](plan.md)

| # | Date | Decision | Scope (exactly what it allows) | Approver | Quote or reference |
|---|---|---|---|---|---|
| 1 | <YYYY-MM-DD> | <such as "plan approved"> | <such as "build phases 1 to 3 of plan.md as written on this date; no destructive migration"> | <the owner, or a named approver> | <short non-sensitive quote, or "session on <date>"> |

## Business points
- B1, <YYYY-MM-DD>, <who decided>: <what was open or different, and where in the spec, or in the plan when the spec was not read>. Decided: <the decision>.
```
