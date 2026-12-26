import { mkdtemp, readFile, rm, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { applyWatermark, clearWatermarkCache } from '../../../server/utils/files/watermark'
import { buildWatermarkedAssets } from '../../../scripts/igclass/buildWatermarkedAssets'

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'igclass-images-'))
})
afterEach(async () => {
  clearWatermarkCache()
  await rm(dir, { recursive: true, force: true })
})

it('composites pixels at bottom right and keeps the source intact', async () => {
  const file = join(dir, 'figure.png')
  const original = await sharp({ create: { width: 600, height: 300, channels: 3, background: 'white' } }).png().toBuffer()
  await writeFile(file, original)
  const [a, b] = await Promise.all([applyWatermark(file, '.png'), applyWatermark(file, '.PNG')])
  expect(a).toBe(b)
  expect(a).toBeTruthy()
  const pixels = await sharp(a!).removeAlpha().raw().toBuffer()
  expect(pixels.subarray(0, 600 * 260 * 3).every(v => v === 255)).toBe(true)
  expect(pixels.subarray(600 * 260 * 3).some(v => v < 240)).toBe(true)
  expect(await readFile(file)).toEqual(original)
})

it('embeds one logo in the published SVG and removes unmarked compressed variants', async () => {
  const output = join(dir, 'output')
  await mkdir(output)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 20 600 300"></svg>'
  const dest = join(output, 'figure.svg')
  await writeFile(join(dir, 'figure.svg'), svg)
  await copyFile(join(dir, 'figure.svg'), dest)
  await writeFile(dest + '.br', 'stale')
  await buildWatermarkedAssets(dir, output)
  await buildWatermarkedAssets(dir, output)
  const published = await readFile(dest, 'utf8')
  expect(published.match(/data:image\/png;base64/g)).toHaveLength(1)
  expect(published).toContain('x="541"')
  await expect(readFile(dest + '.br')).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await readFile(join(dir, 'figure.svg'), 'utf8')).toBe(svg)
})

it.each(['gif', 'webp'] as const)('marks both frames of an animated %s', async (ext) => {
  const file = join(dir, 'figure.' + ext)
  const raw = Buffer.alloc(400 * 400 * 3, 255)
  raw.fill(180, raw.length / 2)
  await sharp(raw, { raw: { width: 400, height: 400, channels: 3, pageHeight: 200 } })[ext]({ delay: [100, 200], loop: 0 }).toFile(file)
  const marked = await applyWatermark(file, '.' + ext)
  expect(marked).toBeTruthy()
  const image = sharp(marked!, { animated: true })
  expect((await image.metadata()).delay).toEqual([100, 200])
  const pixels = await image.removeAlpha().raw().toBuffer()
  expect(pixels.subarray(400 * 175 * 3, pixels.length / 2).some(v => v < 230)).toBe(true)
  expect(pixels.subarray(400 * 375 * 3).some(v => v < 160)).toBe(true)
})
