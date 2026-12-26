import { readdir, rm, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { applyWatermark, isWatermarkableImage } from '../../server/utils/files/watermark'

/** Run after Nitro copies public assets, before it generates the asset manifest.
 * Always read the source so repeated builds cannot stamp a copy twice. */
export async function buildWatermarkedAssets(source: string, output: string) {
  const files = (await readdir(output, { recursive: true }))
    .filter(file => isWatermarkableImage(extname(file)))

  async function worker() {
    for (let file = files.pop(); file; file = files.pop()) {
      const marked = await applyWatermark(join(source, file), extname(file))
      if (!marked) continue
      const dest = join(output, file)
      await writeFile(dest, marked)
      // Nitro already generated compressed variants of the original SVGs.
      await Promise.all(['.br', '.gz'].map(suffix => rm(dest + suffix, { force: true })))
    }
  }
  await Promise.all([worker(), worker()])
}
