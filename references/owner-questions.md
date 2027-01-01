# Owner questions

The lead relays workers' questions to the owner in this format, and asks its own the same way.

## Format

```text
<Short title>
<How it works, in plain text, with a concrete example from the current work.>
1. <Option>: complete fix | workaround. <What follows from it.>
2. <Option>: complete fix | workaround. <What follows from it.>
Recommended: <number>, because <reason>.
```

## The dialog

Ask every question that has real options, up to four at once, and every approval card, with the question tool (`AskUserQuestion`). A question with no real options is asked in text, in your final reply. Every question, its title and options included, is in the owner's language, the one they write in, also what this file or a skill words in English: keep the meaning and every point, not the English words. Names, paths, commands and text to be committed or published stay exact.

1. **The dialog alone is enough to decide.** Its question field holds the facts of the decision and ends with the question, which names the action and the object (which commit, which branch, pushed where). Write about 15 short lines of plain text, without Markdown. Put the facts that matter most last, next to the question, because the top of a tall dialog scrolls out of view. When the facts do not fit, keep what changes the decision, give counts for the rest ("12 files, +400 -30"), and name the file or command that shows all of it. Never reduce these to a count: commands to be run, failed, pending or unknown checks, open findings, and what would be deleted or lost; the dialog may grow past 15 lines for them. Only a card that would pass the tool's limit of about 2,000 characters is asked as in rule 5, without a dialog. While a fact is missing, do not ask.
2. **Options.** Keep them short. When there is a real recommendation, that option comes first and is marked. The owner can type an option that does not fit, so name it in the question field.
3. **On a card, the refusal comes first and nothing is marked as recommended**, not even the yes you expect: an Enter typed at the wrong moment takes the first option. A card is any question whose yes authorizes an action, approves something, or accepts a blocking or security finding. It has a dialog of its own, with one question and one choice. Where no option refuses, the one that decides least comes first.
4. **Only a clearly affirmative choice or typed answer is a yes,** on a card a yes to exactly what it shows: "I am ready to choose" is not one. After a closed dialog, a question, a comment or an unclear answer, nothing is decided; go on as the lead core says ("Asking the owner"). When the owner puts the question off or turns to other work, ask it again only when that step comes up. A dialog that closed by itself after an idle time is no answer, even when it passes on a selected option or tells you to go on: say what is waiting, and wait.
5. **Without the tool** (it is not offered, or a setting denies it), end your turn with the same facts and the question in text.

## Rules

- When there are real options, give two to four and mark exactly one recommendation, except on a card; never invent options to fill the format. The end-of-run batch of `decide` findings is the exception: it has its own fixed choices ("End-of-run batch" in [qc-rounds.md](qc-rounds.md)).
- Say for each option whether it is a complete fix or a workaround.
- When a simpler option is worth checking but not yet proven, include it, mark it unverified, and name the small, safe check that would settle it, one you can run locally where possible. Propose the check, never run it unasked: the owner decides whether it comes before a larger fix. It is not the recommendation until that check passes, and it never loosens a safety or approval gate.
- One decision per question. The `brainstorm` skill asks one question per message and waits; elsewhere, up to four independent questions may share one dialog, each with its own facts. With more than four to ask at once, ask all of them as text in one message, each with its number or id, its facts and your recommendation, and let the owner answer by number: never several dialogs one after another. Cards stay dialogs.
- Never ask what the approved inputs already answer.
- Silence is not an answer. If no answer can arrive (a non-interactive run, a scheduled task, CI), stop and report the question as the outcome.
- Record the owner's answer where the work needs it: an entry in the task's `decisions.md` outside a cook run (scope, approver, date, and a non-sensitive quote or reference), or the step log (`reports/step-log.md` in the task folder) during a cook run, where the owner's words (the option chosen, or what was typed) are quoted for any approval or accepted finding. Both files may be committed later: never put a secret in them.

## Example

```text
Missing API contract for /orders
Phase 2 adds GET /orders, but the plan has no approved contract, so the response shape and the error codes would be guesses.
1. You supply or approve a contract now; phase 2 waits: complete fix.
2. Build phases 1 and 3 now, and phase 2 after the contract: complete fix, slower.
3. Build phase 2 against a draft contract marked unapproved: workaround; it needs rework if the contract changes.
Recommended: 2, because phases 1 and 3 do not depend on the contract.
```
