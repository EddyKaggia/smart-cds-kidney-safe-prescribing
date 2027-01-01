# Accessibility

Clinicians use this app under time pressure, and some use screen readers, magnifiers or only a keyboard. The target is **WCAG 2.2 level AA**. This page shows what is checked automatically on every change, what was checked by hand, and what has not been checked yet.

## Checked automatically (CI)

[`e2e/stack/accessibility.spec.ts`](../e2e/stack/accessibility.spec.ts) runs against the whole stack in Docker, on each push:

| Check | Pages | Rule |
|---|---|---|
| **axe-core** with the WCAG 2.0, 2.1 and 2.2 A and AA rules. Any violation fails the build | Launch page; dashboard for Mr. Mensah (every panel, with warnings) and Mr. Silva (calculated eGFR, dose guidance); review list | Contrast, names and roles, labels, headings, landmarks, language, ARIA use |
| The same, in **dark mode** (`prefers-color-scheme: dark`) | Same | Contrast of the dark palette |
| **Reflow** at 320 CSS pixels: the page must not scroll sideways | Launch page, dashboard, review list | 1.4.10 Reflow |
| **Keyboard**: the launch form can be reached and used with Tab and the arrow keys, and the focused control has a visible outline | Launch page | 2.1.1 Keyboard, 2.4.7 Focus visible |

Component tests (Vitest and Testing Library) query by role and accessible name, for example `getByRole("link", { name: "eGFR 24 on 1 Dec 2026" })`. A control without a proper name therefore fails a unit test before it gets to the browser.

## What the audit found and fixed

- **Chart points hidden from screen readers** (axe `nested-interactive`, serious). The eGFR chart's SVG had `role="img"`, which makes everything inside it presentational. The point links were still in the tab order, but a screen reader announced them as nothing. The SVG is now `role="group"`: the chart keeps its name and text description, and each point is a link named like "eGFR 24 on 1 Dec 2026".
- **The dashboard scrolled sideways on a narrow screen.** The panel grid's minimum column width (20rem) was wider than a 320 px screen, and the two data tables were wider still. The grid now shrinks to fit. Each table scrolls in its own box, which is a region named by the table's caption and can be focused, so it can be scrolled from the keyboard. Data tables are exempt from 1.4.10, but the rest of the page should not scroll with them.

## Design choices that support accessibility

- **Text first, colour second.** Each medication's severity is written out ("Contraindicated", "Review", "Dose guidance"), with colour as a second cue. The CKD stage is shown as text ("G4 A2"), with a label.
- **The chart has a text alternative.** The eGFR chart has a title and a description that summarises the trend. Each point links to its row in the results table, and that table holds the same data as text (ADR-007 in [ARCHITECTURE.md](ARCHITECTURE.md)).
- **Landmarks and headings.** Each panel is a `section` named by its `h2`, the patient banner is a labelled `header`, and the patient's name is the page's `h1`.
- **Status messages.** Errors are alerts (`role="alert"`), and the review list's update status is a polite live region, so screen readers announce them without moving focus.
- **Dark mode** follows the system setting, with its own checked contrast.
- **No motion.** The app has no animations or transitions, so it needs no reduced-motion setting.
- Pages declare `lang="en"`, and every form control has a visible label.

## Checked by hand

Checked in Chrome on macOS, January 2027, by driving the pages with the keyboard and reading what has focus:

- The keyboard path through the dashboard goes to the six chart points in date order, each with a 3 px focus outline, and then to the results table's scroll box. Following a point's link (Enter) highlights its row in the results table.
- On the review list, Tab goes to "Update now" and then to the table's scroll box.
- The dashboard at 320 px was also checked by eye from a screenshot, not only by measurement: the results table scrolls in its box, and the cut-off column shows there is more.

## Not checked yet

Automated tools find only part of WCAG issues (estimates range from about a third to a little over half), so passing axe is a minimum.

- **Screen readers.** The app has not been tested with VoiceOver, NVDA or JAWS. The roles and names are right by inspection and by the tests, but the reading order and the announcements have not been heard.
- **Zoom to 200% and text spacing** (1.4.4, 1.4.12) have not been checked directly. The layout uses relative units, and reflow at 320 px (the same as 400% zoom on a 1280 px screen) is tested, which covers most of this.
- **Windows high-contrast mode** (forced colours), in particular the chart's stage bands and points.
- **Inside an EHR.** An EHR may show the app in an embedded browser or an iframe. How the EHR's own frame handles focus and zoom is outside the app's control and has not been tried.
- **Users.** No clinician with a disability has used it. For a real product, that testing matters more than any of the checks above.
