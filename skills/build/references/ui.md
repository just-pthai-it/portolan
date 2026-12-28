# Graphical interface rules

For whoever writes or reviews a change to a graphical interface (web, mobile or desktop, not a command line). The approved plan, its criteria and its design come first. The rules cover what you add or change; name a gap you notice elsewhere, and leave it.

## Look

- With an approved design, build what it shows, with the app's own components; never paste the drawing's code into the app. What it leaves out follows the existing app. A missing screen, step or field that neither that nor the rules below settle is a question for the owner; settle smaller details plainly and name them in the report. Never redesign.
- Without one, follow the look the plan names, else the existing app. With neither, keep it plain and say so in the report.
- Use the components, colours, spacing, fonts and libraries the app already has, also for a kind of control that is new to it, and add no second one for the same job.

## States and actions

- Show loading, empty, error and success wherever they can occur. "No data yet", "nothing matches the filter" and "failed to load" are different messages, and a failed load offers a retry.
- Block a second submission while the first one runs. Show an error next to its field. Have the user confirm an action that destroys something.

## Access

- Everything works with the keyboard where the platform has one, with a visible focus, and has a name that a screen reader can say. The platform's own controls bring most of this: prefer them.
- Text stands out clearly from its background, and colour is never the only sign.
- Layout, contrast, focus order and screen-reader output are "not checked" in the report unless you checked them: contrast by calculating it from both colour values, the others on a running screen. That is not unfinished work: say it with the self-checks, never under "Not done".

## Data

- Whatever the browser or the app downloads is public: no secret in it, nor in a build-time variable that ends up in it.
- An agreed mock API follows the approved contract and works only in development.

## Mobile

- Respect safe areas, enlarged text and each platform's conventions, touch size included, and cope with being offline.
- Ask for a permission when the feature needs it, and cope with a refusal. Keep tokens in the system's secure storage.
- Name in the report what a store will ask for because of the change, such as a privacy declaration or account deletion.
