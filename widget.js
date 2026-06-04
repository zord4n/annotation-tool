/*
 * Annotation Widget — standalone embeddable annotation tool
 *
 * Drop this script on any page with data attributes:
 *   <script src="https://zord4n.github.io/annotation-tool/widget.js"
 *           data-project="My Project"
 *           data-webhook="https://..."        (defaults to Hermes Board)
 *           data-api-key="..."                 (required for webhook auth)
 *           data-position="br"                 (br|bl|tr|tl, default br)
 *           data-theme="auto"                  (auto|light|dark, default auto)
 *           data-require-email></script>       (require name/email before sending)
 *
 * Shift+A to toggle annotation mode.
 * Pick a type (Bug / Feature / Todo) or prefix text with "bug:"/"feature:"/"todo:".
 */

(function () {
  'use strict';

  // ── Config ───────────────────────────────────────────────────────────────────
  var script = document.currentScript;
  var CONFIG = {
    projectName: script.getAttribute('data-project') || 'Untitled Project',
    webhookUrl: script.getAttribute('data-webhook') || 'https://web-production-688589.up.railway.app/api/webhooks/feedback',
    apiKey: script.getAttribute('data-api-key') || '',
    position: (script.getAttribute('data-position') || 'br').toLowerCase(),
    theme: (script.getAttribute('data-theme') || 'auto').toLowerCase(),
    requireEmail: script.hasAttribute('data-require-email'),
  };

  // ── State ─────────────────────────────────────────────────────────────────────
  var state = { mode: 'idle', hoveredEl: null, draft: null, itemType: 'todo', typeLocked: false, status: 'idle', screenshot: null };
  var raf = 0;
  var pinRaf = 0;
  var rootEl = null;
  var pins = [];
  var archive = [];
  var archiveOpen = false;
  var lastFocus = null;

  // ── Helpers ───────────────────────────────────────────────────────────────────
  function getSelector(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    var parts = [];
    var cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      var sel = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift('#' + CSS.escape(cur.id)); break; }
      if (cur.className && typeof cur.className === 'string') {
        var cls = cur.className.trim().split(/\s+/).filter(function (c) { return !c.startsWith('_') && !c.startsWith('css-') && c.length > 1; }).slice(0, 2).map(function (c) { return '.' + CSS.escape(c); });
        if (cls.length) sel += cls.join('');
      }
      var parent = cur.parentElement;
      if (parent) {
        var siblings = Array.from(parent.children).filter(function (s) { return s.tagName === cur.tagName; });
        if (siblings.length > 1) sel += ':nth-child(' + (Array.from(parent.children).indexOf(cur) + 1) + ')';
      }
      parts.unshift(sel);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }

  function getText(el) { return (el.textContent || '').trim().slice(0, 120); }

  function escapeHtml(s) {
    if (!s) return '';
    var d = document.createElement('div');
    d.appendChild(document.createTextNode(s));
    return d.innerHTML;
  }

  // Detect item type from a typed prefix (used until the user picks a chip).
  function detectType(text) {
    var t = (text || '').toLowerCase();
    if (t.startsWith('bug:') || t.startsWith('bug :')) return 'bug';
    if (t.startsWith('feature:') || t.startsWith('feature :')) return 'feature';
    if (t.startsWith('todo:') || t.startsWith('todo :')) return 'todo';
    return null;
  }

  // ── UI ────────────────────────────────────────────────────────────────────────
  function createUI() {
    rootEl = document.createElement('div');
    rootEl.setAttribute('data-aw', '');
    if (CONFIG.theme === 'light' || CONFIG.theme === 'dark') rootEl.setAttribute('data-theme', CONFIG.theme);
    rootEl.style.cssText = 'all:initial;position:fixed;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.4;color:var(--aw-text);pointer-events:none';
    rootEl.innerHTML = [
      '<style>',
      // Design tokens (light defaults)
      '[data-aw]{--aw-bg:#fff;--aw-surface:#f5f5f7;--aw-surface-2:#e5e5ea;--aw-border:#e5e5ea;--aw-text:#1d1d1f;--aw-text-2:#8e8e93;--aw-text-3:#aeaeb2;--aw-accent:#0A84FF;--aw-accent-hover:#0066CC;--aw-accent-soft:rgba(10,132,255,0.15);--aw-success:#30d158;--aw-error:#ff3b30;--aw-shadow:0 8px 32px rgba(0,0,0,0.12);--aw-shadow-sm:0 2px 8px rgba(0,0,0,0.1)}',
      // Dark via system preference (only when not forced light)
      '@media (prefers-color-scheme:dark){[data-aw]:not([data-theme="light"]){--aw-bg:#1c1c1e;--aw-surface:#2c2c2e;--aw-surface-2:#3a3a3c;--aw-border:#3a3a3c;--aw-text:#f5f5f7;--aw-text-2:#98989d;--aw-text-3:#6e6e73;--aw-accent:#0A84FF;--aw-accent-hover:#409CFF;--aw-accent-soft:rgba(10,132,255,0.25);--aw-shadow:0 8px 32px rgba(0,0,0,0.5);--aw-shadow-sm:0 2px 8px rgba(0,0,0,0.4)}}',
      // Forced dark
      '[data-aw][data-theme="dark"]{--aw-bg:#1c1c1e;--aw-surface:#2c2c2e;--aw-surface-2:#3a3a3c;--aw-border:#3a3a3c;--aw-text:#f5f5f7;--aw-text-2:#98989d;--aw-text-3:#6e6e73;--aw-accent:#0A84FF;--aw-accent-hover:#409CFF;--aw-accent-soft:rgba(10,132,255,0.25);--aw-shadow:0 8px 32px rgba(0,0,0,0.5);--aw-shadow-sm:0 2px 8px rgba(0,0,0,0.4)}',
      '@keyframes aw-pulse{0%,100%{opacity:1}50%{opacity:0.5}}',
      '@keyframes aw-in{from{opacity:0;transform:translate(-50%,-46%) scale(0.96)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}',
      '@keyframes aw-fade{from{opacity:0}to{opacity:1}}',
      '.aw-highlight{position:fixed;border:2px solid var(--aw-accent);background:var(--aw-accent-soft);pointer-events:none;z-index:2147483646;border-radius:4px;transition:all 0.05s ease}',
      '.aw-backdrop{position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,0.28);pointer-events:auto;animation:aw-fade 0.18s ease}',
      '.aw-popover{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:2147483647;width:380px;max-width:90vw;background:var(--aw-bg);border:1px solid var(--aw-border);border-radius:12px;box-shadow:var(--aw-shadow);padding:20px;pointer-events:auto;animation:aw-in 0.2s cubic-bezier(0.16,1,0.3,1)}',
      '.aw-tag{font-size:14px;font-weight:600;color:var(--aw-text)}',
      '.aw-popover code{display:block;font-family:SFMono-Regular,Consolas,monospace;font-size:11px;color:var(--aw-text-2);margin-top:4px;padding:4px 8px;background:var(--aw-surface);border-radius:6px;word-break:break-all}',
      '.aw-types{display:flex;gap:6px;margin:12px 0 10px}',
      '.aw-type{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:6px 8px;border-radius:8px;font-size:12px;font-weight:500;border:1px solid var(--aw-border);background:var(--aw-surface);color:var(--aw-text-2);cursor:pointer;transition:all 0.12s ease}',
      '.aw-type:hover{color:var(--aw-text)}',
      '.aw-type[aria-pressed="true"]{background:var(--aw-accent);border-color:var(--aw-accent);color:#fff}',
      '.aw-type .aw-dot{width:8px;height:8px;border-radius:50%}',
      '.aw-type[data-t="bug"] .aw-dot{background:#ff3b30}',
      '.aw-type[data-t="feature"] .aw-dot{background:#0A84FF}',
      '.aw-type[data-t="todo"] .aw-dot{background:#8e8e93}',
      '.aw-type[aria-pressed="true"] .aw-dot{background:#fff}',
      '.aw-popover textarea{width:100%;box-sizing:border-box;background:var(--aw-surface);border:1px solid var(--aw-border);border-radius:8px;font-size:13px;padding:10px;resize:vertical;font-family:inherit;color:var(--aw-text);outline:none;min-height:60px}',
      '.aw-popover textarea:focus{border-color:var(--aw-accent);box-shadow:0 0 0 3px var(--aw-accent-soft)}',
      '.aw-popover textarea::placeholder{color:var(--aw-text-3)}',
      '.aw-author{width:100%;box-sizing:border-box;margin-top:8px;background:var(--aw-surface);border:1px solid var(--aw-border);border-radius:8px;font-size:12px;padding:8px 10px;font-family:inherit;color:var(--aw-text);outline:none}',
      '.aw-author:focus{border-color:var(--aw-accent);box-shadow:0 0 0 3px var(--aw-accent-soft)}',
      '.aw-author::placeholder{color:var(--aw-text-3)}',
      '.aw-shot{margin-top:10px}',
      '.aw-shot-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.aw-shot-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;font-size:12px;font-weight:500;cursor:pointer;background:var(--aw-surface);color:var(--aw-text-2);border:1px solid var(--aw-border);transition:all 0.15s ease}',
      '.aw-shot-btn:hover{color:var(--aw-text);border-color:var(--aw-accent)}',
      '.aw-shot-btn:focus-visible{outline:2px solid var(--aw-accent);outline-offset:2px}',
      '.aw-shot-hint{font-size:11px;color:var(--aw-text-3)}',
      '.aw-shot-preview{position:relative;display:inline-block;margin-top:10px}',
      '.aw-shot-thumb{display:block;max-height:90px;max-width:100%;border-radius:8px;border:1px solid var(--aw-border)}',
      '.aw-shot-clear{position:absolute;top:-8px;right:-8px;width:20px;height:20px;border-radius:50%;border:none;cursor:pointer;background:var(--aw-text);color:var(--aw-bg);font-size:12px;line-height:1;display:flex;align-items:center;justify-content:center;box-shadow:var(--aw-shadow-sm)}',
      '.aw-actions{display:flex;align-items:center;justify-content:space-between;margin-top:12px}',
      '.aw-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 16px;border-radius:8px;font-size:12px;font-weight:500;border:none;cursor:pointer;transition:all 0.15s ease;line-height:1}',
      '.aw-btn:disabled{opacity:0.4;cursor:default}',
      '.aw-btn:focus-visible,.aw-type:focus-visible,.aw-btn-toggle:focus-visible{outline:2px solid var(--aw-accent);outline-offset:2px}',
      '.aw-btn-primary{background:var(--aw-accent);color:#fff}',
      '.aw-btn-primary:hover:not(:disabled){background:var(--aw-accent-hover)}',
      '.aw-btn-secondary{background:var(--aw-surface);color:var(--aw-text-2);border:1px solid var(--aw-border)}',
      '.aw-btn-secondary:hover:not(:disabled){background:var(--aw-surface-2)}',
      '.aw-error{color:var(--aw-error);font-size:11px;margin-top:8px}',
      '.aw-done{color:var(--aw-success);font-size:11px;font-weight:500;margin-top:8px}',
      '.aw-btn-toggle{position:fixed;bottom:24px;right:24px;width:40px;height:40px;border-radius:50%;border:1px solid var(--aw-border);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;pointer-events:auto;z-index:2147483645;background:var(--aw-bg);color:var(--aw-text-2);box-shadow:var(--aw-shadow-sm)}',
      '.aw-btn-toggle:hover{color:var(--aw-accent);border-color:var(--aw-accent)}',
      '.aw-btn-toggle.active{background:var(--aw-accent);color:#fff;border-color:var(--aw-accent);transform:scale(1.1)}',
      '.aw-badge{position:fixed;bottom:72px;right:24px;background:var(--aw-accent);color:#fff;padding:8px 16px;border-radius:20px;font-size:12px;font-weight:600;pointer-events:none;z-index:2147483645;box-shadow:0 2px 8px rgba(0,0,0,0.15);display:flex;align-items:center;gap:6px}',
      '.aw-badge-dot{width:8px;height:8px;border-radius:50%;background:#fff;animation:aw-pulse 2s ease-in-out infinite}',
      // Pins
      '.aw-pin{position:fixed;z-index:2147483644;width:22px;height:22px;border-radius:50% 50% 50% 2px;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;cursor:pointer;pointer-events:auto;box-shadow:0 2px 6px rgba(0,0,0,0.3);transform:translateY(-100%)}',
      '.aw-pin[data-t="bug"]{background:#ff3b30}',
      '.aw-pin[data-t="feature"]{background:#0A84FF}',
      '.aw-pin[data-t="todo"]{background:#8e8e93}',
      '.aw-pin-tip{position:fixed;z-index:2147483647;max-width:220px;background:var(--aw-bg);color:var(--aw-text);border:1px solid var(--aw-border);border-radius:8px;box-shadow:var(--aw-shadow);padding:8px 10px;font-size:12px;pointer-events:none;display:none}',
      // Archive toggle button + open-count badge
      '.aw-btn-archive{position:fixed;width:40px;height:40px;border-radius:50%;border:1px solid var(--aw-border);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;pointer-events:auto;z-index:2147483645;background:var(--aw-bg);color:var(--aw-text-2);box-shadow:var(--aw-shadow-sm)}',
      '.aw-btn-archive:hover{color:var(--aw-accent);border-color:var(--aw-accent)}',
      '.aw-btn-archive:focus-visible{outline:2px solid var(--aw-accent);outline-offset:2px}',
      '.aw-count{position:absolute;top:-4px;right:-4px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--aw-error);color:#fff;font-size:10px;font-weight:700;display:none;align-items:center;justify-content:center;box-sizing:border-box}',
      // Archive panel
      '.aw-archive{position:fixed;z-index:2147483646;width:340px;max-width:92vw;max-height:70vh;display:none;flex-direction:column;background:var(--aw-bg);border:1px solid var(--aw-border);border-radius:12px;box-shadow:var(--aw-shadow);pointer-events:auto;overflow:hidden}',
      '.aw-archive-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--aw-border)}',
      '.aw-archive-head h3{margin:0;font-size:13px;font-weight:600;color:var(--aw-text);flex:1}',
      '.aw-archive-tools{display:flex;align-items:center;gap:6px;padding:8px 14px;border-bottom:1px solid var(--aw-border);flex-wrap:wrap}',
      '.aw-mini{font-size:11px;font-weight:500;padding:4px 8px;border-radius:6px;border:1px solid var(--aw-border);background:var(--aw-surface);color:var(--aw-text-2);cursor:pointer;transition:all 0.12s ease}',
      '.aw-mini:hover{color:var(--aw-text);border-color:var(--aw-accent)}',
      '.aw-mini:focus-visible{outline:2px solid var(--aw-accent);outline-offset:1px}',
      '.aw-archive-filter{font-size:11px;color:var(--aw-text-2);background:var(--aw-surface);border:1px solid var(--aw-border);border-radius:6px;padding:3px 6px;font-family:inherit}',
      '.aw-archive-list{overflow-y:auto;padding:6px;flex:1}',
      '.aw-empty{padding:24px 14px;text-align:center;color:var(--aw-text-3);font-size:12px}',
      '.aw-row{display:flex;gap:8px;padding:8px;border-radius:8px}',
      '.aw-row:hover{background:var(--aw-surface)}',
      '.aw-row.done{opacity:0.55}',
      '.aw-row.done .aw-row-title{text-decoration:line-through}',
      '.aw-row-dot{flex:0 0 8px;width:8px;height:8px;border-radius:50%;margin-top:5px}',
      '.aw-row[data-t="bug"] .aw-row-dot{background:#ff3b30}',
      '.aw-row[data-t="feature"] .aw-row-dot{background:#0A84FF}',
      '.aw-row[data-t="todo"] .aw-row-dot{background:#8e8e93}',
      '.aw-row-body{flex:1;min-width:0}',
      '.aw-row-title{font-size:12px;font-weight:500;color:var(--aw-text);word-break:break-word}',
      '.aw-row-meta{font-size:10px;color:var(--aw-text-3);margin-top:2px;display:flex;gap:6px;flex-wrap:wrap}',
      '.aw-row-actions{display:flex;gap:4px;margin-top:6px}',
      '.aw-chip{font-size:10px;font-weight:600;padding:2px 6px;border-radius:5px;border:1px solid var(--aw-border);background:var(--aw-surface);color:var(--aw-text-2);cursor:pointer}',
      '.aw-chip:hover{color:var(--aw-text);border-color:var(--aw-accent)}',
      '.aw-row-thumb{max-height:40px;border-radius:4px;border:1px solid var(--aw-border);margin-top:6px;display:block}',
      // Mobile bottom-sheet + larger touch target
      '@media (max-width:480px){.aw-popover,.aw-archive{top:auto !important;left:0 !important;right:0 !important;bottom:0 !important;transform:none;width:100%;max-width:100%;max-height:80vh;border-radius:16px 16px 0 0;animation:aw-fade 0.2s ease}.aw-btn-toggle,.aw-btn-archive{width:48px;height:48px}}',
      '@media (prefers-reduced-motion:reduce){.aw-popover,.aw-backdrop,.aw-badge-dot{animation:none}}',
      '</style>',
      '<div class="aw-highlight" id="aw-highlight" style="display:none"></div>',
      '<div class="aw-backdrop" id="aw-backdrop" style="display:none"></div>',
      '<div class="aw-popover" id="aw-popover" role="dialog" aria-modal="true" aria-label="Annotation feedback" style="display:none">',
        '<div id="aw-element-info"><div class="aw-tag" id="aw-tag"></div><code id="aw-selector"></code></div>',
        '<div class="aw-types" id="aw-types" role="group" aria-label="Feedback type">',
          '<button class="aw-type" data-t="bug" type="button" aria-pressed="false"><span class="aw-dot"></span>Bug</button>',
          '<button class="aw-type" data-t="feature" type="button" aria-pressed="false"><span class="aw-dot"></span>Feature</button>',
          '<button class="aw-type" data-t="todo" type="button" aria-pressed="false"><span class="aw-dot"></span>Todo</button>',
        '</div>',
        '<textarea id="aw-input" placeholder="What needs to change?" rows="3"></textarea>',
        '<input class="aw-author" id="aw-author" type="text" placeholder="Your name or email (optional)" autocomplete="name">',
        '<div class="aw-shot" id="aw-shot">',
          '<div class="aw-shot-row">',
            '<label class="aw-shot-btn" for="aw-file"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>Attach</label>',
            '<button class="aw-shot-btn" id="aw-capture" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>Capture screen</button>',
            '<span class="aw-shot-hint">or paste (Ctrl/⌘+V)</span>',
          '</div>',
          '<input id="aw-file" type="file" accept="image/*" style="display:none">',
          '<div class="aw-shot-preview" id="aw-shot-preview" style="display:none"><img class="aw-shot-thumb" id="aw-shot-thumb" alt="Screenshot preview"><button class="aw-shot-clear" id="aw-shot-clear" type="button" aria-label="Remove screenshot">×</button></div>',
        '</div>',
        '<div class="aw-actions">',
          '<button class="aw-btn aw-btn-secondary" id="aw-cancel" type="button">Cancel</button>',
          '<button class="aw-btn aw-btn-primary" id="aw-submit" type="button">Send feedback</button>',
        '</div>',
        '<div id="aw-status" aria-live="polite"></div>',
      '</div>',
      '<div class="aw-badge" id="aw-badge" aria-live="polite" style="display:none"><span class="aw-badge-dot"></span> Click any element to annotate</div>',
      '<div class="aw-pin-tip" id="aw-pin-tip"></div>',
      '<div class="aw-archive" id="aw-archive" role="dialog" aria-label="Annotation archive" style="display:none">',
        '<div class="aw-archive-head"><h3 id="aw-archive-title">Archive</h3><button class="aw-mini" id="aw-archive-close" type="button" aria-label="Close archive">Close</button></div>',
        '<div class="aw-archive-tools">',
          '<select class="aw-archive-filter" id="aw-archive-filter" aria-label="Filter"><option value="all">All</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option></select>',
          '<button class="aw-mini" id="aw-archive-copyall" type="button">Copy all open</button>',
          '<button class="aw-mini" id="aw-archive-cleardone" type="button">Clear done</button>',
        '</div>',
        '<div class="aw-archive-list" id="aw-archive-list"></div>',
      '</div>',
      '<button class="aw-btn-archive" id="aw-archive-btn" type="button" aria-label="Open archive (Shift+L)" title="Archive (Shift+L)">',
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
        '<span class="aw-count" id="aw-archive-count">0</span>',
      '</button>',
      '<button class="aw-btn-toggle" id="aw-toggle" type="button" aria-label="Open feedback (Shift+A)" title="Feedback (Shift+A)">',
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="12" y1="8" x2="12" y2="14"/><line x1="9" y1="11" x2="15" y2="11"/></svg>',
      '</button>',
    ].join('\n');
    document.body.appendChild(rootEl);
    applyPosition();
  }

  function $(id) { return rootEl.querySelector('#' + id); }

  // Apply data-position to the toggle button, archive button/panel, and badge.
  function applyPosition() {
    var pos = ['br', 'bl', 'tr', 'tl'].indexOf(CONFIG.position) >= 0 ? CONFIG.position : 'br';
    var vert = pos.charAt(0) === 't' ? 'top' : 'bottom';
    var horz = pos.charAt(1) === 'l' ? 'left' : 'right';
    var toggle = $('aw-toggle');
    var badge = $('aw-badge');
    var archiveBtn = $('aw-archive-btn');
    var panel = $('aw-archive');
    [toggle, badge, archiveBtn, panel].forEach(function (el) {
      el.style.top = el.style.bottom = el.style.left = el.style.right = '';
    });
    toggle.style[vert] = '24px';
    toggle.style[horz] = '24px';
    archiveBtn.style[vert] = '24px';
    archiveBtn.style[horz] = '76px'; // sit beside the toggle
    badge.style[vert] = '72px';
    badge.style[horz] = '24px';
    panel.style[vert] = '76px'; // anchored just past the buttons; grows away from the corner
    panel.style[horz] = '24px';
  }

  function setMode(m) {
    state.mode = m;
    var toggle = $('aw-toggle');
    var badge = $('aw-badge');
    var highlight = $('aw-highlight');
    if (m === 'annotating') {
      toggle.classList.add('active');
      toggle.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
      toggle.title = 'Exit (Shift+A)';
      toggle.setAttribute('aria-label', 'Exit feedback mode (Shift+A)');
      badge.style.display = 'flex';
      document.body.style.cursor = 'crosshair';
    } else {
      toggle.classList.remove('active');
      toggle.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="12" y1="8" x2="12" y2="14"/><line x1="9" y1="11" x2="15" y2="11"/></svg>';
      toggle.title = 'Feedback (Shift+A)';
      toggle.setAttribute('aria-label', 'Open feedback (Shift+A)');
      badge.style.display = 'none';
      highlight.style.display = 'none';
      closePopover();
      document.body.style.cursor = '';
      state.hoveredEl = null;
    }
  }

  function setType(type, locked) {
    state.itemType = type;
    if (locked) state.typeLocked = true;
    var btns = rootEl.querySelectorAll('.aw-type');
    Array.prototype.forEach.call(btns, function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-t') === type ? 'true' : 'false');
    });
  }

  function showPopover(draft) {
    state.draft = draft;
    state.itemType = 'todo';
    state.typeLocked = false;
    state.status = 'idle';
    setType('todo', false);
    $('aw-tag').textContent = draft.tag;
    if (draft.text) {
      $('aw-tag').innerHTML = escapeHtml(draft.tag) + ' <span style="font-weight:400;color:var(--aw-text-2)">"' + escapeHtml(draft.text.slice(0, 80)) + '"</span>';
    }
    $('aw-selector').textContent = draft.selector;
    $('aw-input').value = '';
    $('aw-author').value = (function () { try { return localStorage.getItem('aw-author') || ''; } catch (e) { return ''; } })();
    clearScreenshot();
    $('aw-status').textContent = '';
    $('aw-status').className = '';
    $('aw-highlight').style.display = 'none';
    $('aw-backdrop').style.display = 'block';
    $('aw-popover').style.display = 'block';
    updateSubmitState();
    lastFocus = document.activeElement;
    setTimeout(function () { $('aw-input').focus(); }, 60);
  }

  function closePopover() {
    if (!rootEl) return;
    $('aw-popover').style.display = 'none';
    $('aw-backdrop').style.display = 'none';
    state.draft = null;
    state.status = 'idle';
    clearScreenshot();
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }

  function updateSubmitState() {
    var hasText = ($('aw-input').value || '').trim().length > 0;
    var hasEmail = !CONFIG.requireEmail || ($('aw-author').value || '').trim().length > 0;
    $('aw-submit').disabled = !(hasText && hasEmail) || state.status === 'sending';
  }

  function submitFeedback() {
    var input = $('aw-input');
    var text = (input.value || '').trim();
    if (!text || !state.draft) return;
    var author = ($('aw-author').value || '').trim();
    if (CONFIG.requireEmail && !author) return;

    state.status = 'sending';
    $('aw-submit').disabled = true;
    $('aw-submit').textContent = 'Sending...';
    $('aw-status').textContent = '';
    $('aw-status').className = '';

    if (author) { try { localStorage.setItem('aw-author', author); } catch (e) {} }

    var itemType = state.itemType;
    var title = text.replace(/^(bug|feature|todo)\s*:\s*/i, '').slice(0, 120) || 'Feedback — ' + window.location.pathname;

    var descParts = [
      title,
      '\n\n---\n',
      '**Page:** ' + window.location.pathname + window.location.search,
    ];
    if (state.draft.selector) descParts.push('**Element:** `' + state.draft.selector + '`');
    if (state.draft.text) descParts.push('**Element text:** "' + state.draft.text + '"');
    descParts.push('**Viewport:** ' + window.innerWidth + '×' + window.innerHeight);
    descParts.push('**Browser:** ' + navigator.userAgent);
    descParts.push('**Captured:** ' + new Date().toISOString());
    if (state.screenshot) descParts.push('**Screenshot:** attached');

    var payload = {
      project_name: CONFIG.projectName,
      item_type: itemType,
      title: title,
      description: descParts.join('\n'),
      source_url: window.location.href,
      author: author || 'Annotation Widget',
      priority: itemType === 'bug' ? 'high' : 'medium',
    };
    if (state.screenshot) payload.screenshot = state.screenshot;

    fetch(CONFIG.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': CONFIG.apiKey },
      body: JSON.stringify(payload),
    })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      $('aw-status').className = 'aw-done';
      $('aw-status').textContent = '✓ Sent!';
      state.status = 'done';
      addPin(state.draft, title, itemType);
      var item = {
        type: itemType, title: title, text: text,
        selector: state.draft.selector, elementText: state.draft.text, tag: state.draft.tag,
        pageUrl: window.location.href, pagePath: window.location.pathname,
        viewport: window.innerWidth + '×' + window.innerHeight,
        thumbnail: null, sentToHermes: true,
      };
      var shot = state.screenshot;
      if (shot) makeThumb(shot, function (t) { item.thumbnail = t; addArchiveItem(item); });
      else addArchiveItem(item);
      setTimeout(closePopover, 1200);
    })
    .catch(function (err) {
      state.status = 'error';
      $('aw-status').className = 'aw-error';
      $('aw-status').textContent = 'Failed: ' + err.message;
    })
    .finally(function () {
      $('aw-submit').textContent = 'Send feedback';
      updateSubmitState();
    });
  }

  // ── Pins ──────────────────────────────────────────────────────────────────────
  function addPin(draft, text, type) {
    var el = document.createElement('div');
    el.className = 'aw-pin';
    el.setAttribute('data-t', type);
    el.textContent = String(pins.length + 1);
    var pin = { selector: draft.selector, text: text, type: type, el: el };
    el.addEventListener('mouseenter', function () { showTip(pin); });
    el.addEventListener('mouseleave', hideTip);
    rootEl.appendChild(el);
    pins.push(pin);
    repositionPins();
  }

  function showTip(pin) {
    var tip = $('aw-pin-tip');
    tip.textContent = '#' + (pins.indexOf(pin) + 1) + ' [' + pin.type + '] ' + pin.text;
    var r = pin.el.getBoundingClientRect();
    tip.style.display = 'block';
    tip.style.left = Math.min(r.left, window.innerWidth - 232) + 'px';
    tip.style.top = (r.bottom + 6) + 'px';
  }

  function hideTip() { $('aw-pin-tip').style.display = 'none'; }

  function repositionPins() {
    cancelAnimationFrame(pinRaf);
    pinRaf = requestAnimationFrame(function () {
      pins.forEach(function (pin) {
        var target = null;
        try { target = document.querySelector(pin.selector); } catch (e) {}
        if (!target) { pin.el.style.display = 'none'; return; }
        var rect = target.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) { pin.el.style.display = 'none'; return; }
        pin.el.style.display = 'flex';
        pin.el.style.left = rect.left + 'px';
        pin.el.style.top = rect.top + 'px';
      });
    });
  }

  // ── Screenshot ────────────────────────────────────────────────────────────────
  function setScreenshot(dataUrl) {
    state.screenshot = dataUrl;
    $('aw-shot-thumb').src = dataUrl;
    $('aw-shot-preview').style.display = 'inline-block';
    updateSubmitState();
  }

  function clearScreenshot() {
    state.screenshot = null;
    var preview = $('aw-shot-preview');
    if (preview) preview.style.display = 'none';
    var file = $('aw-file');
    if (file) file.value = '';
  }

  // Downscale + JPEG-compress so the payload stays bounded.
  function compressImage(srcDataUrl, cb) {
    var img = new Image();
    img.onload = function () {
      var maxW = 1280;
      var scale = Math.min(1, maxW / img.width);
      var c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      var out = c.toDataURL('image/jpeg', 0.7);
      // ~1.37 chars per byte in base64 → cap around 1.2 MB encoded.
      if (out.length > 1.65e6) out = c.toDataURL('image/jpeg', 0.5);
      cb(out);
    };
    img.onerror = function () { cb(null); };
    img.src = srcDataUrl;
  }

  function readFile(file, cb) {
    if (!file || file.type.indexOf('image/') !== 0) { cb(null); return; }
    var fr = new FileReader();
    fr.onload = function () { compressImage(fr.result, cb); };
    fr.onerror = function () { cb(null); };
    fr.readAsDataURL(file);
  }

  // Native one-click capture via the Screen Capture API (no dependencies).
  function captureScreen() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return;
    var hidden = ['aw-popover', 'aw-backdrop', 'aw-highlight', 'aw-toggle', 'aw-archive-btn', 'aw-archive'].map($);
    pins.forEach(function (p) { hidden.push(p.el); });
    var restore = function () { hidden.forEach(function (el) { if (el) el.style.visibility = ''; }); };
    hidden.forEach(function (el) { if (el) el.style.visibility = 'hidden'; });

    var opts = { video: { displaySurface: 'browser' }, preferCurrentTab: true, audio: false };
    var stream;
    Promise.resolve(navigator.mediaDevices.getDisplayMedia(opts))
      .then(function (s) {
        stream = s;
        var video = document.createElement('video');
        video.srcObject = stream;
        video.muted = true;
        return video.play().then(function () {
          return new Promise(function (resolve) {
            requestAnimationFrame(function () {
              var c = document.createElement('canvas');
              c.width = video.videoWidth;
              c.height = video.videoHeight;
              c.getContext('2d').drawImage(video, 0, 0);
              resolve(c.toDataURL('image/png'));
            });
          });
        });
      })
      .then(function (dataUrl) {
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
        restore();
        if (dataUrl) compressImage(dataUrl, function (out) { if (out) setScreenshot(out); });
      })
      .catch(function () {
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
        restore();
        $('aw-status').className = 'aw-error';
        $('aw-status').textContent = 'Screen capture unavailable — paste or attach an image instead.';
      });
  }

  // ── Archive ───────────────────────────────────────────────────────────────────
  var ARCHIVE_KEY = 'aw-archive';
  var ARCHIVE_MAX = 50;

  function loadArchive() {
    try { archive = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]') || []; }
    catch (e) { archive = []; }
    if (!Array.isArray(archive)) archive = [];
  }

  // Persist; on quota errors, shed thumbnails from the oldest items, then trim.
  function saveArchive() {
    try { localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive)); return; }
    catch (e) {}
    for (var i = archive.length - 1; i >= 0; i--) {
      if (archive[i].thumbnail) {
        archive[i].thumbnail = null;
        try { localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive)); return; } catch (e2) {}
      }
    }
    while (archive.length > 1) {
      archive.pop();
      try { localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive)); return; } catch (e3) {}
    }
  }

  function newId() { return 'aw_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // Small thumbnail (the full-size screenshot still goes to Hermes Board).
  function makeThumb(srcDataUrl, cb) {
    var img = new Image();
    img.onload = function () {
      var maxW = 320, scale = Math.min(1, maxW / img.width);
      var c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      cb(c.toDataURL('image/jpeg', 0.5));
    };
    img.onerror = function () { cb(null); };
    img.src = srcDataUrl;
  }

  function addArchiveItem(obj) {
    obj.id = newId();
    obj.createdAt = new Date().toISOString();
    obj.status = 'open';
    archive.unshift(obj);
    if (archive.length > ARCHIVE_MAX) archive = archive.slice(0, ARCHIVE_MAX);
    saveArchive();
    renderArchive();
  }

  function findItem(id) { for (var i = 0; i < archive.length; i++) if (archive[i].id === id) return archive[i]; return null; }

  function setArchiveStatus(id, status) {
    var it = findItem(id);
    if (!it || ['open', 'in_progress', 'done'].indexOf(status) < 0) return false;
    it.status = status;
    saveArchive();
    renderArchive();
    try { window.dispatchEvent(new CustomEvent('aw:archive-change', { detail: { id: id, status: status } })); } catch (e) {}
    return true;
  }

  function removeArchiveItem(id) {
    var n = archive.length;
    archive = archive.filter(function (it) { return it.id !== id; });
    if (archive.length !== n) { saveArchive(); renderArchive(); }
  }

  function openCount() { return archive.filter(function (it) { return it.status !== 'done'; }).length; }

  function relTime(iso) {
    var d = Date.now() - new Date(iso).getTime();
    var m = Math.round(d / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + 'h ago';
    return Math.round(h / 24) + 'd ago';
  }

  function copyText(text, btn) {
    var done = function () { if (btn) { var old = btn.textContent; btn.textContent = 'Copied!'; setTimeout(function () { btn.textContent = old; }, 1200); } };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else { fallbackCopy(text, done); }
  }
  function fallbackCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    rootEl.appendChild(ta); ta.select();
    try { document.execCommand('copy'); cb(); } catch (e) {}
    rootEl.removeChild(ta);
  }

  function itemPrompt(it) {
    var lines = [
      'Fix this ' + it.type + ' reported via annotation:', '',
      '**Task:** ' + it.title,
      '**Page:** ' + it.pageUrl,
    ];
    if (it.selector) lines.push('**Element:** `' + it.selector + '`');
    if (it.elementText) lines.push('**Element text:** "' + it.elementText + '"');
    if (it.text) lines.push('**Details:** ' + it.text);
    lines.push('**Viewport:** ' + it.viewport + '   **Reported:** ' + it.createdAt);
    lines.push('**Archive ID:** ' + it.id);
    lines.push('');
    lines.push('When done, mark complete by running in the page console:');
    lines.push("  AnnotationArchive.done('" + it.id + "')");
    return lines.join('\n');
  }

  function renderArchive() {
    if (!rootEl) return;
    var count = $('aw-archive-count');
    var n = openCount();
    count.textContent = String(n);
    count.style.display = n > 0 ? 'flex' : 'none';
    $('aw-archive-title').textContent = 'Archive (' + n + ' open)';
    if (!archiveOpen) return;
    var filter = $('aw-archive-filter').value;
    var list = $('aw-archive-list');
    var rows = archive.filter(function (it) { return filter === 'all' || it.status === filter; });
    if (!rows.length) { list.innerHTML = '<div class="aw-empty">No annotations yet. Annotate an element and send feedback.</div>'; return; }
    list.innerHTML = rows.map(function (it) {
      var next = it.status === 'open' ? 'in_progress' : (it.status === 'in_progress' ? 'done' : 'open');
      var label = it.status === 'open' ? 'Start' : (it.status === 'in_progress' ? 'Done' : 'Reopen');
      var thumb = it.thumbnail ? '<img class="aw-row-thumb" src="' + it.thumbnail + '" alt="">' : '';
      return '<div class="aw-row ' + (it.status === 'done' ? 'done' : '') + '" data-t="' + it.type + '" data-id="' + it.id + '">' +
        '<span class="aw-row-dot"></span>' +
        '<div class="aw-row-body">' +
          '<div class="aw-row-title">' + escapeHtml(it.title) + '</div>' +
          '<div class="aw-row-meta"><span>' + it.type + '</span><span>' + it.status.replace('_', ' ') + '</span><span>' + relTime(it.createdAt) + '</span></div>' +
          thumb +
          '<div class="aw-row-actions">' +
            '<button class="aw-chip" data-act="copy">Copy</button>' +
            '<button class="aw-chip" data-act="cycle" data-next="' + next + '">' + label + '</button>' +
            '<button class="aw-chip" data-act="delete">Delete</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function toggleArchive(force) {
    archiveOpen = (typeof force === 'boolean') ? force : !archiveOpen;
    $('aw-archive').style.display = archiveOpen ? 'flex' : 'none';
    if (archiveOpen) renderArchive();
  }

  // Public API so a browser-driving agent (or console snippet) can read/confirm tasks.
  function exposeApi() {
    var clone = function (it) { return JSON.parse(JSON.stringify(it)); };
    window.AnnotationArchive = {
      list: function (filter) { return archive.filter(function (it) { return !filter || it.status === filter; }).map(clone); },
      get: function (id) { var it = findItem(id); return it ? clone(it) : null; },
      setStatus: function (id, status) { return setArchiveStatus(id, status); },
      done: function (id) { return setArchiveStatus(id, 'done'); },
      remove: function (id) { removeArchiveItem(id); },
      clearDone: function () { archive = archive.filter(function (it) { return it.status !== 'done'; }); saveArchive(); renderArchive(); },
      clear: function () { archive = []; saveArchive(); renderArchive(); },
    };
  }

  // ── Event binding ─────────────────────────────────────────────────────────────
  function initEvents() {
    // Keyboard: Shift+A toggle, Escape close, Tab trap inside popover
    document.addEventListener('keydown', function (e) {
      if (e.key === 'A' && e.shiftKey && !(e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setMode(state.mode === 'idle' ? 'annotating' : 'idle');
      }
      if (e.key === 'L' && e.shiftKey && !(e.metaKey || e.ctrlKey)) {
        var t = e.target;
        if (!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) {
          e.preventDefault();
          toggleArchive();
        }
      }
      if (e.key === 'Escape' && state.draft) closePopover();
      else if (e.key === 'Escape' && archiveOpen) toggleArchive(false);
      if (e.key === 'Tab' && state.draft) trapFocus(e);
    });

    // Pointer move → highlight (covers mouse, touch, pen)
    document.addEventListener('pointermove', function (e) {
      if (state.mode !== 'annotating' || state.draft) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        var el = document.elementFromPoint(e.clientX, e.clientY);
        if (el && el !== document.body && el !== document.documentElement && !el.closest('[data-aw]')) {
          state.hoveredEl = el;
          var rect = el.getBoundingClientRect();
          var hl = $('aw-highlight');
          hl.style.display = 'block';
          hl.style.top = rect.top + 'px';
          hl.style.left = rect.left + 'px';
          hl.style.width = rect.width + 'px';
          hl.style.height = rect.height + 'px';
        }
      });
    });

    // Pointer down → select element (tap or click)
    document.addEventListener('pointerdown', function (e) {
      if (state.mode !== 'annotating' || state.draft) return;
      if (e.target.closest('[data-aw]')) return;
      e.preventDefault();
      e.stopPropagation();
      var el = document.elementFromPoint(e.clientX, e.clientY) || e.target;
      if (!el || el.closest('[data-aw]')) return;
      showPopover({
        selector: getSelector(el),
        text: getText(el),
        tag: el.tagName.toLowerCase(),
      });
    }, true);

    // Suppress the click that follows a selecting pointerdown
    document.addEventListener('click', function (e) {
      if (state.mode === 'annotating' && state.draft && !e.target.closest('[data-aw]')) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    // Toggle button
    $('aw-toggle').addEventListener('click', function () {
      setMode(state.mode === 'idle' ? 'annotating' : 'idle');
    });

    // Archive: open/close, filter, copy-all, clear-done, and delegated row actions
    $('aw-archive-btn').addEventListener('click', function () { toggleArchive(); });
    $('aw-archive-close').addEventListener('click', function () { toggleArchive(false); });
    $('aw-archive-filter').addEventListener('change', renderArchive);
    $('aw-archive-copyall').addEventListener('click', function () {
      var open = archive.filter(function (it) { return it.status !== 'done'; });
      if (!open.length) return;
      var text = open.map(function (it, i) { return (i + 1) + '. ' + itemPrompt(it); }).join('\n\n---\n\n');
      copyText(text, this);
    });
    $('aw-archive-cleardone').addEventListener('click', function () {
      archive = archive.filter(function (it) { return it.status !== 'done'; });
      saveArchive(); renderArchive();
    });
    $('aw-archive-list').addEventListener('click', function (e) {
      var btn = e.target.closest('.aw-chip');
      if (!btn) return;
      var row = e.target.closest('.aw-row');
      if (!row) return;
      var id = row.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      if (act === 'copy') { var it = findItem(id); if (it) copyText(itemPrompt(it), btn); }
      else if (act === 'cycle') setArchiveStatus(id, btn.getAttribute('data-next'));
      else if (act === 'delete') removeArchiveItem(id);
    });

    // Type chips
    Array.prototype.forEach.call(rootEl.querySelectorAll('.aw-type'), function (btn) {
      btn.addEventListener('click', function () { setType(btn.getAttribute('data-t'), true); });
    });

    // Backdrop click → cancel
    $('aw-backdrop').addEventListener('click', closePopover);

    // Popover buttons
    $('aw-cancel').addEventListener('click', closePopover);
    $('aw-submit').addEventListener('click', submitFeedback);

    // Screenshot: file attach, native capture, paste, remove
    $('aw-file').addEventListener('change', function (e) {
      readFile(e.target.files && e.target.files[0], function (out) { if (out) setScreenshot(out); });
    });
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      $('aw-capture').addEventListener('click', captureScreen);
    } else {
      $('aw-capture').style.display = 'none';
    }
    $('aw-shot-clear').addEventListener('click', clearScreenshot);
    document.addEventListener('paste', function (e) {
      if (!state.draft || !e.clipboardData) return;
      var items = e.clipboardData.items || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image/') === 0) {
          e.preventDefault();
          readFile(items[i].getAsFile(), function (out) { if (out) setScreenshot(out); });
          break;
        }
      }
    });

    // Input: live type detection + submit gating
    $('aw-input').addEventListener('input', function () {
      if (!state.typeLocked) {
        var detected = detectType($('aw-input').value);
        if (detected) setType(detected, false);
      }
      updateSubmitState();
    });
    $('aw-author').addEventListener('input', updateSubmitState);

    // Enter to submit (Shift+Enter = newline)
    $('aw-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.shiftKey) return;
      if (e.key === 'Enter') { e.preventDefault(); submitFeedback(); }
    });

    // Keep pins anchored to their elements
    window.addEventListener('scroll', repositionPins, true);
    window.addEventListener('resize', repositionPins);
  }

  // Trap Tab focus within the open popover.
  function trapFocus(e) {
    var focusables = $('aw-popover').querySelectorAll('button,textarea,input,[tabindex]:not([tabindex="-1"])');
    focusables = Array.prototype.filter.call(focusables, function (el) { return !el.disabled && el.offsetParent !== null; });
    if (!focusables.length) return;
    var first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // ── Init ──────────────────────────────────────────────────────────────────────
  function boot() {
    loadArchive();
    createUI();
    initEvents();
    exposeApi();
    renderArchive(); // sets the open-count badge from persisted items
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
