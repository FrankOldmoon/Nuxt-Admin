import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Generate ordinary static imports so Nitro can bundle the installed modules
// and the production server can run from .output alone. A module that is not
// installed is simply left out, so the catalog never imports a missing folder.
const root = new URL('../', import.meta.url)
const directory = new URL('.generated/', root)
const file = new URL('optional-modules.ts', directory)

/** Optional modules that ship an SDK manifest (`modules/<id>/module.ts`). */
const OPTIONAL_MODULE_IDS = ['sms', 'doc', 'igclass']

const installed = OPTIONAL_MODULE_IDS.filter(id => existsSync(new URL(`modules/${id}/module.ts`, root)))
const source = [
  "import type { ModuleDefinition } from '../server/sdk'",
  ...installed.map(id => `import { ${id}Module } from '../modules/${id}/module'`),
  '',
  `export const optionalModules: readonly ModuleDefinition[] = [${installed.map(id => `${id}Module`).join(', ')}]`,
  ''
].join('\n')

mkdirSync(directory, { recursive: true })
if (!existsSync(file) || readFileSync(file, 'utf8') !== source) {
  const pending = fileURLToPath(file) + '.' + process.pid
  writeFileSync(pending, source)
  renameSync(pending, file)
}
