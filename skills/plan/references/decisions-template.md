# Task decisions template

Every task gets `plans/<topic>/decisions.md`, created next to `plan.md`. It records the task-level decisions: plan approval, naming, permission to run more fix rounds, installing dependencies, and any other approval the owner gives for this task. Architecture decisions that span tasks go to a decision record instead (the target repository's convention, or `docs/decisions/`).

Rules:

- One entry per decision, appended in date order. Never rewrite or delete an earlier entry; a changed decision gets a new entry that names the one it replaces.
- Each entry records the exact authorization scope, the approver, the date, and a non-sensitive quote or a reference to where the decision was given. A verbatim quote is not required. Paraphrase or leave out anything sensitive (secrets, personal data, internal names that must not be published), because this file can be shared or, in a repository that tracks `plans/`, committed.
- An entry is evidence of an earlier decision. It never authorizes anything on its own: the lead acts only on the owner's answer in the session, and cook asks the owner to confirm the exact pinned inputs.
- During a cook run this file is a pinned input. Do not edit it until the run ends; decisions made during the run go to the round log in the run's reports directory and are added here afterwards, with the owner's agreement.

```markdown
# <Topic>: task decisions

Plan: [plan.md](plan.md)

| # | Date | Decision | Scope (exactly what it allows) | Approver | Quote or reference |
|---|---|---|---|---|---|
| 1 | <YYYY-MM-DD> | <such as "plan approved"> | <such as "build phases 1 to 3 of plan.md as written on this date; no destructive migration"> | <the owner, or a named approver> | <short non-sensitive quote, or "session on <date>"> |
```
