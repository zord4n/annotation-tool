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

## Self-referencing

The widget is also a project on Hermes Board: **Annotation Tool**. Feedback about the widget itself lands there.
