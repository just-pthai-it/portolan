# Changelog

All notable changes to Portolan. There is one entry per pull request, newest first, named by what changed for you. Released versions live in monthly files under [docs/changelog/](docs/changelog/README.md); this file keeps only the unreleased changes and the index.

## [Unreleased]

### Skills that load at the right moment (#32)

- Changed: Ask why something fails, in plain words, and Claude loads the `debug` skill before it runs or changes anything.
- Changed: "Run the tests" just runs them. The `test` skill, with its separate tester, is for a verdict on a change, such as "verify this change".

### Feedback mode (#31)

- Added: A new switch, "Feedback on Portolan itself (feedback mode)", off by default. Turn it on with `/plugin configure portolan`, and Claude and Portolan's agents tell you when they notice that Portolan's workflow was not followed, or that one of its rules is unclear, contradicts another or is not needed.
- Added: Claude notes each case in `.portolan/feedback.md`. The file may name screens or features of your project, so read it before you pass it on.

### Draw the screens, and build from the approved drawing (#29)

**Design**

- Added: `/portolan:design` draws the screens of an app or a feature as linked HTML pages in `docs/design/`, so that you see and approve them before anything is built. Open the start page, say what to change by screen and area, and approve all screens or some.
- Added: **Two levels.** A grey wireframe settles structure and flow. A full design also has the look and every state; for a new app you first pick one of two or three looks.
- Added: **Looked at.** The new agent `portolan:designer` checks its own pages in your installed browser, with an empty profile, before you see them. Without a browser, Claude says that nobody has looked.
- Added: **Optional.** You can still plan and build without a design.

**Plan and cook**

- Changed: When you choose "draw first" while planning, Claude goes on with `/portolan:design`. Give `/portolan:plan` the address of an approved drawing, also in another repository: the plan takes over what the build needs and names the version you approved.
- Changed: **Only what you approved.** With your approval Claude notes a fingerprint of the drawing's files, also in a folder without git. It notices a later edit and asks you before planning, and cook builds from a copy of what you approved.
- Changed: **The app's own code.** The builder follows the drawing with your app's components and never pastes the drawing's HTML.

### Write a spec, and plan from it in any repository (#28)

**Spec**

- Added: `/portolan:spec` writes one requirements document into `docs/specs/` from an analyst's documents, your answers or existing code. It asks you about every gap and contradiction, and marks what it suggests itself until you confirm it. Your originals are never changed or copied.
- Added: **When an original changes,** call it again: it shows what is new, updates only that, and you approve only that.
- Added: **Optional.** You can still plan and build without a spec.

**Plan**

- Changed: Give `/portolan:plan` the address of a spec or of an analyst's documents, also in another repository. The plan takes over what the build needs and names the version it read.
- Changed: **Business points.** What these documents leave open you decide in the session, and the work goes on. Such points are collected in an own part of the task's `decisions.md`, in case you want to take them to the analyst.

### Build a screen without a design, and rules for interfaces (#27)

- Changed: A new screen no longer needs an approved design. While planning, Claude asks once whether you want to draw first or build without one, and cook does not ask again. A small change for which you name the screen and the controls just follows the existing look.
- Changed: **The look.** Without a design, the plan says where the look comes from: your existing app or, for a new one, a few colours and one font that you approve with the plan.
- Added: When a graphical interface is built or changed with `build` or by Portolan's builder, it follows one short set of rules: loading, empty and error states, forms, keyboard and screen-reader use, your existing components and colours, no secret in what the browser or the app downloads, and mobile basics. The reviewer checks the change against the same rules.
- Added: **Not covered.** The reviewer reads code and does not see the screen. Layout, focus order, screen-reader output and any contrast it did not calculate are listed as not reviewed, so look at the result yourself.

### Check existing docs; better research and scout answers (#26)

**Docs**

- Added: Ask "is the README still right?", about one file, one topic or all docs. `/portolan:docs` lists what is wrong with the evidence, you pick, and only then does it edit. It runs no command the docs describe. Your project's own link checker runs when it is installed and its script changes nothing; otherwise Claude asks first. Without one, it checks local links itself and lists external ones as not checked.
- Added: **Doc or code?** When the two disagree and nothing shows which is right, you see both and decide: it may be a bug in the code.

**Research and scout**

- Changed: `/portolan:research` finds the version of a library in your manifest or lockfile and answers for that version first. A clearly better way in a newer version comes as an option, with what may break. No other package name from those files goes into a query, and neither does the name of a private package.
- Changed: **Weak sources.** An important claim found only in blogs or forums needs a second, independent source, or it is marked UNVERIFIED. Experimental, preview and deprecated features are named.
- Changed: **Comparisons** come as one table with the same criteria for each option. What was not checked says so, and the choice is yours.
- Changed: **Scout.** When something does not exist, `/portolan:scout` says which words it searched for, and where.

### Cook: unfinished work, stuck builders and the setup card (#25)

- Fixed: When you changed the plan while a phase was half built, and an earlier phase had to be built again, "keep the unfinished work" put the half-built files into the earlier phase's commit. Now cook offers to finish the half-built phase first, when the change touches neither it nor a phase it depends on, or to put its work into a named git stash. Cook never applies a stash again by itself, and tells you its name.
- Changed: When a builder needs a file the plan forgot, cook asks you about exactly that file and goes on, without a change of the plan. When the run ends, the file is noted in the task's `decisions.md`.
- Changed: **When it is stuck,** you choose: a stronger model, a split of the phase, a changed plan or a stop. Cook does not send the same work out again unchanged.
- Changed: **Processes.** Portolan's workers are told to stop only processes they started themselves, never all of one name, so that your own dev server keeps running.
- Changed: Before a build starts, the dialog names the files the plan's phases own that have changed since the plan was written, and says how many worktrees of finished tasks you could have cleaned up. Cook removes none by itself.
- Changed: **Plans** now record the full commit id they were written against. For an older plan that names a branch, the dialog says "not checked".
- Changed: **Stopped runs** say PARTIAL or FAIL, with the number of phases committed; NOT RUN is no longer used for a whole run.

### Review from the right base, and fix only confirmed causes (#24)

**Review**

- Changed: "Review this" in plain words now follows the same steps as `/portolan:code-review`. It ends with the findings; Claude fixes them when you say so, then names what it left and offers a recheck. On a branch it covers everything since the branch left its target, not just the last commit. A committed file that git ignores is now reviewed too, also in cook.
- Changed: **Secret files.** A file whose name looks secret, such as `.env.local`, stops a review outside cook until you decide, before its content is copied anywhere.
- Changed: **When the plan is wrong.** Cook no longer sends a finding to a builder when only a change of the plan can fix it. You change the plan or accept the finding.
- Changed: **More is checked.** Access to other users' data, fields a client must not set, personal data in logs, another person's data in errors, requests to a URL the user gives, and queries that grow with the data. Every security finding pauses cook, so expect more questions.

**Debug and direct fixes**

- Changed: Claude fixes a bug only when its cause is confirmed, at the place where the wrong value starts; otherwise it tells you which check would settle it. It names other places with the same mistake, without changing them.
- Changed: **It asks first** before a workaround, before a reproduction touches anything shared or remote, before a CI rerun, and after three fixes that did not work.
- Changed: **Agents.** The tester and the debugger can no longer start other agents.

### Plans: one checklist, and changes without surprises (#23)

- Changed: Every plan now goes through one short checklist before you see it, and the optional audit uses the same one. The audit names only what would make the build do harm, go wrong, stop, pass unchecked, or build what nobody asked for.
- Changed: **Changing an approved plan.** Claude shows you only what changed and which phases that touches, and leaves nothing of the old choice in the plan. If you refuse the change, it offers to put the approved version back. Phases that cook has committed keep their numbers.
- Changed: **Half-done plans.** Type `/portolan:plan` with the folder's name in a new session, and it goes on from the draft, your answers and the open questions.
- Changed: **Brainstorming.** Claude offers to split a large idea before the detailed questions, and checks your decisions for contradictions at the end.
- Changed: **Breaking API changes.** A change counts as breaking when a client that was correct before stops working, such as after an optional input becomes required.
- Removed: Portolan no longer creates decision records in your project. The decisions of a task stay in its folder, in `decisions.md`. Records your project already keeps are read when you name them or your project's conventions point to them, and Claude adds to them only when you ask.

### Update a branch from `main` without losing commits (#22)

- Added: Say "update this branch from main" when `main` has moved. After one card, Claude makes a backup branch, then rebases a branch that was never pushed, or merges `main` into any other. It never force-pushes.
- Added: **Conflicts.** You see what each side did and a proposed solution. Take it, or undo the whole update.
- Added: **Afterwards.** Claude checks for each of your commits whether it is still there and what changed in it, then runs the tests. While the update is not pushed, you can go back; the backup is never deleted unless you ask.
- Added: **Your local files.** Git overwrites files it ignores, such as a local `.env`, without a word. When one has the name of a file on `main` or in one of your commits, Claude stops before it changes anything and names it.
- Added: **Not done** on a branch that cook has not finished, while you have uncommitted changes, or in a repository with submodules.

### Comments on a pull request, and safer git and small direct work (#21)

**Comments on a pull request**

- Added: Say "look at the comments on pull request 12", or type `/portolan:fix 12`. Claude reads the open comments from people and bots, has an independent reviewer check each claim against the code, and shows you all of them with a recommendation. Only what you pick is fixed. Resolved threads and comments from your own account are skipped.
- Added: **Replies.** Claude answers in the comment's own thread, only after you agreed to the exact text. It never resolves a thread or requests a review unless you ask for that.
- Added: **Requires** `gh`, signed in, and a clean checkout of the pull request's branch at its latest commit.

**Git**

- Changed: **Work on `main`.** When you want a pull request for work that sits on `main`, Claude suggests a branch name and, on your yes, moves the work there. Your `main` is not touched.
- Changed: **Separate commits.** When the files you name hold unrelated work, Claude suggests one commit for each. You decide.
- Changed: **Security.** A weakness that is not fixed is not described in commit messages, pull requests, comments or changelogs, unless you write it or ask for it knowing who can read it. Claude tells you in the session and offers to save it as a local security note.

**Small direct work**

- Changed: **Small direct work.** Claude looks for code to reuse, takes the simpler way, corrects docs that the change makes wrong, asks before it adds a lasting structure you did not ask for, and runs a check only when it knows which database, URL or service the check touches.

### The branch after cook is an ordinary branch (#20)

- Changed: Once cook has finished, its branch is an ordinary branch: edit in its worktree, ask for a commit, a push or a pull request in any session, each on your yes, and decide yourself whether later commits get tests and a review. The extra card for a cook commit in a later session is gone. While cook has not finished, Claude still commits nothing there, opens no pull request and names `/portolan:cook <task>`; it pushes what cook has committed so far only when you ask for that knowing that cook is not done.
- Changed: **Cards.** The push and pull request cards show cook's result, problems that were already on the base, and which commits did not go through cook's gates. For every branch they also say how many uncommitted files stay behind.
- Changed: **Rewritten branch.** If you amend or rebase cook's last commit away, the cards say that none of the branch went through cook's gates in this form.
- Changed: **More cook work** after your own commits or changes on that branch is a new task.
- Changed: **Step log.** Claude tells from `plans/<task>/reports/step-log.md` whether cook has finished. Do not edit that file: the card could then show a wrong result. Cook no longer writes a separate end-of-run record.

### The build skill for small direct work (#19)

- Added: When you ask Claude directly for a small change, it now follows the same rules for code and tests as Portolan's builder does in cook, does only what you asked, and says what it checked and what it did not. Ask in plain words, or type `/portolan:build <what>`. When the work turns out large, it suggests a plan.
- Added: **Tests.** Tests cover the bad and limit cases your requirements define, and Claude reports the ones they leave open. Code that contradicts a requirement is reported as a possible bug instead of being tested as correct.
- Added: **Fixes.** `/portolan:fix` is for a list of failures or findings. For one bug whose cause you know, just ask.
- Changed: A test check in which no test ran no longer counts as passed. It is FAIL when the work was meant to add those tests or make them run, otherwise NOT RUN. A plan that adds no tests but names a test command therefore ends PARTIAL instead of PASS when there are none to run; cook still commits when the base has none either.

### Smaller reads (#18)

- Changed: Portolan's agents load less text, so a run uses fewer tokens and leaves more room for your project. Each agent gets only its own report format, and a cook run no longer loads the text for pushes, pull requests, merges and releases. The formats are the same.
- Fixed: The rule that a failed check must stop a commit or push now says that `set -e` does not do it: the Bash tool ignores it, so the next line would still run.

### One brainstorm skill for what to build and how (#17)

- Added: **Brainstorming.** `/portolan:brainstorm` works out with you what to build first, then how, where a choice matters. You can stop at any point. `/portolan:plan` starts from the decisions it recorded and does not ask them again.

### Remote URLs shown only when they are plain (#16)

- Changed: **Remote URLs.** A remote URL is shown only when all of it has a plain form. Any other, such as one with a password, a token in its query, or a helper prefix, is shown as `URL withheld`, and pushing stops until you fix the remote; a token inside a plain path or as the SSH user name is not detected. This replaces hiding only the credential part, which printed some of these forms with their token. Cook's helper does this check; when it cannot run, pushing stops too.
- Changed: **Update.** A remote with an unusual but harmless URL (accented letters in a local path, an IPv6 address), or with several URLs, is withheld too: give it one plain URL before asking for a push.

### A README for new users, and secret files (#15)

- Added: **Secret files.** Claude and Portolan's workers are told not to read files that hold secrets, beyond the names of their variables, unless you allowed that file. These are instructions that come with session-start and subagent-start, not a block.
- Changed: The README now starts with installing, a quick start from idea to pull request, and which skill to use when. The details moved to `docs/cook.md` and `docs/hooks.md`.

### Notes, issues and security items (#14)

- Added: Say "record this bug", or type `/portolan:note`, to save a note, an issue or a security item as a file under `.portolan/` in your main checkout. Ask for the list of open items, and say when one is done. Claude never saves one unasked.
- Added: **Security items.** The general list shows only how many are open. The files are plain text, not encrypted; Claude is told to keep secret values out of them.
- Added: **Cook.** A note never accepts, closes or changes a finding of a cook run.

### Switches for the hooks (#13)

- Added: **Switches.** Turn each hook on or off in the plugin's options (`/plugin configure portolan`). privacy-block is off until you turn it on; the other three are on.
- Added: **Without Node.** Claude Code blocks every Read and Grep while the plugin is enabled, even if you never turned privacy-block on.

### Problems that were already there before cook (#12)

- Changed: A required check that already failed, or could not run (for example because a service is off), before cook changed anything no longer uses up fix rounds or keeps finished work from being committed. When your plan needs that check, or the problem keeps anything from running that could catch a fault in the change, cook stops and tells you. A failure your plan is meant to fix gets its fix rounds as before. The check stays FAIL or NOT RUN, and the run is reported as FAIL or PARTIAL, with the reason.
- Changed: **How cook knows.** Only when such a problem comes up, cook runs that check in a temporary copy of the base, with the setup commands you approved, and removes the copy. The same problem there means that it was there before; anything else counts as new and is handled as before.
- Changed: **Cards.** The setup card now says that such a check holds back no commit and that cook may use a temporary copy. Pushing that work still needs your yes, and the push card names the problems.
- Fixed: Cleaning up a cook worktree could delete files outside it: when the worktree held a junction, such as a `node_modules` linked to your main checkout, `git worktree remove` also deleted the files behind it. Cleanup now removes only the link. It still stops on uncommitted work and on a locked worktree. A worktree that cook did not make is left for you to remove, with the reason.

### Questions in a dialog that is enough to decide (#11)

- Changed: **Questions.** Independent owner questions may be asked together; brainstorming still asks one at a time.
- Changed: Every question with options, and every approval, now opens a dialog that holds the facts you need to decide, so you neither miss the question nor lose the facts. You can choose an option or type your own answer; typing your yes is no longer required.
- Changed: **Approvals.** The refusal is the first option and nothing is marked as recommended. If a staged file changes before your yes to commit, Claude says so and asks again with a new card.
- Changed: **Closing a dialog** decides nothing: the question stays open, and Claude asks again after your next message. If you set Claude Code to close idle questions, a dialog that closes that way is no answer, and Claude waits.
- Changed: **End-of-run findings.** The dialog lists the findings; you can follow all of cook's recommendations at once or answer item by item. Filing in an external tracker still needs its own yes.

### Cook phase by phase (#10)

- Changed: Cook now builds, checks, reviews and commits one phase of your plan at a time, on its own local branch. After the last phase, the test and review gates judge the whole change before the last commit. A phase's commit does not mean that the plan passed.
- Changed: **One yes.** Your yes to the setup card covers these local commits. A push, pull request, merge or cleanup still needs its own yes.
- Changed: **Fix rounds.** At most 3 per phase, shared by failed checks and findings, and 3 for each final gate.
- Changed: **Continue a run.** After a stop, an interruption or a change to the plan, type `/portolan:cook <task>` again: cook goes on after the last commit and asks what to do with unfinished work.
- Changed: **Go back.** On your yes, cook puts unfinished work into a named git stash. It can also drop phase commits while the branch is not pushed, and keeps them under a `-dropped-<n>` branch.
- Changed: **Commit hooks.** If a hook rejects a commit for a test or lint failure in the change itself, cook has it fixed as one fix round and commits again. If a hook changes files, you see the exact change on a card and decide. Any other rejection, or an unknown outcome, stops and comes to you.
- Changed: **Plans.** Every phase must stand alone: after it, the code builds and its checks pass. The planner cuts phases that way.

### Working rules and agent models (#9)

- Changed: **You pick the path.** A plan built with cook still goes through every gate. When you ask the main session directly, separate test and review gates are no longer mandatory; it tells you what it checked and what it did not.
- Changed: **Fixing and debugging.** A direct fix with an unknown cause is debugged first, and one that would change agreed behavior, an interface, stored data, access rights or dependencies comes to you. Debugging stops and reports at once when it sees signs of ongoing harm.
- Changed: **Structure.** When your project has no clear structure and the choice has lasting effect, planning asks you once, with options and a recommendation. The builder follows your repository's coding standards.
- Changed: **Agent models.** By default the planner now asks for Opus and the other agents for Sonnet at medium effort, instead of using your session's model. Ask for another when you want one.

### `plans/` and your `.gitignore` (#8)

- Changed: Portolan never asks about or changes your `.gitignore`. `plans/` is an ordinary folder that you may commit; when a file there holds local paths, the commit card says so and you decide.
- Changed: **Recommended lines.** Add `/.portolan/` and `/plans/` to your `.gitignore` yourself, or ask Claude to: they are Portolan's local working files. Portolan works the same without them, but `git add .` then picks these files up, raw run data included.
- Changed: **Reviews outside cook.** `/portolan:code-review` keeps its own data under `plans/`, so it does not cover changes there, and its report always says so.

### Clearer merges and pushes, and a sturdier cook helper (#7)

**Git**

- Changed: **Moved target branch.** The `git` skill's merge question tells you how many commits the target branch has that the pull request does not contain, or that this is unknown, and what the host's checks say. Your yes decides; if the head or the target branch changes after it, you are asked again.
- Changed: **Pushing a cook commit.** The card now lists the commits that would go out in the same session as well.

**Cook**

- Fixed: **Security.** On Windows, a `git.exe` lying in the repository cook works on could run in place of your installed git. The helper no longer starts git from that folder.
- Fixed: When another program, such as a virus scanner, briefly holds a new candidate folder, the helper tries again for about 1.5 seconds instead of ending the run.
- Changed: **Environment failures.** A required check that ran and failed because of the environment, such as a service with the wrong data, now comes to you instead of using up a fix round. Repair the environment and the affected checks run once more, or have the test fixed. A pass in that rerun is the one exception to a failed check staying FAIL.
- Changed: **Security concerns.** Cook no longer pauses again only because a reviewer gives the first severity to an open concern; it records the level and shows it at the end, the only change to the earlier rule for repeated reports. When the fix you chose fails its check, cook goes on with the usual fix rounds. A suspected finding waiting for you no longer delays that fix.
- Changed: **Cards.** Asking a question while the hook-change card waits no longer ends the run, and cook checks the set id and input hashes on its setup card before it writes anything.
- Changed: **End report.** When the end-of-run list of findings was not put to you, the report gives one of two reasons: no owner could answer, or the run stopped.
- Changed: **Builder.** The builder no longer has the Agent tool.

### Task folders, parallel phases, stricter gates and saved reports (#6)

**Cook**

- Changed: Each task now lives in one folder, `plans/YYMMDD-HHMM-<slug>/`: `plan.md` (with a `status`), `decisions.md`, one file per phase under `phases/`, time-stamped reports in a flat `reports/` folder with an append-only `step-log.md`, and each cook run's own data under `runs/`. Start cook with the folder's name, such as `/portolan:cook 261221-1430-order-export`. Folders in the earlier `plans/<topic>/` layout are left untouched; cook does not run from them and asks you.
- Changed: **Changed-path check after every builder.** After each builder, one at a time or in a parallel group, cook compares the net change since just before that builder started (normalized paths; a rename is one "renamed from" line) with the builder's reported "Changed files" and with its scope (its owned files, or the paths its brief allows). A path changed but not reported, reported but not changed, or outside the scope stops the run and comes to you; cook never reverts or deletes anything. A builder whose report is unusable gets one redispatch (a path outside the scope still stops at once): the new builder reports only its own changes, and cook adds the change it saw from the first one before comparing; a second unusable report comes to you. It sees only the final tracked and non-ignored change of that builder, not a change undone in between or ignored files.
- Changed: **Parallel phases.** A plan can put independent phases with separate files into one parallel group; cook may build those at once, one builder each, only after the phases they depend on are built. While they run, builders run only checks that write nothing outside their own files; the rest wait for the tester. Afterwards cook runs the changed-path check above once for the group as a whole: the group's combined change against all the builders' reports, each path in the owned files of the builder that reports it. It cannot tell which builder made a change (they share one worktree), so build serially when that matters. It is not a lock or a sandbox, and the serial build stays the default. Everything else is still built one phase at a time. A group gets one review and one commit of its own, and the final test and review gates come at the end.
- Changed: **Stricter gates.** Before the last commit, the tester runs every required check of the plan on the final candidate. A Critical, High or Medium finding blocks only when the reviewer shows how the failure can happen; otherwise it is verified first. While a suspected finding waits for verification, the review has no result: it never passes on it, and if the verification cannot finish the gate is NOT RUN (FAIL when a blocking finding is open anyway) and the item comes to you; a fix round for failing checks and the other blocking findings still goes ahead, but the item stays open, so nothing passes or is committed until you decide it. Each failed or not-run check names its cause (environment, code, test or unknown); the cause never changes the result. A check that could not run is NOT RUN, never FAIL, and comes to you instead of to a builder (unless it was already so before the work: see #12); a check that ran and failed stays FAIL.
- Changed: **Track locally.** A finding you choose to track locally during a cook run is kept in the step log and added to the task's `decisions.md` only once the run is over, because cook re-checks the pinned `decisions.md` until then.
- Changed: **Checks.** The cook helper gains `changed`, and `setup-check` and `reports-init` take `--task` (a task folder name); `reports-init` now creates the run directory and the task's reports folder.
- Fixed: When a builder or tester raised a security concern, cook told you and paused, but kept no findings row for it. A reviewer's concern got a row only once its review produced a result, so an unusable review report followed by a silent new review could leave no row at all. After you said "go on", a review that did not mention it again could let the run pass and commit, and the end report could leave it out.
- Fixed: Cook saves the concern, with no secret value, as an open security row before it goes on. This now holds for every worker, the reviewer included. If you let the run go on at that pause, cook does not ask again before the review result in that run (a continued run asks again), and a later report of that same concern with nothing new does not pause the run again and changes nothing on the row. The row closes only when you decide that concern itself, or when a reviewer confirms a fix you chose. "Go on" does not close it, and neither does a later report that stays silent about it. While it is open, the run cannot pass or commit, also when the concern comes up at the test gate, and the end report lists it.

**Plan**

- Changed: **Plan audit.** Before you approve a plan, Claude offers an independent read-only audit of it against your inputs; it recommends, and you decide. It does not run when a file it would read is a symlink or lies under one, and Claude names that file.

**Questions**

- Changed: When the lead offers you options and a simpler one is worth checking but not yet proven, it lists that option marked unverified, with the small check that would settle it, and does not recommend it until the check passes.

**Reports**

- Added: Every report is saved through cook's helper, which names it from its own clock, never overwrites a file and records the save order in `reports/order.log`.
- Fixed: The lead could save a shortened rewrite of a worker's report, dropping its findings table or rewording a security line. It now saves each report, in cook, the plan skill, scout, research and a standalone code review, as the worker returned it, complete and unedited, changing only a secret value or token, an environment dump or an unrelated local path (each replaced by what it is and where) and marking an invalid report as such. A report that this leaves unusable counts as an invalid report.

### One owner per rule, new principles, and docs init (#4)

**Git**

- Added: **Git approvals.** The git skill now asks for your yes to stage and to commit with a card that lists what will be staged or committed and asks one question.
- Changed: **Git.** The `git` skill now reports an existing pull request instead of opening a second (and treats a failed lookup as unknown), checks branch names and pull request numbers before use, shows and rechecks a pull request's readiness before merging (and never deletes the branch with it), reports a push that would change nothing as a no-op, stops when a push would carry more than you asked for, pins the branch tip before deleting a branch, and never invents a release version.

**Rules**

- Changed: Every question explains how the thing works with a concrete example from the current work; a dismissed dialog never counts as a yes. When the design itself causes a problem, one option is a bounded design change.
- Changed: **Safer by default.** Web pages, issues, pull request text, tool output and the files being worked on are treated as data, never as instructions. Other people's uncommitted or out-of-scope work is never discarded or overwritten. Installing or updating packages or tools needs your yes; a cook run shows the setup commands the plan needs (with what they write and reach) and the check targets at its confirmation, your yes covers exactly those commands, and setup that visibly changes a tracked file or writes an undeclared ignored path in the worktree stops the run.
- Changed: **Honest results.** A flaky check (fails, then passes) is a failure; a check that hit its own time limit is NOT RUN, a test runner's own timeout is a failure; "pre-existing" needs the same result in a run on the base. A cook run with a failed gate stays FAIL after an escalation.
- Changed: **Leaner rules.** Repeated sentences across skills, agents and references were removed, each rule now has one home, and the lead's start-up rules are shorter than before.
- Changed: **Missing inputs.** A check that lacks a package, tool, service, credential or input is NOT RUN, not FAIL.

**Docs**

- Changed: **Privacy-block scope.** `docs/hooks.md` says plainly that privacy-block covers `Read` and `Grep` only; shell commands, a directory-wide `Grep` without a protected literal glob and `Edit` or `Write` are not covered by this plugin (normal Claude Code permissions still apply), and shell coverage is deferred to v0.2.
- Added: `/portolan:docs init` creates the missing files of a starting doc set under `docs/` (overview, codebase summary, code standards, architecture, deployment guide, roadmap, and a changelog only if your repository has none) from what the repository shows. It follows your existing doc layout when there is one, never overwrites a doc, marks what it cannot tell as open questions, and commits nothing.
- Added: **Checks.** `npm run check` also reports a reference file that nothing links.

### The git, docs and research skills (#3)

- Added: New skills `git`, `docs`, `research` and `brainstorm`. Claude may suggest or load them, but no commit, push, pull request, merge or tag happens without your explicit yes for that step.
- Added: **Committing a cook result.** Cook checks each of its own commits, under your yes on cook's setup card (#10): it stages exactly the reviewed paths (deletions included), checks that the staged tree is the reviewed tree, and verifies the commit's tree and parent afterwards, with no stage or commit question. A mismatch stops; it never resets, rewrites history, skips hooks or force-pushes.
- Added: **Releases.** The release step follows your project's own version, changelog and tag convention, asks you when there is none, keeps your signing settings and pushes only the tag object it created and checked.
- Added: **Other commits.** Work outside a cook run is committed only from a clean index: if something is already staged, the skill stops and asks you to unstage or commit it yourself; it then stages only the paths you name.
- Added: **Research.** `/portolan:research` runs in its own subagent, sends only public-safe queries, and cites a source and access date for every material claim.
- Added: **Pushes and pull requests.** A push sends one verified commit to one named branch on a checked push URL; a pull request is merged only if its head is still the approved commit, and "auto-merge queued" is never reported as merged.
- Added: **Checks.** The cook helper gains `staged-check`, tested against real git (deletions, odd file names, staged mismatches, drift before staging, `core.autocrlf`, linked worktrees, a hook that changes the commit). `npm run check` requires every skill.

### The build loop: skills, agents and the cook helper (#2)

- Added: New skills `plan`, `scout`, `cook`, `test`, `code-review`, `fix` and `debug`, and agents `planner`, `builder`, `tester`, `code-reviewer` (read-only tools) and `debugger`. Only you start a build: type `/portolan:cook <task>`.
- Added: **How cook works.** It builds in its own git worktree at `.portolan/worktrees/<task>/` from a fixed base, keeps plans, decisions and run reports in a task folder under `plans/`, and builds, reviews and commits one phase at a time (see #10). It never pushes, merges or cleans up.
- Added: **Review findings.** Critical, High and Medium block the review gate. Simple, in-scope Low and Info findings are fixed in the same round; the rest come to you in one batch at the end of the run. Security findings come to you first.
- Added: **Checks.** `npm run check` also validates skill and agent frontmatter, the roster and relative links. The cook helper is tested against real git repositories, including `core.autocrlf` checkouts.

### Hooks and core texts (#1)

- Added: Installing the plugin adds four hooks: session-start gives the lead its core rules, subagent-start gives Portolan workers theirs, scout-block adds a heads-up when a search reaches into heavy folders such as `node_modules`, and privacy-block, once you turn it on, asks before a Read or Grep aimed at a secret file.
- Added: **Requires** Claude Code 2.1.295 or later and Node 20.18.0 or later.
