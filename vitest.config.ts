import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import contributions from './test/config/vitest-contributions.config.mjs'
import { defineVitestConfig } from '@nuxt/test-utils/config'

// `modules/tools` and `modules/sms` are optional, independently cloned Nuxt
// layers (see .gitignore). Their tests live in this repo, so only run them when
// the layer is present.
const hasToolsModule = existsSync(resolve(process.cwd(), 'modules/tools'))
const hasSmsModule = existsSync(resolve(process.cwd(), 'modules/sms'))
const smsNuxtTests = [
  'test/nuxt/composables/chatFormLocale.nuxt.test.ts',
  'test/nuxt/composables/smsCardRefresh.nuxt.test.ts',
  'test/nuxt/composables/smsCrudLocale.nuxt.test.ts',
  'test/nuxt/composables/smsDataCards.nuxt.test.ts',
  'test/nuxt/composables/useSmsCardData.nuxt.test.ts',
  'test/nuxt/composables/useSmsChat.nuxt.test.ts',
  'test/nuxt/composables/useSmsChildren.nuxt.test.ts'
]

const nuxtConfig = defineVitestConfig({
  test: {
    globals: true,
    environment: 'node',
    include: [
      'test/**/*.{test,spec}.{ts,js,mjs}',
      'extends/blog/**/*.{test,spec}.{ts,js,mjs}',
      'modules/*/test/**/*.{test,spec}.{ts,js,mjs}'
    ],
    exclude: [
      '**/.DS_Store',
      '**/node_modules/**',
      '**/.nuxt/**',
      '**/.output/**',
      ...(hasToolsModule
        ? []
        : [
            'test/unit/app/chatTools.test.ts',
            'test/unit/app/chatUi.test.ts',
            'test/unit/modules/tools/**'
          ]),
      ...(hasSmsModule ? [] : smsNuxtTests)
    ],
    setupFiles: ['test/setup/global.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      // Cover the learning platform modules as well as the host platform.
      include: [
        'app/**/*.{ts,vue}',
        'server/**/*.ts',
        'modules/doc/**/*.{ts,vue}',
        'modules/igclass/**/*.{ts,vue}'
      ],
      exclude: [
        '**/*.d.ts',
        'test/**',
        'modules/*/test/**',
        'modules/igclass/scripts/**',
        'modules/igclass/server/data/**',
        'modules/igclass/server/courseSeeds/**',
        'server/database/migrations/**',
        '**/node_modules/**',
        '**/.nuxt/**',
        '**/.output/**'
      ],
      // 行覆盖只升不降的回归底线（2026-12-28 实测基线：modules/doc 4.9%、
      // modules/igclass 3.0%、server 27.9%、app 11.2%）。新增测试后请同步抬高。
      thresholds: {
        'modules/doc/**': { lines: 4 },
        'modules/igclass/**': { lines: 2 },
        'server/**': { lines: 27 },
        'app/**': { lines: 11 }
      }
    }
  }
})

export default async function () {
  const config = await nuxtConfig()
  const [nuxt, node] = config.test.projects
  const nestedNuxtTests = 'test/nuxt/**/*.{test,spec}.{ts,js,mjs}'
  nuxt.test.include.push(nestedNuxtTests)
  node.test.exclude.push(nestedNuxtTests, ...contributions.test.include)
  config.test.projects.push({ ...contributions, test: { ...contributions.test, name: 'contributions' } })
  return config
}
