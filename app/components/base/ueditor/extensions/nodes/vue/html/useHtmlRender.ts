import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'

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

      return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
* { box-sizing: border-box; }
img { max-width: 100%; height: auto; }
body { margin: 0; padding: 8px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
</style>
</head><body>${html}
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
        setTimeout(requestHeight, 1000),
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
