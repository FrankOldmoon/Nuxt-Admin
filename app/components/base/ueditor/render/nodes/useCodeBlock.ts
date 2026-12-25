import { ref, computed, inject } from 'vue'
import hljs from 'highlight.js'

/** Render node: attrs and content structure of codeBlock */
interface CodeBlockAttrs { language?: string, theme?: string }
interface CodeBlockText { text?: string }
interface CodeBlockNode { attrs?: CodeBlockAttrs, content?: CodeBlockText[] }
interface CodeBlockProps { node: CodeBlockNode }

/** Language aliases -> highlight.js registered names (common shorthands like js/ts/py/sh need mapping) */
const LANG_ALIASES: Record<string, string> = {
  'js': 'javascript', 'jsx': 'javascript', 'mjs': 'javascript', 'cjs': 'javascript', 'node': 'javascript',
  'ts': 'typescript', 'tsx': 'typescript',
  'py': 'python', 'python3': 'python',
  'sh': 'bash', 'shell': 'bash', 'zsh': 'bash',
  'yml': 'yaml',
  'c++': 'cpp', 'cc': 'cpp', 'hpp': 'cpp',
  'golang': 'go', 'go.mod': 'go',
  'html': 'xml', 'htm': 'xml', 'markup': 'xml', 'svg': 'xml',
  'text': 'plaintext', 'txt': 'plaintext',
  'rb': 'ruby', 'rs': 'rust', 'kt': 'kotlin', 'cs': 'csharp', 'md': 'markdown',
  'jsonc': 'json'
}

/** Whether dark mode is active under .dark (including [theme-mode=dark]) */
function isDark(): boolean {
  if (typeof document === 'undefined') return false
  const html = document.documentElement
  return !!html && (html.classList.contains('dark') || html.getAttribute('theme-mode') === 'dark' || html.classList.contains('theme-dark'))
}

// ---- In-browser Python runner (Pyodide, loaded lazily on first click) ----

const PY_BOOTSTRAP = String.raw`
import sys, types, math, json
import builtins
from js import prompt as _gp_js_prompt

def _gp_input(prompt=''):
    _msg = '' if prompt is None else str(prompt)
    _reply = _gp_js_prompt(_msg)
    if _reply is None:
        raise EOFError('输入已取消')
    return str(_reply)

builtins.input = _gp_input

class _GPTurtle:
    def __init__(self):
        self.reset_all()

    def reset_all(self):
        self.x = 0.0
        self.y = 0.0
        self.heading = 0.0
        self.pen_down = True
        self.pen_color = 'black'
        self.fill_color = 'black'
        self.pen_size = 1
        self.speed_value = 3
        self.visible = True
        self.lines = []
        self.fills = []
        self.texts = []
        self.ops = []
        self.fill_points = None

    def _color_of(self, value):
        if isinstance(value, (tuple, list)):
            if len(value) == 3:
                try:
                    r, g, b = [max(0, min(255, int(v))) for v in value]
                    return '#%02x%02x%02x' % (r, g, b)
                except Exception:
                    return str(value[0])
            if len(value) >= 1:
                return str(value[0])
        return str(value)

    def _segment(self, nx, ny):
        if self.pen_down:
            op = {
                'type': 'line',
                'x1': round(self.x, 3), 'y1': round(self.y, 3),
                'x2': round(nx, 3), 'y2': round(ny, 3),
                'color': self.pen_color, 'width': self.pen_size
            }
            self.lines.append({
                'x1': op['x1'], 'y1': op['y1'], 'x2': op['x2'], 'y2': op['y2'],
                'color': op['color'], 'width': op['width']
            })
            self.ops.append(op)
        else:
            self.ops.append({
                'type': 'move',
                'x1': round(self.x, 3), 'y1': round(self.y, 3),
                'x2': round(nx, 3), 'y2': round(ny, 3)
            })
        self.x, self.y = nx, ny
        if self.fill_points is not None:
            self.fill_points.append([round(nx, 3), round(ny, 3)])

    def forward(self, distance):
        rad = math.radians(self.heading)
        self._segment(self.x + distance * math.cos(rad), self.y + distance * math.sin(rad))

    def backward(self, distance):
        self.forward(-distance)

    def left(self, angle):
        self.heading = (self.heading + float(angle)) % 360

    def right(self, angle):
        self.heading = (self.heading - float(angle)) % 360

    def setheading(self, angle):
        self.heading = float(angle) % 360

    def goto(self, x, y=None):
        if y is None and isinstance(x, (tuple, list)):
            x, y = x[0], x[1]
        self._segment(float(x), float(y))

    def home(self):
        self.heading = 0.0
        self._segment(0.0, 0.0)

    def penup(self):
        self.pen_down = False

    def pendown(self):
        self.pen_down = True

    def hideturtle(self):
        self.visible = False

    def showturtle(self):
        self.visible = True

    def pencolor(self, *args):
        if args:
            self.pen_color = self._color_of(args[0])
        return self.pen_color

    def fillcolor(self, *args):
        if args:
            self.fill_color = self._color_of(args[0])
        return self.fill_color

    def color(self, *args):
        if len(args) == 1:
            c = self._color_of(args[0])
            self.pen_color = c
            self.fill_color = c
        elif len(args) >= 2:
            self.pen_color = self._color_of(args[0])
            self.fill_color = self._color_of(args[1])

    def pensize(self, width=None):
        if width is not None:
            self.pen_size = width
        return self.pen_size

    def speed(self, speed=None):
        if speed is not None:
            self.speed_value = speed
        return self.speed_value

    def begin_fill(self):
        self.fill_points = [[round(self.x, 3), round(self.y, 3)]]

    def end_fill(self):
        if self.fill_points and len(self.fill_points) > 1:
            fill = {'points': self.fill_points, 'color': self.fill_color}
            self.fills.append(fill)
            self.ops.append({'type': 'fill', 'points': fill['points'], 'color': fill['color']})
        self.fill_points = None

    def circle(self, radius, extent=None, steps=None):
        if extent is None:
            extent = 360.0
        r = float(radius)
        if r == 0:
            return
        sign = 1 if r > 0 else -1
        rabs = abs(r)
        if steps is not None:
            n = max(3, int(steps))
        else:
            n = max(8, int(abs(extent) / 4))
        start_heading = self.heading
        rad0 = math.radians(start_heading)
        cx = self.x - sign * rabs * math.sin(rad0)
        cy = self.y + sign * rabs * math.cos(rad0)
        phi0 = math.degrees(math.atan2(self.y - cy, self.x - cx))
        sweep = float(extent) * sign
        for i in range(1, n + 1):
            phi = math.radians(phi0 + sweep * i / n)
            self._segment(cx + rabs * math.cos(phi), cy + rabs * math.sin(phi))
        self.heading = (start_heading + sweep) % 360

    def write(self, text, move=False, align='left', font=None):
        item = {
            'x': round(self.x, 3), 'y': round(self.y, 3),
            'text': str(text), 'color': self.pen_color
        }
        self.texts.append(item)
        self.ops.append({
            'type': 'text',
            'x': item['x'], 'y': item['y'],
            'text': item['text'], 'color': item['color']
        })

    def clear(self):
        self.lines = []
        self.fills = []
        self.texts = []
        self.ops = []

    def reset(self):
        self.reset_all()

    def done(self):
        pass

    def noop(self, *args, **kwargs):
        pass

    def snapshot(self):
        return json.dumps({
            'lines': self.lines,
            'fills': self.fills,
            'texts': self.texts,
            'ops': self.ops,
            'speed': self.speed_value,
            'x': round(self.x, 3),
            'y': round(self.y, 3),
            'heading': round(self.heading, 3),
            'visible': self.visible
        })

_gp_turtle = _GPTurtle()
_turtle_module = types.ModuleType('turtle')
for _name, _fn in {
    'forward': _gp_turtle.forward, 'fd': _gp_turtle.forward,
    'backward': _gp_turtle.backward, 'bk': _gp_turtle.backward, 'back': _gp_turtle.backward,
    'left': _gp_turtle.left, 'lt': _gp_turtle.left,
    'right': _gp_turtle.right, 'rt': _gp_turtle.right,
    'goto': _gp_turtle.goto, 'setpos': _gp_turtle.goto, 'setposition': _gp_turtle.goto,
    'setheading': _gp_turtle.setheading, 'seth': _gp_turtle.setheading,
    'home': _gp_turtle.home,
    'penup': _gp_turtle.penup, 'pu': _gp_turtle.penup, 'up': _gp_turtle.penup,
    'pendown': _gp_turtle.pendown, 'pd': _gp_turtle.pendown, 'down': _gp_turtle.pendown,
    'hideturtle': _gp_turtle.hideturtle, 'ht': _gp_turtle.hideturtle,
    'showturtle': _gp_turtle.showturtle, 'st': _gp_turtle.showturtle,
    'pencolor': _gp_turtle.pencolor, 'fillcolor': _gp_turtle.fillcolor,
    'color': _gp_turtle.color,
    'pensize': _gp_turtle.pensize, 'width': _gp_turtle.pensize,
    'speed': _gp_turtle.speed,
    'begin_fill': _gp_turtle.begin_fill, 'end_fill': _gp_turtle.end_fill,
    'circle': _gp_turtle.circle,
    'write': _gp_turtle.write,
    'clear': _gp_turtle.clear, 'reset': _gp_turtle.reset,
    'done': _gp_turtle.done,
    'colormode': _gp_turtle.noop, 'bgcolor': _gp_turtle.noop,
    'title': _gp_turtle.noop, 'setup': _gp_turtle.noop, 'shape': _gp_turtle.noop
}.items():
    setattr(_turtle_module, _name, _fn)
_turtle_module.xcor = lambda: _gp_turtle.x
_turtle_module.ycor = lambda: _gp_turtle.y
sys.modules['turtle'] = _turtle_module

def _gp_turtle_reset():
    _gp_turtle.reset_all()

def _gp_turtle_snapshot():
    return _gp_turtle.snapshot()
`

interface TurtleLine { x1: number, y1: number, x2: number, y2: number, color: string, width: number }
interface TurtleFill { points: number[][], color: string }
interface TurtleText { x: number, y: number, text: string, color: string }
interface TurtleOp {
  type: 'line' | 'move' | 'fill' | 'text'
  x1?: number
  y1?: number
  x2?: number
  y2?: number
  color?: string
  width?: number
  points?: number[][]
  x?: number
  y?: number
  text?: string
}
interface TurtleSnapshot {
  lines: TurtleLine[]
  fills: TurtleFill[]
  texts: TurtleText[]
  ops?: TurtleOp[]
  speed?: number
  x: number
  y: number
  heading: number
  visible: boolean
}

export interface TurtleJob {
  index: number
  type: 'line' | 'move' | 'fill' | 'text'
  start: number
  end: number
  x1: number
  y1: number
  x2: number
  y2: number
  len: number
}

export interface TurtleScene {
  html: string
  jobs: TurtleJob[]
  duration: number
  final: { x: number, y: number, heading: number, visible: boolean }
}

/** turtle.speed(n) → animation speed in pixels per second (0 fastest, 1 slowest). */
const TURTLE_SPEED_PX: Record<number, number> = {
  0: 3000,
  1: 110,
  2: 160,
  3: 230,
  4: 330,
  5: 470,
  6: 650,
  7: 900,
  8: 1250,
  9: 1700,
  10: 2300
}

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildTurtleScene(data: TurtleSnapshot): TurtleScene {
  const ops: TurtleOp[] = data.ops?.length
    ? data.ops
    : [
        ...data.lines.map(line => ({ type: 'line' as const, ...line })),
        ...data.fills.map(fill => ({ type: 'fill' as const, ...fill })),
        ...data.texts.map(text => ({ type: 'text' as const, ...text }))
      ]

  const pts: Array<[number, number]> = [[0, 0], [data.x, data.y]]
  for (const op of ops) {
    if (op.type === 'line' || op.type === 'move') {
      pts.push([Number(op.x1 ?? 0), Number(op.y1 ?? 0)], [Number(op.x2 ?? 0), Number(op.y2 ?? 0)])
    } else if (op.type === 'fill') {
      for (const p of op.points ?? []) pts.push([Number(p?.[0] ?? 0), Number(p?.[1] ?? 0)])
    } else if (op.type === 'text') {
      pts.push([Number(op.x ?? 0), Number(op.y ?? 0)])
    }
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const [px, py] of pts) {
    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (py < minY) minY = py
    if (py > maxY) maxY = py
  }
  const w = Math.max(1, maxX - minX)
  const h = Math.max(1, maxY - minY)
  const pad = Math.max(20, Math.max(w, h) * 0.08)
  const vbX = minX - pad
  const vbY = -(maxY + pad)
  const vbW = w + pad * 2
  const vbH = h + pad * 2

  const fills = ops.map((op, index) => {
    if (op.type !== 'fill') return ''
    const points = (op.points ?? []).map(pt => `${pt?.[0] ?? 0},${-(pt?.[1] ?? 0)}`).join(' ')
    return `<polygon data-op="${index}" opacity="0" points="${points}" fill="${escapeXml(op.color ?? 'black')}" stroke="none" />`
  }).join('')

  const lines = ops.map((op, index) => {
    if (op.type !== 'line') return ''
    const x1 = Number(op.x1 ?? 0)
    const y1 = Number(op.y1 ?? 0)
    const x2 = Number(op.x2 ?? 0)
    const y2 = Number(op.y2 ?? 0)
    const len = Math.hypot(x2 - x1, y2 - y1)
    const width = Math.max(1, Number(op.width) || 1)
    return `<line data-op="${index}" x1="${x1}" y1="${-y1}" x2="${x2}" y2="${-y2}" stroke="${escapeXml(op.color ?? 'black')}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${len}" stroke-dashoffset="${len}" />`
  }).join('')

  const texts = ops.map((op, index) => {
    if (op.type !== 'text') return ''
    return `<text data-op="${index}" opacity="0" x="${Number(op.x ?? 0)}" y="${-Number(op.y ?? 0)}" fill="${escapeXml(op.color ?? 'black')}" font-size="14" font-family="PingFang SC, Microsoft YaHei, sans-serif">${escapeXml(op.text ?? '')}</text>`
  }).join('')

  // Smaller, scale-aware turtle arrow.
  const markerSize = Math.min(5, Math.max(2.2, Math.max(vbW, vbH) * 0.016))
  const markerShape = `${(markerSize * 1.45).toFixed(2)},0 ${(-markerSize).toFixed(2)},${(-markerSize * 0.72).toFixed(2)} ${(-markerSize).toFixed(2)},${(markerSize * 0.72).toFixed(2)}`
  const firstJob = ops.find(op => op.type === 'line' || op.type === 'move')
  const startX = Number(firstJob?.x1 ?? 0)
  const startY = Number(firstJob?.y1 ?? 0)
  const marker = `<g class="cb-turtle-marker" transform="translate(${startX},${-startY})" opacity="${data.visible ? 1 : 0}"><polygon points="${markerShape}" fill="#16a34a" stroke="#166534" stroke-width="${Math.max(0.35, markerSize * 0.12).toFixed(2)}" /></g>`

  const html = `<svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="turtle 绘图结果">`
    + `<rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="#ffffff" />`
    + fills + lines + texts + marker
    + '</svg>'

  // Build the animation timeline.
  const speedValue = Math.max(0, Math.min(10, Math.round(Number(data.speed ?? 3))))
  const pxPerSec = TURTLE_SPEED_PX[speedValue] ?? 230
  let t = 0
  const rawJobs: TurtleJob[] = ops.map((op, index) => {
    if (op.type === 'line' || op.type === 'move') {
      const x1 = Number(op.x1 ?? 0)
      const y1 = Number(op.y1 ?? 0)
      const x2 = Number(op.x2 ?? 0)
      const y2 = Number(op.y2 ?? 0)
      const len = Math.hypot(x2 - x1, y2 - y1)
      const dur = (len / pxPerSec) * 1000
      const job: TurtleJob = { index, type: op.type, start: t, end: t + dur, x1, y1, x2, y2, len }
      t += dur
      return job
    }
    return { index, type: op.type, start: t, end: t, x1: 0, y1: 0, x2: 0, y2: 0, len: 0 }
  })

  // Keep the whole animation visible but bounded: speed differences still show
  // on short drawings, huge drawings finish within a few seconds.
  let scale = 1
  if (t > 6000) scale = 6000 / t
  else if (t > 0 && t < 260) scale = 260 / t
  const jobs = rawJobs.map(job => ({
    ...job,
    start: job.start * scale,
    end: job.end * scale
  }))

  return {
    html,
    jobs,
    duration: t * scale,
    final: { x: data.x, y: data.y, heading: data.heading, visible: data.visible }
  }
}

interface PyodideLike {
  runPython: (code: string) => unknown
  setStdout: (options: { write: (buf: Uint8Array) => number }) => void
  setStderr: (options: { write: (buf: Uint8Array) => number }) => void
  globals: {
    set: (name: string, value: string) => void
    delete?: (name: string) => void
  }
}

type LoadPyodide = (opts: { indexURL: string }) => Promise<PyodideLike>

interface PyodideModule {
  loadPyodide?: LoadPyodide
  default?: { loadPyodide?: LoadPyodide }
}

let pyodidePromise: Promise<PyodideLike> | null = null

async function getPyodide(baseURL: string): Promise<PyodideLike> {
  if (pyodidePromise) return pyodidePromise
  const indexURL = `${baseURL}vendor/pyodide/`
  pyodidePromise = (async () => {
    const mod = await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`) as PyodideModule
    const loadPyodide = mod.loadPyodide || mod.default?.loadPyodide
    if (!loadPyodide) throw new Error('Pyodide loader not available')
    const py = await loadPyodide({ indexURL })
    py.runPython(PY_BOOTSTRAP)
    return py
  })().catch((err) => {
    // allow retry on the next click if loading failed
    pyodidePromise = null
    throw err
  })
  return pyodidePromise
}

export function useCodeBlock(props: CodeBlockProps) {
  const inQuiz = inject('inQuiz', false)
  const inQuestion = inject('inQuestion', false)
  const hideActions = computed(() => inQuiz || inQuestion)

  const attrs = computed(() => props.node.attrs || {})
  const language = computed(() => attrs.value.language || 'plaintext')
  const normLang = computed(() => (language.value || '').toLowerCase().trim())

  // Follow the host light/dark mode when theme is not explicitly set
  const theme = computed(() => attrs.value.theme || (isDark() ? 'dark' : 'light'))

  const codeText = computed(() =>
    (props.node.content || []).map(c => c.text || '').join('')
  )

  const lineCount = computed(() => {
    const text = codeText.value
    if (!text) return 1
    return text.split('\n').length
  })

  const escapeHtml = (str: string) =>
    String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

  const highlightText = (text: string): string => {
    if (!text) return ''
    const lang = normLang.value
    try {
      const target = lang && hljs.getLanguage(lang) ? lang : LANG_ALIASES[lang]
      if (target && hljs.getLanguage(target)) {
        return hljs.highlight(text, { language: target }).value
      }
      return hljs.highlightAuto(text).value
    } catch (e) {
      console.error('[code-block] highlight error:', e)
      return escapeHtml(text)
    }
  }

  const highlightedHtml = computed(() => highlightText(codeText.value || ''))

  const copied = ref(false)
  let copyTimer: ReturnType<typeof setTimeout> | null = null

  const copyIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`
  const checkIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeText.value)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = codeText.value
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    copied.value = true
    if (copyTimer) {
      clearTimeout(copyTimer)
    }
    copyTimer = setTimeout(() => {
      copied.value = false
    }, 2000)
  }

  // ---- Run panel state ----
  const showRunner = ref(false)
  const editableCode = ref('')
  const outputText = ref('')
  const outputError = ref('')
  const running = ref(false)
  const turtleData = ref<TurtleSnapshot | null>(null)

  const editorHighlightedHtml = computed(() => highlightText(editableCode.value || ''))
  const editorLineCount = computed(() => Math.max(1, (editableCode.value || '').split('\n').length))
  const turtleScene = computed<TurtleScene | null>(() => (turtleData.value ? buildTurtleScene(turtleData.value) : null))
  const turtleSvgHtml = computed(() => turtleScene.value?.html ?? '')

  const isPython = computed(() => ['python', 'py', 'python3'].includes(normLang.value))

  const toggleRunner = () => {
    if (showRunner.value) {
      showRunner.value = false
      return
    }
    showRunner.value = true
    editableCode.value = codeText.value
    runCode()
  }

  const resetCode = () => {
    editableCode.value = codeText.value
  }

  async function runCode() {
    if (running.value) return
    if (!isPython.value) {
      outputText.value = ''
      outputError.value = `当前代码块语言为 ${language.value}，在线运行仅支持 Python 代码。`
      return
    }
    running.value = true
    outputText.value = ''
    outputError.value = ''
    turtleData.value = null
    try {
      const cfg = useRuntimeConfig()
      const baseURL = (cfg.app?.baseURL || '/').replace(/\/?$/, '/')
      if (!pyodidePromise) {
        outputText.value = '正在加载 Python 运行环境（首次运行需要几秒）…\n'
      }
      const py = await getPyodide(baseURL)

      let out = ''
      outputText.value = ''
      const decoder = new TextDecoder('utf-8')
      py.setStdout({
        write: (buf: Uint8Array) => {
          out += decoder.decode(buf, { stream: true })
          outputText.value = out
          return buf.length
        }
      })
      py.setStderr({
        write: (buf: Uint8Array) => {
          outputText.value += decoder.decode(buf, { stream: true })
          return buf.length
        }
      })

      try {
        py.runPython('_gp_turtle_reset()')
      } catch {
        // turtle runtime unavailable
      }
      py.globals.set('__gp_user_code__', editableCode.value)
      const usesTurtle = /\bturtle\b/.test(editableCode.value)
      try {
        py.runPython(`exec(compile(__gp_user_code__, "<your code>", "exec"), {"__name__": "__main__"})`)
      } catch (err: unknown) {
        // Strip the leading wrapper frames so users see their own traceback clearly
        const msg = err instanceof Error ? err.message : String(err)
        outputError.value = msg
      } finally {
        const tail = decoder.decode()
        if (tail) out += tail
        outputText.value = out
        if (usesTurtle) {
          try {
            const raw = py.runPython('_gp_turtle_snapshot()')
            const data = typeof raw === 'string' ? JSON.parse(raw) : raw
            turtleData.value = data as TurtleSnapshot
          } catch {
            turtleData.value = null
          }
        }
        py.globals.delete?.('__gp_user_code__')
      }
      if (!outputText.value && !outputError.value && !turtleData.value) {
        outputText.value = '（程序运行结束，没有输出）'
      }
    } catch (err: unknown) {
      outputText.value = ''
      const message = err instanceof Error ? err.message : String(err)
      outputError.value = `运行环境加载失败：${message}`
    } finally {
      running.value = false
    }
  }

  return {
    hideActions, language, theme, codeText, lineCount, highlightedHtml, copied, copyIcon, checkIcon, copyCode,
    showRunner, editableCode, outputText, outputError, running, toggleRunner, runCode, resetCode,
    editorHighlightedHtml, editorLineCount, turtleSvgHtml, turtleScene
  }
}
