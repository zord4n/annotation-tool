# Annotation Widget — PRD

## Status

- **Owner:** Annotation Widget
- **Type:** Standalone embeddable JS widget (vanilla, zero deps)
- **Ship:** Single-file `widget.js` + `index.html` demo + `README.md`

---

## 1. Goals

Fix concrete UX gaps and add essential features that users expect from a feedback/annotation tool. The widget should feel complete for a v1 without scope-creeping into a platform.

---

## 2. Desired Features

### 2.1 Pin Dismissal (Remove Pins)

**Why**
Once a pin is dropped there is no way to remove it. Test runs and mistaken annotations accumulate debris on the page.

**Spec**

- Clicking a pin shows a tooltip with the annotation text (already done).
- The tooltip includes a **Remove** / **×** button.
- Clicking Remove deletes the pin from the DOM, removes it from the `pins[]` array, and re-numbers remaining pins (1-based, contiguous).
- If pin persistence is enabled (2.3), the removal is also written to localStorage so it survives reload.

**Out of scope**
- Batch remove / "clear all" (nice-to-have, defer).

### 2.2 Annotation List View

**Why**
Pins are scattered across the page. There is no way to see every annotation at once, review feedback, or jump to a specific pin without hunting visually.

**Spec**

- A toggleable **list panel** is added to the widget UI (e.g., a new icon on the floating button or a "Show list" button inside the popover).
- The panel slides in from the side (or bottom on mobile) and shows all pins as a scrollable list.
- Each list item shows:
  - Pin number
  - Color-coded type badge (Bug / Feature / Todo)
  - Truncated annotation text
  - Element selector (monospace, small)
- Clicking a list item **scrolls the page** to the annotated element and briefly highlights it.
- The panel closes when annotation mode exits or the user taps outside it.

**Out of scope**
- Sorting, filtering, search, export.

### 2.3 Pin Persistence Across Navigation (localStorage)

**Why**
Pins vanish on page refresh or SPA route change. Users expect annotations to stick around during a session.

**Spec**

- On every add (`addPin`) and remove (`removePin`), serialize the pins array to `localStorage` under key `aw-pins-<project-name>` (or `aw-pins`).
- On widget init, restore pins from localStorage and re-draw them.
- Each pin record stores: `selector`, `text`, `type` (bug/feature/todo), `timestamp`, `url` (the page URL at time of creation).
- Pins are only restored if the current URL matches the stored `url` (avoids showing cross-page pins in single-page apps; the SPA case is handled in 2.3.1).
- On `scroll`/`resize`, run pin re-anchoring as currently done (already works for persisted pins too).

**2.3.1 SPA / client-side routing**

- Debounce (300 ms) a `popstate` / History API listener. On route change, re-read localStorage and re-draw pins matching the new pathname. Pins whose `url` does not match the current path are hidden but kept in storage.

**Edge cases**

- `localStorage` unavailable (private browsing, quota) → silently degrade; pins are in-memory only.
- Stale selectors after DOM changes → pin is hidden (already handled by `repositionPins` which hides when `querySelector` fails).
- `localStorage` quota exceeded → oldest pins are evicted one at a time until the write succeeds.

### 2.4 Clicks Not Swallowed in Annotation Mode

**Why**
Currently, the `pointerdown` listener (line 502, `{capture: true}`) calls `e.preventDefault()` + `e.stopPropagation()` on **every** click in annotation mode. This breaks:
- Form controls (inputs, selects, buttons)
- Links (`<a>` elements)
- Custom interactive elements (sliders, dropdowns, draggables)

**Spec**

- **Do not** call `preventDefault` or `stopPropagation` unconditionally on `pointerdown`.
- Instead, use a *deferred selection* approach:
  - On `pointerdown`, record the target element.
  - On `pointerup`, if the target is not a form control, link, or otherwise interactive, trigger the annotation popover.
  - If the target **is** interactive (natively focusable/clickable), let the event propagate normally and ignore it for annotation purposes.
- "Interactive" heuristic: elements matching `input, textarea, select, button, a[href], [contenteditable], [tabindex]` plus any element with a `click` or `pointerdown` handler attached by the page (checked via `getEventListeners` if available, otherwise the tag/attribute check is sufficient).
- The user can still annotate an interactive element by holding a modifier key (e.g., **Shift+click**) to force-annotate even on interactive targets.

---

## 3. Documentation & Flow

### 3.1 Screenshot → Hermes Board Flow (Expected)

The screenshot feature is already implemented:

1. User captures/pastes/attaches a screenshot in the popover.
2. The image is downscaled (max 1280 px wide) and JPEG-compressed at 70% quality client-side.
3. The resulting data URL is included as `payload.screenshot` in the POST body.
4. The POST is sent to the configured webhook (defaults to Hermes Board webhook endpoint).
5. The Hermes Board backend stores the screenshot and displays it alongside the feedback item.

This flow is the **canonical path** for screenshots and should be documented as such in README.

### 3.2 Missing Config Validation

**Current behavior:**
- `data-project` defaults to `'Untitled Project'` (silent fallback, easy to miss).
- `data-api-key` defaults to `''` (empty string — API calls may 401 without any feedback to the user).

**Spec**

- On init, check that `data-project` is present and non-empty. If missing, log a console warning:
  ```
  [Annotation Widget] data-project is required. Set it on the <script> tag, e.g. data-project="My Project"
  ```
- If `data-api-key` is missing/empty and the webhook is not a known public endpoint that skips auth, log a console warning:
  ```
  [Annotation Widget] data-api-key is missing — API calls may be rejected. Set data-api-key="your-key".
  ```
- Optionally, show a small unobtrusive toast on the page (in the widget UI) for 5 seconds on init if either is missing, so integrators notice even without devtools open.

---

## 4. Non-Goals (explicitly deferred)

- Multi-user / auth / role-based access
- Collaborative real-time annotations
- Export / CSV / PDF
- Pin color / icon customization
- Undo / redo
- Rich text formatting in annotation input
- Server-side persistence (the webhook is the server)
