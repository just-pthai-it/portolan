# Changelog

All notable changes to Portolan. Unreleased changes have one entry per pull request, newest first, named by what changed for you. Released versions live in monthly files under [docs/changelog/](docs/changelog/README.md); this file keeps only the unreleased changes and the index.

## [Unreleased]

### Smaller plans, and a deeper audit (#48)

**Plan**

- Added: For several features at once, such as a whole spec or a new app, `/portolan:plan` first asks how to split them: a plan per part, a few parts together, or one large plan. Only the first part is planned. The plan lists the others, and cook names the next one at the end of its run.
- Added: Claude looks up a new choice that is hard to change later, such as a framework or a database, before it offers it to you or plans with it. The plan names the version and the source.
- Changed: When Claude shows you a plan, it names the business points: what your documents left open and you decided in the session.

**Plan audit**

- Changed: The audit is now an option when you are asked to approve a plan, not a separate question. You can also say "review this plan" at any time. A later audit looks only at what changed, unless you ask for the whole plan.
- Changed: The audit also says whether there is a better or simpler way, whether anything is outdated and whether you can understand the plan in a few minutes. For a plan with code, it says whether the way is sound and whether later features that you or your spec named fit in without rebuilding. Findings are "must fix" or "optional".

## Released months

- [January 2027](docs/changelog/2027-01.md): 0.2.0, 0.1.2
- [December 2026](docs/changelog/2026-12.md): 0.1.1, 0.1.0
