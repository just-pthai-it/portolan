# Owner questions

The lead relays workers' questions to the owner in this format, and asks its own the same way.

## Format

```text
**<Short title>**
<How it works, in plain text, with a concrete example from the current work: enough to follow without any dialog.>
1. <Option>: complete fix | workaround. <What follows from it.>
2. <Option>: complete fix | workaround. <What follows from it.>
Recommended: <number>, because <reason>.
```

## Text, then dialog

Every question and every approval card reaches the owner this way:

1. **Text first.** Your reply holds the full information as text: the format above or, for a card, every field the step lists. Tool output, tool calls and earlier summaries do not count. While a field is missing, do not ask.
2. **Then a dialog, in the same turn,** with no other tool call in between: the question tool (`AskUserQuestion`). Its question names the action and the object by itself (which commit, which branch, pushed where), because the text may be hidden while the dialog is open. Keep the options short; when there is a real recommendation, that option comes first and is marked.
   - A card is any question whose yes authorizes an action, approves something, or accepts a blocking or security finding. It has a dialog of its own, with one question and one choice. Its refusal, or the option that decides least, is the first one and none is marked as recommended, because an Enter typed at the wrong moment takes the first one.
   - Questions that do not fit go into a next dialog. The text lists every option, and the owner can type one the dialog leaves out.
   - A question with no real options is asked in text.
3. **What counts as a yes.** Only a clearly affirmative choice or typed answer; an unclear one is not a yes.
   - A dialog the owner closes is neither a yes nor a no: explain more fully and ask once more. If that one is closed too, say what is waiting, and wait.
   - A question or comment typed instead of an answer decides nothing: reply, then ask again.
   - A dialog that closed by itself after an idle time is no answer, even when it passes on a selected option or tells you to go on: say what is waiting, and wait.
4. **Without the tool** (it is not offered, or a setting denies it), end your turn with the question in text.

## Rules

- The lead core's "Asking the owner" applies to every question: explain first, and include one bounded structural option when the design causes the problem.
- When there are real options, give two to four and mark exactly one recommendation, except on a card; never invent options to fill the format. The end-of-run batch of `decide` findings is the exception: it has its own fixed choices ("End-of-run batch" in [qc-rounds.md](qc-rounds.md)).
- Say for each option whether it is a complete fix or a workaround.
- When a simpler option is worth checking but not yet proven, include it, mark it unverified, and name the small, safe check that would settle it, run locally where possible, so the owner can settle it before a larger fix is built. It is not the recommendation until that check passes, and it never loosens a safety or approval gate.
- One decision per question. How many questions go in one message depends on the skill: the brainstorm skills ask one question per message and wait; elsewhere, independent questions may share one numbered message, and cook's end-of-run batch is always one message.
- Never ask what the approved inputs already answer.
- Silence is not an answer. If no answer can arrive (a non-interactive run, a scheduled task, CI), stop and report the question as the outcome.
- Record the owner's answer where the work needs it: an entry in the task's `decisions.md` outside a cook run (scope, approver, date, and a non-sensitive quote or reference), or the step log (`reports/step-log.md` in the task folder) during a cook run, where the owner's words (the option chosen, or what was typed) are quoted for any approval or accepted finding. Both files may be committed later: never put a secret in them.

## Example

```text
**Missing API contract for /orders**
Phase 2 adds GET /orders, but the plan has no approved contract, so the response shape and the error codes would be guesses.
1. You supply or approve a contract now; phase 2 waits: complete fix.
2. Build phases 1 and 3 now, and phase 2 after the contract: complete fix, slower.
3. Build phase 2 against a draft contract marked unapproved: workaround; it needs rework if the contract changes.
Recommended: 2, because phases 1 and 3 do not depend on the contract.
```
