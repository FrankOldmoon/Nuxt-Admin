import { ref, computed, inject, unref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { KATEX_INLINE_STYLE, GX_P2_SCRIPT, GX_BASE_STYLES } from './htmlBlockSharedAssets'
import { KEY_TERMS_CONTEXT, KEY_TERMS_SKIP } from '~/composables/useKeyTerms'

export interface HtmlRenderProps {
  node?: any
}

// Deterministic short hash (must match between SSR and client to avoid a
// hydration mismatch on the iframe srcdoc attribute).
function hashString(text: string) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}


function buildKeyTermScript(payload: string, tokenValue: string): string {
  const body = String.raw`(function () {
  var TERMS = ${payload};
  if (!TERMS || !TERMS.length) return;
  var TOKEN = ${JSON.stringify(tokenValue)};
  var CJK = /[\u3400-\u9FFF\uF900-\uFAFF]/;
  var BY = {};
  TERMS.forEach(function (item) {
    if (!item || !item.t || !item.i) return;
    BY[String(item.t).toLowerCase()] = item;
  });
  function esc(value) {
        return String(value).replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
  }
  var sorted = TERMS.slice().sort(function (a, b) { return String(b.t).length - String(a.t).length; });
  var alternatives = sorted.map(function (item) {
    var term = String(item.t);
    var hasCjk = CJK.test(term);
    var escaped = esc(term);
    var prefix = !hasCjk && /^[\p{L}\p{N}]/u.test(term) ? '(?<![\\p{L}\\p{N}])' : '';
    var canPlural = !hasCjk && /[A-Za-z]$/.test(term) && !/[sxz]$/i.test(term);
    var plural = canPlural ? 's?' : '';
    var tail = !hasCjk ? '(?![\\p{L}\\p{N}])' : '';
    return prefix + escaped + plural + tail;
  });
  var regex;
  try {
    regex = new RegExp(alternatives.join('|'), 'giu');
  } catch (err) {
    return;
  }
  function lookup(matched) {
    var lower = matched.toLowerCase();
    if (BY[lower]) return BY[lower];
    if (lower.charAt(lower.length - 1) === 's') {
      var base = BY[lower.slice(0, -1)];
      if (base) return base;
    }
    return null;
  }
  var SKIP_TAGS = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1,
    BUTTON: 1, CODE: 1, PRE: 1, KBD: 1, SAMP: 1, SVG: 1, CANVAS: 1, IFRAME: 1
  };
  function shouldSkipElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SKIP_TAGS[el.tagName]) return true;
    if (el.classList && el.classList.contains('key-term')) return true;
    if (el.hasAttribute && el.hasAttribute('data-keyterm-skip')) return true;
    return false;
  }
  function decorateTextNode(node) {
    var parent = node.parentNode;
    if (!parent || parent.nodeType !== 1) return;
    if (shouldSkipElement(parent)) return;
    if (parent.closest && parent.closest('.key-term, [data-keyterm-skip], script, style, code, pre, button, input, textarea, select, option, svg, kbd, samp')) return;
    var text = node.nodeValue;
    if (!text || text.length < 2) return;
    regex.lastIndex = 0;
    var matches = [];
    var match;
    while ((match = regex.exec(text)) !== null) {
      if (!match[0].length) { regex.lastIndex++; continue; }
      var term = lookup(match[0]);
      if (term) matches.push({ start: match.index, end: match.index + match[0].length, term: term });
    }
    if (!matches.length) return;
    var fragment = document.createDocumentFragment();
    var last = 0;
    matches.forEach(function (item) {
      if (item.start > last) fragment.appendChild(document.createTextNode(text.slice(last, item.start)));
      var span = document.createElement('span');
      span.className = 'key-term';
      span.setAttribute('data-keyterm-id', item.term.i);
      span.setAttribute('data-keyterm-term', item.term.t);
      span.textContent = text.slice(item.start, item.end);
      fragment.appendChild(span);
      last = item.end;
    });
    if (last < text.length) fragment.appendChild(document.createTextNode(text.slice(last)));
    parent.replaceChild(fragment, node);
  }
  function walk(node) {
    if (!node) return;
    if (node.nodeType === 3) { decorateTextNode(node); return; }
    if (node.nodeType !== 1) return;
    if (shouldSkipElement(node)) return;
    var children = Array.prototype.slice.call(node.childNodes || []);
    for (var i = 0; i < children.length; i++) walk(children[i]);
  }
  var observer = new MutationObserver(function () { schedule(); });
  var timer = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; decorate(); }, 80);
  }
  function decorate() {
    if (!document.body) return;
    observer.disconnect();
    try { walk(document.body); } catch (err) {}
    observer.observe(document.body, { childList: true, subtree: true });
  }
  var activeEl = null;
  function hideTip() {
    activeEl = null;
    try { parent.postMessage({ type: 'html-keyterm-hide', token: TOKEN }, '*'); } catch (err) {}
  }
  function emitHover(el) {
    activeEl = el;
    var r = el.getBoundingClientRect();
    try {
      parent.postMessage({
        type: 'html-keyterm-hover',
        token: TOKEN,
        id: el.getAttribute('data-keyterm-id'),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
      }, '*');
    } catch (err) {}
  }
  document.addEventListener('pointerover', function (event) {
    var target = event.target;
    var el = target && target.closest ? target.closest('.key-term') : null;
    if (!el) return;
    if (el === activeEl) return;
    emitHover(el);
  }, true);
  document.addEventListener('pointerout', function (event) {
    var target = event.target;
    var el = target && target.closest ? target.closest('.key-term') : null;
    if (!el || el !== activeEl) return;
    var related = event.relatedTarget;
    if (related && el.contains(related)) return;
    hideTip();
  }, true);
  window.addEventListener('scroll', hideTip, true);
  window.addEventListener('resize', hideTip);
  document.addEventListener('pointerdown', hideTip, true);
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    if (document.readyState === 'complete') decorate();
    else window.addEventListener('load', function () { decorate(); });
  }
})();`
  return '<script>' + body + '</scr' + 'ipt>'
}

export function useHtmlRender(props: HtmlRenderProps) {
  const contentBox = ref<any>(null)
  const autoHeight = ref(500)
  const isFullscreen = ref(false)
  const keyTermsRef = inject(KEY_TERMS_CONTEXT, null)
  const keyTermsSkipRef = inject(KEY_TERMS_SKIP, null)

  // Glossary terms embedded in the sandboxed iframe so hover tips work inside
  // htmlBlocks too. The iframe only needs each term's text + registry id; the
  // tooltip itself still renders in the parent document.
  const keyTermPayload = computed(() => {
    if (unref(keyTermsSkipRef)) return '[]'
    const ctx = unref(keyTermsRef)
    if (!ctx) return '[]'
    const items = (ctx.terms || [])
      .filter(term => term && term.id && term.term)
      .map(term => ({ t: term.term, i: term.id }))
    if (!items.length) return '[]'
    return JSON.stringify(items).replace(/</g, '\\u003c')
  })

  // htmlBlock stores its source in `attrs.html`; the legacy vue/html node
  // stores it in `attrs.content`. Support both with the same renderer.
  const userHtml = computed(() => {
    const attrs = props.node?.attrs
    return String(attrs?.html ?? attrs?.content ?? '')
  })

  // Tag messages from this block's iframe so height reports only update
  // their own block (and still work when the browser does not expose a
  // matching event.source for sandboxed iframes).
  const token = computed(() => `gxh-${hashString(userHtml.value)}`)
  // Manually set height: overrides the auto height when > 0
  const fixedHeight = computed(() => {
    const h = Number(props.node?.attrs?.height)
    return h > 0 ? h : 0
  })
  // Display height = manual height or content auto height
  const iframeHeight = computed(() => fixedHeight.value > 0 ? fixedHeight.value : autoHeight.value)

  /** Build the iframe srcdoc: wrap in a base HTML document + height reporting script */
  const iframeContent = computed(() => {
    const html = userHtml.value
    // Use as-is if already a full HTML document
    const isFullDoc = /<html[\s>]/i.test(html) || /<!DOCTYPE/i.test(html)
    if (isFullDoc) return html
    // Shared .gx base CSS variants are referenced by marker comments instead of
    // being duplicated inside every block payload.
    const baseCss = [...new Set([...html.matchAll(/<!--GX_BASE:(\d+)-->/g)].map(m => Number(m[1])))]
      .map(index => GX_BASE_STYLES[index] ?? '')
      .filter(Boolean)
      .join('\n')
    const bodyHtml = html.replace(/<!--GX_BASE:\d+-->/g, '')

    return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
* { box-sizing: border-box; }
img { max-width: 100%; height: auto; }
body { margin: 0; padding: 8px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.gx-p2-self, .gx-p2-score, .gx-p2-feedback, .gx-check-list, .gx-check-progress { display: none !important; }
.key-term { cursor: help; border-radius: 3px; text-decoration-line: underline; text-decoration-style: dotted; text-decoration-thickness: 1.5px; text-underline-offset: 3px; text-decoration-color: rgba(0, 161, 85, 0.65); transition: background-color 0.15s ease; }
.key-term:hover { background-color: rgba(0, 193, 106, 0.12); }
${KATEX_INLINE_STYLE}
${baseCss}
</style>
</head><body>${bodyHtml}
<script>${GX_P2_SCRIPT}</script>
<script>
(function () {
  var TOKEN = ${JSON.stringify(token.value)};
  var lastHeight = -1;
  function reportHeight(force) {
    var body = document.body;
    if (!body) return;
    var h = Math.ceil(Math.max(body.scrollHeight, body.getBoundingClientRect().height));
    if (h > 0 && (force || h !== lastHeight)) {
      lastHeight = h;
      parent.postMessage({ type: 'html-node-height', height: h, token: TOKEN }, '*');
    }
  }
  function scheduleHeight() {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { reportHeight(false); });
    else setTimeout(function () { reportHeight(false); }, 16);
  }
  // The parent asks for a fresh measurement after mount / navigation / load.
  // This covers client-side navigation where early reports can arrive before
  // the parent's listener exists (which otherwise left the default 500px
  // height in place and showed scrollbars inside the iframe).
  window.addEventListener('message', function (e) {
    var d = e && e.data;
    if (d && typeof d === 'object' && d.type === 'html-node-request-height') reportHeight(true);
  });
  if (document.readyState === 'complete') reportHeight(false);
  else window.addEventListener('load', function () { reportHeight(false); });
  new MutationObserver(scheduleHeight).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'style', 'class', 'hidden'],
  });
  if (typeof ResizeObserver === 'function') {
    try { new ResizeObserver(scheduleHeight).observe(document.body); } catch (e) {}
  }
  document.addEventListener('toggle', scheduleHeight, true);
  window.addEventListener('resize', scheduleHeight);
  window.addEventListener('pageshow', function () { reportHeight(true); });
  document.addEventListener('visibilitychange', function () { reportHeight(true); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { reportHeight(false); });
  setTimeout(function () { reportHeight(false); }, 0);
  setTimeout(function () { reportHeight(false); }, 80);
  setTimeout(function () { reportHeight(true); }, 400);
  var reportHover = function () { parent.postMessage({ type: 'html-node-hover' }, '*'); };
  document.addEventListener('mouseover', reportHover, true);
  document.addEventListener('touchstart', reportHover, true);
  var reportInteract = function () {
    if (document.body && document.body.classList && document.body.classList.contains('doc-play-embedded')) return;
    parent.postMessage({ type: 'html-node-interact', token: TOKEN }, '*');
  };
  ['pointerdown', 'click', 'keydown', 'input', 'change'].forEach(function (evt) {
    document.addEventListener(evt, reportInteract, true);
  });
  function cleanSelfAssessment() {
    var lists = document.querySelectorAll('.gx-check-list, .gx-check-progress');
    for (var i = 0; i < lists.length; i++) {
      var el = lists[i];
      var box = el.closest ? el.closest('.gx-ok, .gx-card, .gx-tip') : null;
      if (el.parentNode) el.parentNode.removeChild(el);
      if (box) {
        var txt = (box.textContent || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
        if (!txt || txt === 'quick self check' || txt === 'self check') {
          if (box.parentNode) box.parentNode.removeChild(box);
        }
      }
    }
    document.querySelectorAll('.gx-p2-self, .gx-p2-score, .gx-p2-feedback').forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    document.querySelectorAll('.gx-p2-actions').forEach(function (el) {
      if (!el.children.length && !(el.textContent || '').trim() && el.parentNode) el.parentNode.removeChild(el);
    });
    var goalRoot = document.querySelector('[data-gp="goal"]');
    if (goalRoot) {
      goalRoot.querySelectorAll('.gx-goal-grid').forEach(function (el) {
        if (el.parentNode) el.parentNode.removeChild(el);
      });
    }
  }
  cleanSelfAssessment();
  if (typeof MutationObserver === 'function') {
    new MutationObserver(function () { cleanSelfAssessment(); }).observe(document.body, { childList: true, subtree: true });
  }
})();
<\/script>
<script>
/* Teacher play-mode bridge: performs real clicks on interactive widgets while narrating. */
(function () {
  var timers = [];
  var demoToken = '';
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
  }
  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0;
  }
  function collectPlan() {
    var pick = [];
    function add(el) { if (el && isVisible(el) && pick.indexOf(el) < 0) pick.push(el); }
    var reveal = document.querySelector('.gx-p2-btn');
    if (reveal && isVisible(reveal)) add(reveal);
    var lab = document.querySelector('[data-gx-widget], .gx-lab');
    if (lab) {
      var pair = lab.querySelector('button[data-pair]');
      add(pair);
      var scenarios = lab.querySelectorAll('button[data-scenario]');
      if (scenarios.length > 1) { add(scenarios[1]); add(scenarios[0]); }
      var exprs = lab.querySelectorAll('button[data-expr]');
      if (exprs.length) { add(exprs[0]); if (exprs.length > 2) add(exprs[2]); }
      var lefts = lab.querySelectorAll('.gx-L');
      var rights = lab.querySelectorAll('.gx-R');
      if (lefts.length && rights.length) {
        var firstLeft = lefts[0];
        add(firstLeft);
        var match = null;
        for (var j = 0; j < rights.length; j++) {
          if (rights[j].dataset.i === firstLeft.dataset.i) match = rights[j];
        }
        add(match || rights[0]);
      } else {
        var tokens = lab.querySelectorAll('.gx-token');
        if (tokens.length) { add(tokens[0]); if (tokens.length > 1) add(tokens[1]); }
      }
      var digits = lab.querySelectorAll('button[data-digit]');
      if (digits.length) { add(digits[0]); if (digits.length > 1) add(digits[1]); }
      if (!pick.length) {
        var btns = lab.querySelectorAll('button');
        if (btns.length) add(btns[0]);
      }
    }
    if (!pick.length) {
      var summary = document.querySelector('details summary');
      add(summary);
    }
    return pick.slice(0, 3);
  }
  function setPlayMode(enabled) {
    var styleId = 'doc-play-embedded-style';
    if (enabled) {
      if (!document.getElementById(styleId)) {
        var style = document.createElement('style');
        style.id = styleId;
        style.textContent = 'body.doc-play-embedded .gx{zoom:1.55;margin-top:0;margin-bottom:0}body.doc-play-embedded{padding:12px;background:transparent}';
        document.head.appendChild(style);
      }
      document.body.classList.add('doc-play-embedded');
    } else {
      var old = document.getElementById(styleId);
      if (old) old.remove();
      document.body.classList.remove('doc-play-embedded');
    }
    try { window.dispatchEvent(new Event('resize')); } catch (err) {}
  }
  function runDemo(token) {
    clearTimers();
    var picks = collectPlan();
    picks.forEach(function (el, index) {
      var delay = 450 + index * 1250;
      timers.push(setTimeout(function () {
        if (!el.isConnected || !isVisible(el)) return;
        var r = el.getBoundingClientRect();
        parent.postMessage({
          type: 'html-node-play-focus',
          token: token,
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
        }, '*');
        timers.push(setTimeout(function () {
          try { el.click(); } catch (e) {}
        }, 160));
      }, delay));
    });
  }
  window.addEventListener('message', function (e) {
    var d = e && e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'doc-play:mode') {
      setPlayMode(!!d.enabled);
    } else if (d.type === 'doc-play:arm') {
      demoToken = d.token || '';
    } else if (d.type === 'doc-play:start-demo') {
      demoToken = d.token || '';
      runDemo(demoToken);
    } else if (d.type === 'doc-play:pause-demo') {
      clearTimers();
    } else if (d.type === 'doc-play:resume-demo') {
      if (demoToken) runDemo(demoToken);
    } else if (d.type === 'doc-play:stop-demo') {
      clearTimers();
      demoToken = '';
    } else if (d.type === 'doc-play:click-selector' && d.selector) {
      try {
        var target = document.querySelector(d.selector);
        if (target && typeof target.click === 'function') target.click();
      } catch (err) {}
    }
  });
  function reportUserInteraction() {
    if (demoToken) {
      try { parent.postMessage({ type: 'html-node-user-interact', token: demoToken }, '*'); } catch (err) {}
    }
  }
  ['pointerdown', 'click', 'keydown', 'input', 'change'].forEach(function (evt) {
    document.addEventListener(evt, reportUserInteraction, true);
  });
})();
<\/script>

${buildKeyTermScript(keyTermPayload.value, token.value)}
</body></html>`
  })

  function ownIframe() {
    return contentBox.value?.querySelector?.('iframe') as HTMLIFrameElement | null
  }

  function isOwnIframe(source: MessageEventSource | null) {
    const iframe = ownIframe()
    return !!iframe && !!source && source === iframe.contentWindow
  }

  function onMessage(e: MessageEvent) {
    const data = e.data
    if (!data || typeof data !== 'object') return
    if (data.type === 'html-node-hover') {
      if (!isOwnIframe(e.source)) return
      // Forward an isolated iframe hover to the parent document so reader
      // completion can mark the html block as read.
      contentBox.value?.dispatchEvent?.(new CustomEvent('html-node-hover', { bubbles: true }))
      return
    }
    if (data.type === 'html-keyterm-hover') {
      if (data.token) {
        if (data.token !== token.value) return
      } else if (!isOwnIframe(e.source)) {
        return
      }
      const iframe = ownIframe()
      const rect = data.rect
      if (!iframe || !data.id || !rect) return
      const box = iframe.getBoundingClientRect()
      window.dispatchEvent(new CustomEvent('keyterm-tooltip:show', {
        detail: {
          id: String(data.id),
          rect: {
            left: box.left + Number(rect.left || 0),
            top: box.top + Number(rect.top || 0),
            right: box.left + Number(rect.right || 0),
            bottom: box.top + Number(rect.bottom || 0),
            width: Number(rect.width || 0),
            height: Number(rect.height || 0)
          }
        }
      }))
      return
    }
    if (data.type === 'html-keyterm-hide') {
      if (data.token) {
        if (data.token !== token.value) return
      } else if (!isOwnIframe(e.source)) {
        return
      }
      window.dispatchEvent(new CustomEvent('keyterm-tooltip:hide'))
      return
    }
    if (data.type === 'html-node-interact') {
      if (data.token) {
        if (data.token !== token.value) return
      } else if (!isOwnIframe(e.source)) {
        return
      }
      // Forward real user interactions inside the iframe so goals can quantify
      // practice (not just reading).
      contentBox.value?.dispatchEvent?.(new CustomEvent('html-node-interact', { bubbles: true }))
      return
    }
    if (data.type !== 'html-node-height' || !(data.height > 0)) return
    // Prefer the per-block token: sandboxed iframes can report a null
    // event.source in some browsers, and several html blocks share a page.
    if (data.token) {
      if (data.token !== token.value) return
    } else if (!isOwnIframe(e.source)) {
      return
    }
    const next = Math.ceil(Number(data.height))
    if (next > 0) autoHeight.value = next
  }

  /** Ask this block's iframe to re-measure and report its content height. */
  function requestHeight() {
    const iframe = ownIframe()
    try {
      iframe?.contentWindow?.postMessage({ type: 'html-node-request-height' }, '*')
    } catch {
      // iframe not ready yet; the load handler and retries will ask again
    }
  }

  /** Bound to the iframe `load` event: fires after srcdoc changes too. */
  function onIframeLoad() {
    requestHeight()
  }

  let retryTimers: Array<ReturnType<typeof setTimeout>> = []
  function scheduleRequests() {
    nextTick(requestHeight)
    retryTimers.forEach(clearTimeout)
    retryTimers = [
      setTimeout(requestHeight, 80),
      setTimeout(requestHeight, 300),
      setTimeout(requestHeight, 1000)
    ]
  }

  // Content can be swapped in place during client-side navigation while the
  // component instance (and its iframe element) is reused.
  watch(userHtml, () => { scheduleRequests() })

  function onFullscreenChange() {
    isFullscreen.value = document.fullscreenElement === contentBox.value
    requestHeight()
  }

  const toggleFullscreen = () => {
    if (!import.meta.client) return
    if (document.fullscreenElement) {
      document.exitFullscreen()
    } else {
      contentBox.value?.requestFullscreen().catch(() => {})
    }
  }

  onMounted(() => {
    window.addEventListener('message', onMessage)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    scheduleRequests()
  })

  onBeforeUnmount(() => {
    retryTimers.forEach(clearTimeout)
    window.dispatchEvent(new CustomEvent('keyterm-tooltip:hide'))
    window.removeEventListener('message', onMessage)
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    if (import.meta.client && document.fullscreenElement === contentBox.value) {
      document.exitFullscreen().catch(() => {})
    }
  })

  return { contentBox, iframeHeight, isFullscreen, iframeContent, toggleFullscreen, onIframeLoad, requestHeight }
}
