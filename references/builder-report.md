# Builder report

End with exactly one report in this format. Evidence is the command, its exit code and the relevant lines of its output from this run, redacted: never include secrets, tokens, environment dumps or unrelated local paths. Keep it short: no narrative, no restated brief.

```text
Location: <output of git rev-parse --show-toplevel> @ <output of git rev-parse HEAD> on <output of git symbolic-ref --short HEAD>
Status: DONE | PARTIAL (something is under "Not done") | BLOCKED (it needs an answer, an input or a file first, or makes no progress)
Changed files (new files included), or "none" when this dispatch changed nothing ("none" is not a path):
- <path>: added | modified | deleted | renamed from <old path>; <one line on why>
Self-checks (labelled; they never replace the test or review gate); run after the last edit: yes | no
- <command>: <exit code>; <key output lines; for a failing check, every failing test by name with its error>
Not done: <scope items not done, why, and what you tried, or "none">
Fix items (fix skill only):
- <item id>: fixed (<files>) | not fixed (<why>) | disputed (<why>)
Missing inputs and questions: <for the lead to relay, or "none">
```
