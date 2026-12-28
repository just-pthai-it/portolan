# The approved version of a drawing

For a drawing made with the `design` skill, in git or not. Whoever plans, audits, builds or reviews from it reads one copy of what the owner approved, because the drawing itself may change meanwhile.

- **Version:** planning takes the fingerprint in its `design.md`; after that it is the one on the plan's "From" line, whatever `design.md` says later. `H drawing-id --dir "<folder>"` prints the one a folder has now, as `id`; H is cook's helper.
- **Copy:** `.portolan/designs/<fingerprint>/` in the main checkout. Check its fingerprint before you use it. When it is gone or changed, copy the drawing's folder again if that still has the fingerprint. Otherwise ask the owner: approve what is there now and change the plan, bring the approved version back, or build from the plan's words.
- **Briefs** name the copy, and say to read the drawing nowhere else.

**Planning,** before the planner is dispatched: when the drawing's folder has another fingerprint than its `design.md`, or a screen the plan needs is not approved, tell the owner and ask. Otherwise make the copy, and give its path and fingerprint to the planner and the auditor. What is no folder on this machine goes into a temporary folder first, such as a clone.

**Cook:** check the copy before the card, which names the drawing and the fingerprint and says when the drawing has changed since, and make a missing copy after the yes. When you do not know where the drawing is, use the copy and say on the card that the drawing was not compared; with no good copy either, ask the owner for its address. Every brief of a builder or a reviewer for a phase with a page names the copy and the page.
