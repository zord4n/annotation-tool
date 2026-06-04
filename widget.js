/*
 * Annotation Widget — standalone embeddable annotation tool
 *
 * Drop this script on any page with data attributes:
 *   <script src="https://zord4n.github.io/annotation-tool/widget.js"
 *           data-project="My Project"
 *           data-webhook="https://..."        (defaults to Hermes Board)
 *           data-api-key="..."                 (required for webhook auth)
 *           data-position="br"></script>       (br|bl|tr|tl, default br)
 *
 * Shift+A to toggle annotation mode.
 * Write "bug:", "feature:", or "todo:" to classify.
 */

(function () {
  'use strict';

  // ── Config ───────────────────────────────────────────────────────────────────
  var script = document.currentScript;
  var CONFIG = {
    projectName: script.getAttribute('data-project') || 'Untitled Project',
    webhookUrl: script.getAttribute('data-webhook') || 'https://web-production-688589.up.railway.app/api/webhooks/feedback',
    apiKey: script.getAttribute('data-api-key') || '',
    position: script.getAttribute('data-position') || 'br',
  };

  // ── State ─────────────────────────────────────────────────────────────────────
  var state = { mode: 'idle', hoveredEl: null, draft: null, feedbackText: '', status: 'idle', errorMsg: '' };
  var raf = 0;
  var rootEl = null;
  var textareaEl = null;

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

  function captureScreenshot(cb) {
    try {
      var c = document.createElement('canvas');
      var w = window.innerWidth, h = window.innerHeight;
      c.width = Math.min(w * 0.5, 1920);
      c.height = Math.min(h * 0.5, 1080);
      var ctx = c.getContext('2d');
      ctx.scale(c.width / w, c.height / h);
      ctx.drawWindow ? ctx.drawWindow(window, 0, 0, w, h, 'rgb(255,255,255)') : cb(null);
      cb(c.toDataURL('image/jpeg', 0.7));
    } catch (e) { cb(null); }
  }

  function escapeHtml(s) {
    if (!s) return '';
    var d = document.createElement('div');
    d.appendChild(document.createTextNode(s));
    return d.innerHTML;
  }

  // ── UI ────────────────────────────────────────────────────────────────────────
  function createUI() {
    rootEl = document.createElement('div');
    rootEl.setAttribute('data-aw', '');
    rootEl.style.cssText = 'all:initial;position:fixed;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.4;color:#1d1d1f;pointer-events:none';
    rootEl.innerHTML = [
      '<style>',
      '@keyframes aw-pulse{0%,100%{opacity:1}50%{opacity:0.5}}',
      '.aw-highlight{position:fixed;border:2px solid #0A84FF;background:rgba(10,132,255,0.08);pointer-events:none;z-index:2147483646;border-radius:4px;transition:all 0.05s ease}',
      '.aw-popover{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:2147483647;width:380px;max-width:90vw;background:#fff;border:1px solid #e5e5ea;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,0.12);padding:20px;pointer-events:auto}',
      '.aw-popover code{display:block;font-family:SFMono-Regular,Consolas,monospace;font-size:11px;color:#8e8e93;margin-top:4px;padding:4px 8px;background:#f5f5f7;border-radius:6px;word-break:break-all}',
      '.aw-popover textarea{width:100%;box-sizing:border-box;background:#f5f5f7;border:1px solid #e5e5ea;border-radius:8px;font-size:13px;padding:10px;resize:vertical;font-family:inherit;color:#1d1d1f;outline:none;min-height:60px}',
      '.aw-popover textarea:focus{border-color:#0A84FF;box-shadow:0 0 0 3px rgba(10,132,255,0.15)}',
      '.aw-popover textarea::placeholder{color:#aeaeb2}',
      '.aw-actions{display:flex;align-items:center;justify-content:space-between;margin-top:12px}',
      '.aw-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 16px;border-radius:8px;font-size:12px;font-weight:500;border:none;cursor:pointer;transition:all 0.15s ease;line-height:1}',
      '.aw-btn:disabled{opacity:0.4;cursor:default}',
      '.aw-btn-primary{background:#0A84FF;color:#fff}',
      '.aw-btn-primary:hover:not(:disabled){background:#0066CC}',
      '.aw-btn-secondary{background:#f5f5f7;color:#8e8e93;border:1px solid #e5e5ea}',
      '.aw-btn-secondary:hover:not(:disabled){background:#e5e5ea}',
      '.aw-error{color:#ff3b30;font-size:11px;margin-top:8px}',
      '.aw-done{color:#30d158;font-size:11px;font-weight:500;margin-top:8px}',
      '.aw-btn-toggle{position:fixed;bottom:24px;right:24px;width:40px;height:40px;border-radius:50%;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;pointer-events:auto;z-index:2147483645;background:#fff;border:1px solid #e5e5ea;color:#8e8e93;box-shadow:0 2px 8px rgba(0,0,0,0.1)}',
      '.aw-btn-toggle:hover{color:#0A84FF;border-color:#0A84FF}',
      '.aw-btn-toggle.active{background:#0A84FF;color:#fff;border-color:#0A84FF;transform:scale(1.1)}',
      '.aw-badge{position:fixed;bottom:72px;right:24px;background:#0A84FF;color:#fff;padding:8px 16px;border-radius:20px;font-size:12px;font-weight:600;pointer-events:none;z-index:2147483645;box-shadow:0 2px 8px rgba(0,0,0,0.15);display:flex;align-items:center;gap:6px}',
      '.aw-badge-dot{width:8px;height:8px;border-radius:50%;background:#fff;animation:aw-pulse 2s ease-in-out infinite}',
      '</style>',
      '<div class="aw-highlight" id="aw-highlight" style="display:none"></div>',
      '<div class="aw-popover" id="aw-popover" style="display:none">',
        '<div id="aw-element-info"><div class="aw-tag" id="aw-tag"></div><code id="aw-selector"></code></div>',
        '<textarea id="aw-input" placeholder="What needs to change? (prefix with bug:/feature:)" rows="3"></textarea>',
        '<div class="aw-actions">',
          '<button class="aw-btn aw-btn-secondary" id="aw-cancel">Cancel</button>',
          '<button class="aw-btn aw-btn-primary" id="aw-submit">Send feedback</button>',
        '</div>',
        '<div id="aw-status"></div>',
      '</div>',
      '<div class="aw-badge" id="aw-badge" style="display:none"><span class="aw-badge-dot"></span> Click any element to annotate</div>',
      '<button class="aw-btn-toggle" id="aw-toggle" title="Feedback (Shift+A)">',
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="12" y1="8" x2="12" y2="14"/><line x1="9" y1="11" x2="15" y2="11"/></svg>',
      '</button>',
    ].join('\n');
    document.body.appendChild(rootEl);
  }

  function $(id) { return rootEl.querySelector('#' + id); }

  function setMode(m) {
    state.mode = m;
    var toggle = $('aw-toggle');
    var badge = $('aw-badge');
    var highlight = $('aw-highlight');
    if (m === 'annotating') {
      toggle.classList.add('active');
      toggle.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
      toggle.title = 'Exit (Shift+A)';
      badge.style.display = 'flex';
      document.body.style.cursor = 'crosshair';
    } else {
      toggle.classList.remove('active');
      toggle.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="12" y1="8" x2="12" y2="14"/><line x1="9" y1="11" x2="15" y2="11"/></svg>';
      toggle.title = 'Feedback (Shift+A)';
      badge.style.display = 'none';
      highlight.style.display = 'none';
      $('aw-popover').style.display = 'none';
      document.body.style.cursor = '';
      state.hoveredEl = null;
      state.draft = null;
      state.feedbackText = '';
      state.status = 'idle';
    }
  }

  function showPopover(draft) {
    state.draft = draft;
    state.feedbackText = '';
    state.status = 'idle';
    $('aw-tag').textContent = draft.tag;
    if (draft.text) {
      $('aw-tag').innerHTML = draft.tag + ' <span style="font-weight:400;color:#8e8e93">"' + escapeHtml(draft.text.slice(0, 80)) + '"</span>';
    }
    $('aw-selector').textContent = draft.selector;
    $('aw-input').value = '';
    $('aw-popover').style.display = 'block';
    $('aw-status').textContent = '';
    $('aw-highlight').style.display = 'none';
    setTimeout(function () { $('aw-input').focus(); }, 100);
  }

  function closePopover() {
    $('aw-popover').style.display = 'none';
    state.draft = null;
    state.feedbackText = '';
    state.status = 'idle';
  }

  function submitFeedback() {
    var input = $('aw-input');
    var text = (input.value || '').trim();
    if (!text || !state.draft) return;

    state.status = 'sending';
    $('aw-submit').disabled = true;
    $('aw-submit').textContent = 'Sending...';
    $('aw-status').textContent = '';

    var itemType = 'todo';
    var t = text.toLowerCase();
    if (t.startsWith('bug:') || t.startsWith('bug :')) itemType = 'bug';
    else if (t.startsWith('feature:') || t.startsWith('feature :')) itemType = 'feature';
    else if (t.startsWith('todo:') || t.startsWith('todo :')) itemType = 'todo';

    var title = text.replace(/^(bug|feature|todo)\s*:\s*/i, '').slice(0, 120) || 'Feedback — ' + window.location.pathname;

    var descParts = [
      title,
      '\n\n---\n',
      '**Page:** ' + window.location.pathname + window.location.search,
    ];
    if (state.draft.selector) descParts.push('**Element:** `' + state.draft.selector + '`');
    if (state.draft.text) descParts.push('**Element text:** "' + state.draft.text + '"');

    fetch(CONFIG.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': CONFIG.apiKey },
      body: JSON.stringify({
        project_name: CONFIG.projectName,
        item_type: itemType,
        title: title,
        description: descParts.join('\n'),
        source_url: window.location.href,
        author: 'Annotation Widget',
        priority: itemType === 'bug' ? 'high' : 'medium',
      }),
    })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      $('aw-status').className = 'aw-done';
      $('aw-status').textContent = '✓ Sent!';
      state.status = 'done';
      setTimeout(closePopover, 1500);
    })
    .catch(function (err) {
      state.status = 'error';
      $('aw-status').className = 'aw-error';
      $('aw-status').textContent = 'Failed: ' + err.message;
    })
    .finally(function () {
      $('aw-submit').disabled = false;
      $('aw-submit').textContent = 'Send feedback';
    });
  }

  // ── Event binding ─────────────────────────────────────────────────────────────
  function initEvents() {
    // Keyboard: Shift+A
    document.addEventListener('keydown', function (e) {
      if (e.key === 'A' && e.shiftKey && !(e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setMode(state.mode === 'idle' ? 'annotating' : 'idle');
      }
      if (e.key === 'Escape' && state.draft) closePopover();
    });

    // Mouse move → highlight
    document.addEventListener('mousemove', function (e) {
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

    // Click → select element
    document.addEventListener('click', function (e) {
      if (state.mode !== 'annotating' || state.draft) return;
      if (e.target.closest('[data-aw]')) return;
      e.preventDefault();
      e.stopPropagation();
      var el = e.target;
      showPopover({
        selector: getSelector(el),
        text: getText(el),
        tag: el.tagName.toLowerCase(),
      });
    }, true);

    // Toggle button
    $('aw-toggle').addEventListener('click', function () {
      setMode(state.mode === 'idle' ? 'annotating' : 'idle');
    });

    // Popover buttons
    $('aw-cancel').addEventListener('click', closePopover);
    $('aw-submit').addEventListener('click', submitFeedback);

    // Enter to submit
    $('aw-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.shiftKey) return; // shift+enter = newline
      if (e.key === 'Enter') { e.preventDefault(); submitFeedback(); }
    });
  }

  // ── Init ──────────────────────────────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { createUI(); initEvents(); });
  } else {
    createUI();
    initEvents();
  }
})();
