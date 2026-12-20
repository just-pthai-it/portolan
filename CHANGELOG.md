# Changelog

## Unreleased

- Plugin skeleton, marketplace manifest.
- Hooks: session-start, subagent-start, privacy-block, scout-block.
- Lead and worker core texts.
- Build-loop skills: plan, scout, cook (started by the user), test, code-review, fix, debug.
- Agents: planner, builder, tester, code-reviewer (read-only tools), debugger.
- Cook helper (`skills/cook/scripts/candidate.mjs`): ignore setup for `.portolan/` and `plans/` bound to the confirmed lines and `.gitignore` identity; checks of the actual paths Portolan writes; input pinning tied to repository, base and branch; an exclusive reports directory per run; the candidate as a git tree built with a temporary index, checked against the identity the lead holds; a tripwire token of the main checkout (HEAD, branch, index entries, status, changed-file hashes, `.gitignore`); tested against real git repositories.
- Shared references: brief template, report formats, owner questions, QC rounds, gates, skill index.
- The lead core suggests `/portolan:cook` and names the build-loop skills.
- Review findings: Critical, High and Medium block the review gate; the lead fixes simple, in-scope Low and Info findings in the same round and puts the rest to the owner in one end-of-run batch; security findings go to the owner first.
- check-plugin validates skill and agent frontmatter (raw booleans, flat agents), the slice-2 roster and relative links (inline and reference-style; paths in inline code and HTML are not checked).
