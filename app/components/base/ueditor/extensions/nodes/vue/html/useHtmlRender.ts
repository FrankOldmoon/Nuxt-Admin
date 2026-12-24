import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { KATEX_INLINE_STYLE, GX_P2_SCRIPT, GX_BASE_STYLES } from './htmlBlockSharedAssets'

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

export function useHtmlRender(props: HtmlRenderProps) {
  const contentBox = ref<any>(null)
  const autoHeight = ref(500)
  const isFullscreen = ref(false)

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
    window.removeEventListener('message', onMessage)
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    if (import.meta.client && document.fullscreenElement === contentBox.value) {
      document.exitFullscreen().catch(() => {})
    }
  })

  return { contentBox, iframeHeight, isFullscreen, iframeContent, toggleFullscreen, onIframeLoad, requestHeight }
}
