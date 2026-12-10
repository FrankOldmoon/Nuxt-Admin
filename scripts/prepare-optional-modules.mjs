import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Generate ordinary static imports so Nitro can bundle the installed modules
// and the production server can run from .output alone.
const root = new URL('../', import.meta.url)
const directory = new URL('.generated/', root)
const file = new URL('optional-modules.ts', directory)
const hasSms = existsSync(new URL('modules/sms/module.ts', root))
const source = [
  "import type { ModuleDefinition } from '../server/sdk'",
  ...(hasSms ? ["import { smsModule } from '../modules/sms/module'"] : []),
  '',
  `export const optionalModules: readonly ModuleDefinition[] = [${hasSms ? 'smsModule' : ''}]`,
  ''
].join('\n')

mkdirSync(directory, { recursive: true })
if (!existsSync(file) || readFileSync(file, 'utf8') !== source) {
  const pending = fileURLToPath(file) + '.' + process.pid
  writeFileSync(pending, source)
  renameSync(pending, file)
}
