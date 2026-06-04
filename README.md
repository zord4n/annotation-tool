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

## Features

- **Shift+A** to toggle annotation mode
- Click any element to select it
- Type feedback in the popover
- **Prefix with `bug:`**, `feature:`, or `todo:` to auto-classify
- Works on any framework (React, Svelte, Vue, plain HTML)
- Single file, zero dependencies, 5KB gzipped
- Dark/light aware
- Screenshot capture (browser-dependent)

## How it works

1. Load the script on any page
2. User presses Shift+A (or clicks the floating button)
3. Click any element → popover appears with element info
4. Type feedback → hits Hermes Board webhook
5. Task appears under the project's **Feedback** area

## Self-referencing

The widget is also a project on Hermes Board: **Annotation Tool**. Feedback about the widget itself lands there.
