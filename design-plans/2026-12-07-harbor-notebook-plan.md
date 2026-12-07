# Plan: "Harbor notebook" UI skin

Goal: make the HTML layer look like it belongs to Pic's printed, paper-and-ink cove, instead of a recolored chat widget. Keep every id, aria attribute and runtime hook so behavior and tests don't change.

## Principles

- **One display face.** Bricolage Grotesque (variable, OFL 1.1) is self-hosted from `vendor/fonts/` and used for headings, buttons and labels. Body text stays on the system stack for readability. Credit it in NOTICE.
- **Rubber stamps and ticket stubs, not pills.**
  - Controls are rectangles with a 6px radius and a 2px ink border, slightly squared off.
  - The pressed state sinks into the paper.
  - Each action carries its accent ink as a left "tab" colour: fish is pink, free time mustard, journal and atlas ink, thinking teal.
- **Misregistered print.** Headline text gets a 2px pink offset copy behind it, like a riso print slightly out of register. Use it once per surface only.
- **Accent meanings stay fixed:** pink for food and hunger, teal for thinking and the network, mustard for "here" and active.

## Changes

### Toolbar
- Group the toolbar into one paper strip:
  - Do: Toss a fish, Give free time
  - Look: Journal, Atlas, How Pic thinks
  - Follow toggle
  - Talk to Pic (phone only)
- Separate the groups with a dashed "perforation" line.
- Add a small inline SVG icon to each button. The SVGs are drawn in currentColor, so they are not emoji.
- The Follow toggle shows a stamped "ON" when pressed.

### Map controls
- One vertical segmented control in a single card, with SVG plus, minus and home icons.
- The hint becomes a small ink-on-paper tag with a tape strip.

### HUD
- The title "Pic's Cove" gets the misregistered treatment and a kicker line, "Harbor seal · field notes".
- The mood bars become segmented tally bars: the same widths, with a repeating gradient for the ticks.

### Chat panel ("Talk to Pic")
- Hide the runtime's duplicate title.
- Restyle the LLM badge as a small round "postmark" chip: ink outline, with colour by state (pending mustard, real teal, error pink).
- The Developer toggle becomes a quiet text button.
- The message area gets faint ruled lines, like notebook paper.
- Bot messages are paper bubbles with an ink border, a tail and a teal shadow.
- User messages are mustard "ticket stubs" with notched corners, aligned right.
- The input and Send button merge into one field. Send is a stamp-style ink button inside the field, and "New chat" becomes a small text link under it.
- Consent cards look like a luggage tag with a mustard edge.
- Agents list: dashed rows, with the status dot as a little buoy.

### Panels and dialogs
- Dialogs become postcards: a tape strip at the top, the title in the display face, and a stamp-style primary action.
- "How Pic thinks" gets a teal tab header to match its role.
- Close buttons use an SVG ×.

### Motion
- Buttons get a short press-down only.
- Respect `prefers-reduced-motion`.

## Checks
- Contrast stays AA: ink #2c3557 on paper, and on mustard.
- Check focus rings on every control.
- Phone (390×844) and desktop (1440×900) screenshots: chat open, dialogs open, night.
- `npm test` stays green.
