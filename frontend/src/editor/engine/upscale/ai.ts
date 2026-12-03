/**
 * Local AI super-resolution using Real-ESRGAN General x4v3 (`realesr-general-x4v3.onnx`, ~4.6 MB)
 * via `onnxruntime-web/wasm`. Runs in overlapping 128×128 tiles so memory stays small on both
 * desktop and mobile, with zero visible tile seams and full alpha-channel preservation.
 */
import * as ort from 'onnxruntime-web/wasm'
import { targetSize, UpscaleError } from './types'

export const AI_UPSCALE_MODEL_PATH = '/media/models/realesr-general-x4v3.onnx'

const MODEL_SCALE = 4
const TILE_SIZE = 128
const TILE_PAD = 8

let cachedSessionPromise: Promise<ort.InferenceSession> | null = null
let cachedModelUrl = ''

function getSession(modelUrl: string, wasmUrl: string): Promise<ort.InferenceSession> {
  if (cachedSessionPromise && cachedModelUrl === modelUrl) return cachedSessionPromise
  cachedModelUrl = modelUrl
  cachedSessionPromise = (async () => {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl }
    ort.env.wasm.numThreads = 1
    ort.env.wasm.proxy = false

    const res = await fetch(modelUrl)
    if (!res.ok) {
      throw new UpscaleError(`Could not load the AI upscale model (HTTP ${res.status}).`)
    }
    const buffer = await res.arrayBuffer()
    return ort.InferenceSession.create(new Uint8Array(buffer), {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    })
  })().catch((err) => {
    cachedSessionPromise = null
    throw err
  })
  return cachedSessionPromise
}

/** Bilinear resize of an RGBA buffer (used for cleanly downsampling 4× AI output to 2× and upscaling alpha). */
function resizeRgbaBilinear(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(dw * dh * 4))
  const scaleX = sw / dw
  const scaleY = sh / dh
  for (let y = 0; y < dh; y++) {
    const fy = (y + 0.5) * scaleY - 0.5
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)))
    const y1 = Math.min(sh - 1, y0 + 1)
    const wy = Math.max(0, fy - y0)
    const iy = 1 - wy
    const row0 = y0 * sw * 4
    const row1 = y1 * sw * 4
    const dstRow = y * dw * 4
    for (let x = 0; x < dw; x++) {
      const fx = (x + 0.5) * scaleX - 0.5
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)))
      const x1 = Math.min(sw - 1, x0 + 1)
      const wx = Math.max(0, fx - x0)
      const ix = 1 - wx

      const p00 = row0 + x0 * 4
      const p10 = row0 + x1 * 4
      const p01 = row1 + x0 * 4
      const p11 = row1 + x1 * 4
      const w00 = ix * iy
      const w10 = wx * iy
      const w01 = ix * wy
      const w11 = wx * wy

      const d = dstRow + x * 4
      out[d] = Math.round(src[p00] * w00 + src[p10] * w10 + src[p01] * w01 + src[p11] * w11)
      out[d + 1] = Math.round(src[p00 + 1] * w00 + src[p10 + 1] * w10 + src[p01 + 1] * w01 + src[p11 + 1] * w11)
      out[d + 2] = Math.round(src[p00 + 2] * w00 + src[p10 + 2] * w10 + src[p01 + 2] * w01 + src[p11 + 2] * w11)
      out[d + 3] = Math.round(src[p00 + 3] * w00 + src[p10 + 3] * w10 + src[p01 + 3] * w01 + src[p11 + 3] * w11)
    }
  }
  return out
}

function resizeAlphaBilinear(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  dst: Uint8ClampedArray,
  dw: number,
  dh: number,
): void {
  const scaleX = sw / dw
  const scaleY = sh / dh
  for (let y = 0; y < dh; y++) {
    const fy = (y + 0.5) * scaleY - 0.5
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)))
    const y1 = Math.min(sh - 1, y0 + 1)
    const wy = Math.max(0, fy - y0)
    const iy = 1 - wy
    const row0 = y0 * sw * 4
    const row1 = y1 * sw * 4
    const dstRow = y * dw * 4
    for (let x = 0; x < dw; x++) {
      const fx = (x + 0.5) * scaleX - 0.5
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)))
      const x1 = Math.min(sw - 1, x0 + 1)
      const wx = Math.max(0, fx - x0)
      const ix = 1 - wx

      const a00 = src[row0 + x0 * 4 + 3]
      const a10 = src[row0 + x1 * 4 + 3]
      const a01 = src[row1 + x0 * 4 + 3]
      const a11 = src[row1 + x1 * 4 + 3]
      dst[dstRow + x * 4 + 3] = Math.round(a00 * ix * iy + a10 * wx * iy + a01 * ix * wy + a11 * wx * wy)
    }
  }
}

export interface AiUpscaleResult {
  data: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
}

export async function aiUpscaleImageData(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  scale: number,
  modelUrl: string,
  wasmUrl: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
  yieldBetweenTiles = false,
): Promise<AiUpscaleResult> {
  const target = targetSize(width, height, scale)
  onProgress?.(4)
  const session = await getSession(modelUrl, wasmUrl)
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  onProgress?.(10)

  const inputName = session.inputNames[0] ?? 'input'
  const outputName = session.outputNames[0] ?? 'output'

  // Check if the image has any transparency
  let hasAlpha = false
  for (let i = 3; i < source.length; i += 4) {
    if (source[i] < 255) {
      hasAlpha = true
      break
    }
  }

  const out4W = width * MODEL_SCALE
  const out4H = height * MODEL_SCALE
  const out4 = new Uint8ClampedArray(new ArrayBuffer(out4W * out4H * 4))

  const tilesX = Math.ceil(width / TILE_SIZE)
  const tilesY = Math.ceil(height / TILE_SIZE)
  const totalTiles = tilesX * tilesY
  let doneTiles = 0

  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

      const x0 = tx * TILE_SIZE
      const y0 = ty * TILE_SIZE
      const x1 = Math.min(x0 + TILE_SIZE, width)
      const y1 = Math.min(y0 + TILE_SIZE, height)

      // Padded input tile (clamped to image boundaries)
      const px0 = Math.max(0, x0 - TILE_PAD)
      const py0 = Math.max(0, y0 - TILE_PAD)
      const px1 = Math.min(width, x1 + TILE_PAD)
      const py1 = Math.min(height, y1 + TILE_PAD)
      const tw = px1 - px0
      const th = py1 - py0

      // Build planar NCHW float32 tensor [1, 3, th, tw] in [0, 1]
      const planeSize = tw * th
      const inputData = new Float32Array(3 * planeSize)
      for (let y = 0; y < th; y++) {
        const srcRow = (py0 + y) * width * 4
        const rowOff = y * tw
        for (let x = 0; x < tw; x++) {
          const si = srcRow + (px0 + x) * 4
          const di = rowOff + x
          inputData[di] = source[si] / 255
          inputData[planeSize + di] = source[si + 1] / 255
          inputData[2 * planeSize + di] = source[si + 2] / 255
        }
      }

      const tensor = new ort.Tensor('float32', inputData, [1, 3, th, tw])
      const results = await session.run({ [inputName]: tensor }, [outputName])
      const outTensor = results[outputName]
      if (!outTensor || !(outTensor.data instanceof Float32Array)) {
        throw new UpscaleError('The AI upscaler returned an unexpected result.')
      }

      const outData = outTensor.data
      const outTw = tw * MODEL_SCALE
      const outTh = th * MODEL_SCALE
      const outPlane = outTw * outTh

      // Crop out the overlap padding and copy the valid region into out4
      const cropLeft = (x0 - px0) * MODEL_SCALE
      const cropTop = (y0 - py0) * MODEL_SCALE
      const validW = (x1 - x0) * MODEL_SCALE
      const validH = (y1 - y0) * MODEL_SCALE
      const dstLeft = x0 * MODEL_SCALE
      const dstTop = y0 * MODEL_SCALE

      for (let y = 0; y < validH; y++) {
        const sy = cropTop + y
        const dy = dstTop + y
        const outRowBase = sy * outTw
        const dstRowBase = dy * out4W * 4
        for (let x = 0; x < validW; x++) {
          const si = outRowBase + cropLeft + x
          const di = dstRowBase + (dstLeft + x) * 4
          const r = outData[si]
          const g = outData[outPlane + si]
          const b = outData[2 * outPlane + si]
          out4[di] = r <= 0 ? 0 : r >= 1 ? 255 : Math.round(r * 255)
          out4[di + 1] = g <= 0 ? 0 : g >= 1 ? 255 : Math.round(g * 255)
          out4[di + 2] = b <= 0 ? 0 : b >= 1 ? 255 : Math.round(b * 255)
          out4[di + 3] = 255
        }
      }

      doneTiles++
      const pct = 10 + Math.round((doneTiles / totalTiles) * 82)
      onProgress?.(pct)

      if (yieldBetweenTiles) {
        await new Promise<void>((r) => setTimeout(r, 0))
      }
    }
  }

  if (hasAlpha) {
    resizeAlphaBilinear(source, width, height, out4, out4W, out4H)
  }

  // If the user requested 2× (or any factor != 4×), cleanly downsample the 4× AI result to exact target dimensions
  if (target.width !== out4W || target.height !== out4H) {
    const resized = resizeRgbaBilinear(out4, out4W, out4H, target.width, target.height)
    onProgress?.(96)
    return { data: resized, width: target.width, height: target.height }
  }

  onProgress?.(96)
  return { data: out4, width: out4W, height: out4H }
}
