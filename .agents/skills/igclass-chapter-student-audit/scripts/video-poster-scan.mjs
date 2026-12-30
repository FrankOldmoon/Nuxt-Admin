#!/usr/bin/env node
/**
 * Static scan of public/videos/*.html HyperFrames posters.
 * Catches the classic "poster title is undefined" bug (spec.json missing
 * title/kicker/subtitle and build_video.mjs falling back silently) plus
 * subject-code mismatches (e.g. 0580 video showing "0478" kicker).
 *
 * Usage:
 *   node .agents/skills/igclass-chapter-student-audit/scripts/video-poster-scan.mjs [--dir public/videos]
 * Exit code 1 when any bad poster is found.
 */
import fs from 'node:fs'
import path from 'node:path'

function arg(name, def) {
  const i = process.argv.indexOf('--' + name)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def
}
const dir = path.resolve(arg('dir', 'public/videos'))
if (!fs.existsSync(dir)) {
  console.error(`videos dir not found: ${dir}`)
  process.exit(1)
}
const files = fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort()
const strip = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
const pick = (html, cls) => {
  const m = new RegExp(`<div class="hf-poster-${cls}">([\\s\\S]*?)</div>`).exec(html)
  return m ? strip(m[1]) : null
}
const rawPick = (html, cls) => {
  const m = new RegExp(`<div class="hf-poster-${cls}">([\\s\\S]*?)</div>`).exec(html)
  return m ? m[1].trim() : null
}

const bad = []
for (const f of files) {
  const html = fs.readFileSync(path.join(dir, f), 'utf8')
  const kicker = pick(html, 'kicker')
  const title = pick(html, 'title')
  const sub = pick(html, 'sub')
  const rawTitle = rawPick(html, 'title')
  const problems = []
  for (const [k, v] of Object.entries({ kicker, title, sub })) {
    if (v === null) problems.push(`${k} missing`)
    else if (!v) problems.push(`${k} empty`)
    else if (/\bundefined\b|\bnull\b/i.test(v)) problems.push(`${k} contains undefined/null: "${v}"`)
  }
  const prefix = /^(\d{4})-/.exec(f)?.[1]
  if (prefix && kicker) {
    const codes = kicker.match(/\b\d{4}\b/g) || []
    if (codes.length && !codes.includes(prefix)) problems.push(`kicker subject code ${codes.join('/')} != file prefix ${prefix}: "${kicker}"`)
  }
  if (rawTitle && !rawTitle.includes('<em>') && title) {
    // informational only: title without the <em> code chip
  }
  if (problems.length) bad.push({ file: f, problems, kicker, title, sub })
}
console.log(`scanned ${files.length} video html files, bad ${bad.length}`)
for (const b of bad) console.log(`BAD ${b.file}: ${b.problems.join('; ')} | kicker="${b.kicker}" title="${b.title}" sub="${b.sub}"`)
if (bad.length) process.exit(1)
