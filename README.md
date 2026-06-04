# Annotation Widget

Standalone embeddable annotation tool — drop one `<script>` tag on any project. Press **Shift+A** to annotate any element, type feedback, and it posts to your Hermes Board (or any webhook).

## Quick start

```html
<script src="https://zord4n.github.io/annotation-tool/widget.js"
        data-project="My Project"
        data-webhook="https://..."
        data-api-key="your-key"></script>
```

## Data attributes

| Attribute | Required | Default | Description |
|-----------|----------|---------|-------------|
| `data-project` | Yes | — | Project name on Hermes Board |
| `data-webhook` | No | Hermes Board default | Webhook endpoint URL |
| `data-api-key` | No | — | API key for webhook auth (required if auth is enabled) |
| `data-position` | No | `br` | Button position: `br`, `bl`, `tr`, `tl` |
| `data-theme` | No | `auto` | Color theme: `auto`, `light`, `dark` |
| `data-require-email` | No | off | If present, a name/email is required before sending |

## Features

- **Shift+A** to toggle annotation mode
- Click (or tap) any element to select it
- **Type picker** — choose Bug / Feature / Todo, or prefix text with `bug:`/`feature:`/`todo:` to auto-classify
- Optional **name/email** field, remembered between sessions
- **Screenshots** — attach a file, paste from the clipboard (Ctrl/⌘+V), or one-click native screen capture; sent with the report as a `screenshot` field (the backend stores/displays it)
- **Visual pins** — a numbered, color-coded marker drops on each annotated element and stays anchored as you scroll
- **Local archive** (📋 button / **Shift+L**) — every sent annotation is saved in the browser, with one-click **Copy for Claude** prompts and an open → in-progress → done status you can track
- Real **dark mode** (follows the OS, or force it with `data-theme`)
- **Touch & mobile** support with a bottom-sheet popover on small screens
- **Accessible** — dialog semantics, focus trapping, keyboard shortcuts, reduced-motion aware
- Captures page URL, viewport size, browser, and timestamp with each report
- Works on any framework (React, Svelte, Vue, plain HTML)
- Single file, zero dependencies

## How it works

1. Load the script on any page
2. User presses Shift+A (or clicks the floating button)
3. Click any element → popover appears with element info
4. Pick a type, type feedback → hits Hermes Board webhook
5. A pin marks the spot; the task appears under the project's **Feedback** area

## Archive & the `AnnotationArchive` API

Every annotation you send is **also** saved to a local archive (`localStorage`, per browser/origin) — the Hermes Board webhook flow is unchanged; the archive is additive. Open it with the **📋 button** beside the feedback button, or press **Shift+L**. Each entry has:

- **Copy** — copies a ready-to-paste Claude prompt (task, page, element selector, details, and the item's `Archive ID`)
- a **status** you cycle through open → in progress → done, plus **Copy all open** and **Clear done**

Because the archive lives in the browser, an automation or agent that can run JavaScript **in the page** (a browser-driving agent, devtools, or a pasted console snippet) can read it and confirm completion via the global API:

```js
AnnotationArchive.list()            // → all items (clones); pass 'open'|'in_progress'|'done' to filter
AnnotationArchive.get(id)           // → one item
AnnotationArchive.done(id)          // mark complete (fires an "aw:archive-change" window event)
AnnotationArchive.setStatus(id, s)  // 'open' | 'in_progress' | 'done'
AnnotationArchive.remove(id)        // delete one
AnnotationArchive.clearDone()       // remove all done items
AnnotationArchive.clear()           // wipe the archive
```

Each **Copy for Claude** prompt ends with the exact `AnnotationArchive.done('<id>')` line to run, so the agent can mark the task done when it finishes. (A coding agent that never touches the browser can't reach `localStorage`; for that workflow, back the archive with Hermes Board instead.)

## Self-referencing

The widget is also a project on Hermes Board: **Annotation Tool**. Feedback about the widget itself lands there.
