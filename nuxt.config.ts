// https://nuxt.com/docs/api/configuration/nuxt-config
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import './scripts/prepare-optional-modules.mjs'

const { AVAILABLE_MODULE_IDS, DEFAULT_ENABLED_MODULE_IDS } = await import('./modules.catalog')

/**
 * Nuxt layers are resolved at build time:
 *
 *  1. Business modules — every ID in `ENABLED_MODULES` must exist in
 *     `modules.catalog.ts`; its `./modules/<id>` folder is mounted as a layer.
 *     Unknown IDs fail the build instead of being ignored.
 *  2. `EXTENDS_MODULES` env var — a space / comma / newline separated list of
 *     layer paths (e.g. `EXTENDS_MODULES="./extends/extra"`).
 *
 * Upstream defaults (`./extends/blog`) stay hardcoded below and can be turned
 * off with `BLOG_ENABLED=false`.
 */
const ENV_EXTENDS = (process.env.EXTENDS_MODULES || '')
  .split(/[\s,]+/)
  .map(line => line.trim())
  .filter(line => line.startsWith('./') || line.startsWith('~/') || line.startsWith('/'))

const ENABLED_MODULE_IDS = new Set(
  (process.env.ENABLED_MODULES ?? DEFAULT_ENABLED_MODULE_IDS.join(','))
    .split(/[\s,]+/)
    .map(id => id.trim())
    .filter(Boolean)
)
const AVAILABLE_IDS = new Set(AVAILABLE_MODULE_IDS)
for (const id of ENABLED_MODULE_IDS) {
  if (!AVAILABLE_IDS.has(id)) {
    throw new Error(`Unknown enabled module: ${id}. Install its manifest in modules/${id}/module.ts or remove it from ENABLED_MODULES.`)
  }
}

// Optional modules that are not checked out here may still have Nitro task
// wrappers under `server/tasks/<module-id>/` in the host tree. Ignore those
// folders whenever the module's `server/` code is absent so the build never
// resolves a missing module. (Generic host rule — no concrete module names.)
const MODULES_DIR = join(process.cwd(), 'modules')
const HOST_TASKS_DIR = join(process.cwd(), 'server', 'tasks')
const MISSING_MODULE_TASK_IDS = existsSync(HOST_TASKS_DIR)
  ? readdirSync(HOST_TASKS_DIR, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .filter(id => !existsSync(join(MODULES_DIR, id, 'server')))
  : []
const MISSING_MODULE_TASK_IGNORES = MISSING_MODULE_TASK_IDS.map(id => `**/tasks/${id}/**`)

// Tests / task wrappers belonging to optional modules that are not checked out
// would fail type-checking; derive their exclusions from the filesystem too.
function collectTestFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return collectTestFiles(full)
    return entry.name.endsWith('.ts') ? [full] : []
  })
}
const MISSING_MODULE_TEST_EXCLUDES = collectTestFiles(join(process.cwd(), 'test'))
  .filter((file) => {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(/modules\/([\w-]+)\//g)) {
      if (!existsSync(join(MODULES_DIR, match[1]!))) return true
    }
    return false
  })
  .map(file => `../${relative(process.cwd(), file).replace(/\\/g, '/')}`)
const MISSING_MODULE_TASK_TS_EXCLUDES = MISSING_MODULE_TASK_IDS.map(id => `../server/tasks/${id}/**`)

// Nuxt layer inclusion is resolved at build time; runtime toggles cannot unload its routes.
const ENABLED_MODULES = (() => {
  const dir = join(process.cwd(), 'modules')
  const modulePaths = existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .filter(d => ENABLED_MODULE_IDS.has(d.name))
        // A catalog module is mounted as a layer only when it ships the layer
        // layout (`app/`). A module without it registers itself through
        // `modules/<id>/index.ts`, and mounting it as a layer as well would
        // register its pages / components / server routes twice.
        .filter(d => existsSync(join(dir, d.name, 'app')))
        .map(d => `./modules/${d.name}`)
    : []
  return [...new Set([
    ...(process.env.BLOG_ENABLED !== 'false' ? ['./extends/blog'] : []),
    ...ENV_EXTENDS,
    ...modulePaths
  ])]
})()

export default defineNuxtConfig({
  // Keep local startup non-interactive.

  // Mount the blog layer plus every catalog module enabled through
  // `ENABLED_MODULES` (and any extra paths from `EXTENDS_MODULES`).
  extends: [...new Set([...ENV_EXTENDS, ...ENABLED_MODULES])],

  modules: ['@nuxt/eslint', '@nuxt/ui', '@nuxtjs/i18n'],

  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css', 'katex/dist/katex.min.css'],

  ui: {
    fonts: false
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    ignore: MISSING_MODULE_TASK_IGNORES,
    typescript: {
      tsConfig: {
        exclude: MISSING_MODULE_TASK_TS_EXCLUDES
      }
    },
    // dev 不生成 Nitro 产物 sourcemap：每次服务端热重建 Rollup 都要把整包
    // sourcemap 解码成 mappings 数组（常驻 ~0.5-1GB、峰值把堆顶到 4.1GB 上限），
    // 是 `pnpm dev` 改 server 文件就 OOM 的主因之一。生产构建照常生成。
    sourceMap: process.env.NODE_ENV === 'production' || process.env.NUXT_SOURCEMAP === '1',
    experimental: {
      openAPI: true,
      websocket: true,
      tasks: true
    },
    compressPublicAssets: true
  },

  typescript: {
    tsConfig: {
      exclude: [...MISSING_MODULE_TASK_TS_EXCLUDES, ...MISSING_MODULE_TEST_EXCLUDES]
    }
  },

  // Keep local startup non-interactive.
  telemetry: false,

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  i18n: {
    defaultLocale: 'en',
    // English keeps unprefixed URLs (`/`, `/edu`); every other locale gets a
    // prefix (`/ja/edu`) so search engines can index each language separately.
    strategy: 'prefix_except_default',
    langDir: 'locales',
    locales: [
      { code: 'en', name: 'English', file: 'en.json' },
      { code: 'zh-CN', name: '简体中文', file: 'zh-CN.json' },
      { code: 'zh-TW', name: '繁體中文', file: 'zh-TW.json' },
      { code: 'ja', name: '日本語', file: 'ja.json' },
      { code: 'ko', name: '한국어', file: 'ko.json' },
      { code: 'fr', name: 'Français', file: 'fr.json' },
      { code: 'es', name: 'Español', file: 'es.json' },
      { code: 'de', name: 'Deutsch', file: 'de.json' },
      { code: 'ar', name: 'العربية', file: 'ar.json' }
    ],
    vueI18n: './i18n.config.ts',
    // Start in English; only an explicit URL or a saved user choice changes it.
    // The shared language selector persists that choice for the school entry.
    detectBrowserLanguage: false
  },

  routeRules: {
    // KaTeX woff2 fonts used by section HTML blocks inside sandboxed iframes:
    // cross-origin font fetches need CORS and the files never change.
    '/fonts/katex/**': {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    }
  }
})
