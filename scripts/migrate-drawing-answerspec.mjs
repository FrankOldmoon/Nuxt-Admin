/**
 * Migrate past-paper JSON files: collapse the figure-drawing answer specs
 * (`venn`, `numberline`, `hotspot`, `dial`, `grid`) into one `answerSpec.drawing` block.
 *
 *   node scripts/migrate-drawing-answerspec.mjs --check
 *   node scripts/migrate-drawing-answerspec.mjs --write
 *
 * Each shape stays verbatim under its mode key, so `paperImport` can read both
 * the new and the old spelling. Re-running is a no-op (already-migrated parts
 * carry `answerSpec.drawing` and none of the legacy keys).
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const PAPER_DIR = join(process.cwd(), 'modules/igclass/server/data/papers')
const MODES = ['venn', 'numberline', 'hotspot', 'dial', 'grid']
const write = process.argv.includes('--write')
const check = process.argv.includes('--check')

function migratePart(part) {
  const spec = part?.answerSpec
  if (!spec || typeof spec !== 'object' || spec.drawing) return false
  const found = MODES.find(mode => spec[mode] !== undefined)
  if (!found) return false
  const payload = { mode: found, [found]: spec[found] }
  for (const mode of MODES) delete spec[mode]
  spec.drawing = payload
  return true
}

function walk(node, visit) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit)
    return
  }
  if (typeof node.answerSpec === 'object' && node.answerSpec) visit(node)
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') walk(value, visit)
  }
}

let files = 0
let parts = 0
const changedFiles = []
for (const name of readdirSync(PAPER_DIR).filter(file => file.endsWith('.json')).sort()) {
  const file = join(PAPER_DIR, name)
  const before = readFileSync(file, 'utf8')
  let doc
  try {
    doc = JSON.parse(before)
  } catch {
    console.warn(`[skip] ${name}: unreadable JSON`)
    continue
  }
  let touched = 0
  walk(doc, (node) => {
    if (migratePart(node)) touched += 1
  })
  if (!touched) continue
  files += 1
  parts += touched
  changedFiles.push(`${name} (${touched})`)
  if (write) {
    writeFileSync(file, JSON.stringify(doc, null, 2) + '\n')
  }
}

console.log(`${check ? '[check]' : write ? '[write]' : '[dry]'} ${parts} parts in ${files} files`)
if (changedFiles.length) console.log(changedFiles.join('\n'))
if (write && !parts) console.log('nothing to migrate')
