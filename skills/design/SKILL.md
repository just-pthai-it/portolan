---
name: design
description: Draw the screens of an app or a feature as linked HTML pages (grey wireframe or full look) for the owner to approve before any interface code. Use it first, before reading the documents, when the owner asks in plain words, in any language, such as "draw the screens for ...", "make a wireframe of ...", "mock up ...", "make a prototype of ...", "design how the app looks" or "change ... in the drawing". Not for how something should be built, such as a module, an API or data (brainstorm), requirements (spec) or changing a screen in the code (build).
argument-hint: "[app or feature, its spec or documents, or what to change in the drawing]"
---

# Design

The lead runs this with the owner, and `portolan:designer` draws. The owner approves the screens before anyone builds them.

The drawing lives in `docs/design/` of the repository where the owner calls this, or where that project already keeps its designs: `index.html` as the start page, one page per screen, and `design.md` with the state. A web app that also works on phones, also as a PWA or inside an app that only wraps the web page, is one app and one drawing, with responsive pages. Apps of their own that are known from the start have a folder each in that place: `web/` and `mobile/` for a web app and a mobile app of its own; the owner names any other, such as an admin site. One that comes later gets such a folder there too, such as `docs/design/mobile/` or `docs/design/admin/`; the first drawing stays where it is, because plans hold its address. Never draw in a checkout where cook is running: that stops the run.

## Before drawing

No new screen is drawn before the owner has seen the list of screens and answered, also in a hurry.

1. Read the spec or the documents where they are, and the design that exists. What a spec marks as not confirmed or open is a question. When the drawing's fingerprint (below) is no longer the one in its `design.md`, somebody edited it: tell the owner, and note in `design.md` first that the screens that may have changed wait for approval, all of them when that is unclear.
2. Show the list of screens by feature, each with its source and states. Ask only what changes a screen, such as phone, wide or both, the languages or, for a new look, a dark mode. When it is for phones and the sources do not say how, ask which it is: the web app itself at phone size, or a mobile app of its own.
3. Suggest a level with the reason; the owner picks:
   - **Wireframe:** grey, for structure and flow. For a hurry, or when the app already has its look.
   - **Full:** also the look and every state. For a new app. It can grow out of a wireframe. An app that exists keeps its look.

## Draw

Dispatch `portolan:designer` with the folder, the level, the screens with their sources and states, the files to read (for an existing app also those that show its look), all by absolute path, and the owner's answers in their words. For a new look it first draws one screen in two or three looks, and the owner picks one. Of two apps of one product, have one drawn first, and name its folder among the files to read for the other.

For the rest and for every change, resume the same designer with SendMessage, or dispatch a new one on the same folder.

## Show and approve

- Give the owner the path of `index.html`, or of `looks.html` for the looks (say that it is deleted after the choice), and say what the designer left as it is, what nobody has looked at, each with the reason, and what was not checked. Pass changes on in their words, by screen and area.
- Relay the designer's questions; an open one stays on the start page. When an answer goes beyond the spec, offer to bring it to `spec`.
- Ask for the approval with a card in a dialog (`${CLAUDE_PLUGIN_ROOT}/references/owner-questions.md`): the folder, the level, the screens, what the designer left as it is and what nobody has looked at, each with the reason, and the open questions. The owner may approve only some screens. The yes approves no spec, plan or API contract.
- After each report of the designer and after each yes write the fingerprint into `design.md`, after the yes with the date: the fingerprint is the `id` that `node "${CLAUDE_PLUGIN_ROOT}/skills/cook/scripts/candidate.mjs" drawing-id --dir "<folder>"` prints. The state is approved when no screen waits; otherwise it stays draft, and "Latest change" names those that still wait, or "none". A later change makes only the changed screens wait again.

Commit nothing; after each approval suggest a commit, before the next change. Then go on with the plan in progress, or suggest `/portolan:plan` with the path of `design.md`.
