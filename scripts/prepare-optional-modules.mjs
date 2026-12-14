import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Generate ordinary static imports so Nitro can bundle the installed modules
// and the production server can run from .output alone. Every module folder
// that ships an SDK manifest (`modules/<id>/module.ts`) is picked up; a module
// that is not installed is simply left out, so the catalog never imports a
// missing folder.
const root = new URL('../', import.meta.url)
const modulesDir = fileURLToPath(new URL('modules/', root))
const directory = new URL('.generated/', root)
const file = new URL('optional-modules.ts', directory)

/** `example` is imported statically by `modules.catalog.ts`; never list it here. */
const STATICALLY_LISTED = new Set(['example'])

const installed = existsSync(modulesDir)
  ? readdirSync(modulesDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && entry.name !== 'node_modules')
      .map(entry => entry.name)
      .filter(id => !STATICALLY_LISTED.has(id))
      .filter(id => existsSync(new URL(`modules/${id}/module.ts`, root)))
      .sort()
  : []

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
