/**
 * Lightweight public SDK subpath for build-time asset helpers.
 *
 * Kept separate from the main `server/sdk` index so build-time consumers (e.g.
 * a module's Nuxt setup hook) do not pull the database/runtime services when
 * they only need pure file helpers.
 */
export { applyWatermark, isWatermarkableImage } from '../utils/files/watermark'
