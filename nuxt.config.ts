// https://nuxt.com/docs/api/configuration/nuxt-config
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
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
    experimental: {
      openAPI: true,
      websocket: true,
      tasks: true
    },
    // Nitro scheduled tasks (server/tasks/**). Task names use `:` for folders.
    ignore: ENABLED_MODULE_IDS.has('sms') ? [] : ['**/tasks/sms/**'],
    // Without the optional `sms` module installed its Nitro tasks cannot
    // resolve their imports, so skip type-checking them as well.
    typescript: {
      tsConfig: {
        exclude: ENABLED_MODULE_IDS.has('sms') ? [] : ['../server/tasks/sms/**']
      }
    },
    scheduledTasks: ENABLED_MODULE_IDS.has('sms') ? {
      // Every day at 01:00 — attendance alert scan.
      '0 1 * * *': ['sms:attendance-scan'],
      // Every Monday at 02:00 — previous week's report.
      '0 2 * * 1': ['sms:weekly-report'],
      // Every hour — escalate approval steps that passed their SLA.
      '0 * * * *': ['sms:approval-escalate'],
      // Every day at 03:00 — pre-aggregate yesterday's attendance.
      '0 3 * * *': ['sms:daily-report'],
      // Every minute — retry pending external notifications and run queued jobs.
      '* * * * *': ['sms:notification-outbox', 'sms:job-worker'],
      // Every day at 04:00 — apply retention windows.
      '0 4 * * *': ['sms:retention'],
      // Every day at 05:00 — backfill knowledge embeddings when configured.
      '0 5 * * *': ['sms:embedding-backfill']
    } : {},
    compressPublicAssets: true
  },

  // The optional `sms` module ships its own tests; when it is not enabled in
  // this checkout those test files cannot resolve `modules/sms/**`, so leave
  // them out of type-checking (same rule as `nitro.ignore` above).
  typescript: {
    tsConfig: {
      exclude: ENABLED_MODULE_IDS.has('sms')
        ? []
        : [
            '../test/nuxt/composables/chatFormLocale.nuxt.test.ts',
            '../test/nuxt/composables/smsCardRefresh.nuxt.test.ts',
            '../test/nuxt/composables/smsCrudLocale.nuxt.test.ts',
            '../test/nuxt/composables/smsDataCards.nuxt.test.ts',
            '../test/nuxt/composables/useSmsCardData.nuxt.test.ts',
            '../test/nuxt/composables/useSmsChat.nuxt.test.ts',
            '../test/nuxt/composables/useSmsChildren.nuxt.test.ts'
          ]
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

  // ONNX Runtime Web runs its WASM kernels multi-threaded only when the page is
  // cross-origin isolated. Scope the headers to the igclass pages so the rest of
  // the site (OAuth popups, third-party embeds) keeps working normally.
  routeRules: {
    // KaTeX woff2 fonts used by section HTML blocks inside sandboxed iframes:
    // cross-origin font fetches need CORS and the files never change.
    '/fonts/katex/**': {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    },
    '/igclass/**': {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp'
      }
    },
    '/paper/**': {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp'
      }
    }
  }
})
