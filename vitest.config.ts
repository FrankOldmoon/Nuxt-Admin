import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import contributions from './test/config/vitest-contributions.config.mjs'
import { defineVitestConfig } from '@nuxt/test-utils/config'

// `modules/tools` is an optional, independently cloned Nuxt layer (see .gitignore).
// Its tests live in this repo, so only run them when the layer is present.
const hasToolsModule = existsSync(resolve(process.cwd(), 'modules/tools'))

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
          ])
    ],
    setupFiles: ['test/setup/global.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['app/**/*.{ts,vue}', 'server/**/*.ts', 'modules/sms/**/*.ts'],
      exclude: [
        '**/*.d.ts',
        'test/**',
        'modules/sms/test/**',
        'server/database/migrations/**',
        '**/node_modules/**',
        '**/.nuxt/**',
        '**/.output/**'
      ],
      // SMS 是本仓库增长最快的模块。先以当前可稳定达到的 25% 行覆盖作为
      // 回归底线（防倒退），目标逐步提高到 60%。
      thresholds: {
        'modules/sms/**/*.ts': { lines: 25 }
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
