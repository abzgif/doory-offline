/** Decoding to RGBA and encoding the result, using OffscreenCanvas in workers or HTMLCanvasElement on the main thread. */
import { MAX_OUTPUT_PIXELS, UpscaleError } from './types'

export interface DecodedImage {
  rgba: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
}

function decodeViaHtmlImage(blob: Blob): Promise<DecodedImage> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof FileReader === 'undefined') {
    return Promise.reject(new UpscaleError('This image cannot be decoded.'))
  }
  return new Promise<DecodedImage>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new UpscaleError('This image cannot be decoded.'))
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!dataUrl) {
        reject(new UpscaleError('This image cannot be decoded.'))
        return
      }
      const img = new Image()
      img.onload = () => {
        const width = img.naturalWidth || img.width
        const height = img.naturalHeight || img.height
        if (width < 1 || height < 1 || width * height > MAX_OUTPUT_PIXELS) {
          reject(new UpscaleError('The image is too large to upscale.'))
          return
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          reject(new UpscaleError('A canvas could not be created for this image.'))
          return
        }
        ctx.drawImage(img, 0, 0)
        const { data } = ctx.getImageData(0, 0, width, height)
        resolve({ rgba: data as Uint8ClampedArray<ArrayBuffer>, width, height })
      }
      img.onerror = () => reject(new UpscaleError('This image cannot be decoded.'))
      img.src = dataUrl
    }
    reader.readAsDataURL(blob)
  })
}

/**
 * Decodes `blob` into straight RGBA bytes. The whole photo is decoded even when the design only
 * shows a crop, because the upscaled asset keeps the uncropped source.
 */
export async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null
    try {
      bitmap = await createImageBitmap(blob)
      const { width, height } = bitmap
      if (width < 1 || height < 1 || width * height > MAX_OUTPUT_PIXELS) {
        throw new UpscaleError('The image is too large to upscale.')
      }
      if (typeof OffscreenCanvas !== 'undefined') {
        try {
          const offscreen = new OffscreenCanvas(width, height)
          const context = offscreen.getContext('2d', { willReadFrequently: true })
          if (context) {
            context.drawImage(bitmap, 0, 0)
            const { data } = context.getImageData(0, 0, width, height)
            return { rgba: data as Uint8ClampedArray<ArrayBuffer>, width, height }
          }
        } catch {
          // Fall through to HTMLCanvasElement if on main thread
        }
      }
      if (typeof document !== 'undefined') {
        const htmlCanvas = document.createElement('canvas')
        htmlCanvas.width = width
        htmlCanvas.height = height
        const context = htmlCanvas.getContext('2d', { willReadFrequently: true })
        if (context) {
          context.drawImage(bitmap, 0, 0)
          const { data } = context.getImageData(0, 0, width, height)
          return { rgba: data as Uint8ClampedArray<ArrayBuffer>, width, height }
        }
      }
      throw new Error('2d canvas context unavailable')
    } catch (err) {
      if (err instanceof UpscaleError) throw err
      if (typeof document !== 'undefined') return decodeViaHtmlImage(blob)
      throw new UpscaleError('This image cannot be decoded.')
    } finally {
      bitmap?.close()
    }
  }
  return decodeViaHtmlImage(blob)
}

/** A photo this size still fits in a lossless PNG most of the time; larger ones start as WebP/JPEG. */
const LOSSLESS_LIMIT_PIXELS = 12_000_000

async function canvasToBlob(canvas: OffscreenCanvas | HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    return canvas.convertToBlob({ type, quality })
  }
  return new Promise<Blob>((resolve, reject) => {
    ;(canvas as HTMLCanvasElement).toBlob(
      (b) => (b ? resolve(b) : reject(new UpscaleError('The upscaled image could not be encoded.'))),
      type,
      quality,
    )
  })
}

function makeEncodingCanvas(rgba: Uint8ClampedArray<ArrayBuffer>, width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const offscreen = new OffscreenCanvas(width, height)
      const ctx = offscreen.getContext('2d')
      if (ctx) {
        ctx.putImageData(new ImageData(rgba, width, height), 0, 0)
        return offscreen
      }
    } catch {
      // Fall through to HTMLCanvasElement when on main thread
    }
  }
  if (typeof document !== 'undefined') {
    const htmlCanvas = document.createElement('canvas')
    htmlCanvas.width = width
    htmlCanvas.height = height
    const ctx = htmlCanvas.getContext('2d')
    if (ctx) {
      ctx.putImageData(new ImageData(rgba, width, height), 0, 0)
      return htmlCanvas
    }
  }
  throw new UpscaleError('A canvas could not be created for the result.')
}

export async function encodeResult(rgba: Uint8ClampedArray<ArrayBuffer>, width: number, height: number, method: 'photo' | 'pixel', maxBytes = Number.POSITIVE_INFINITY): Promise<Blob> {
  const canvas = makeEncodingCanvas(rgba, width, height)

  // Pixel art keeps exact colours in a PNG. A small photograph gets the same lossless treatment; a
  // large one would make a very big PNG, so it starts as WebP (or JPEG on Safari/WebKit) and only
  // falls back to lower qualities when the upload limit requires it.
  if (method === 'pixel' || width * height <= LOSSLESS_LIMIT_PIXELS) {
    const png = await canvasToBlob(canvas, 'image/png')
    if (png.size <= maxBytes) return png
    if (method === 'pixel') throw new UpscaleError('The result is too large to upload. Choose a smaller factor.')
  }

  let blob = await canvasToBlob(canvas, 'image/webp', 0.95)
  if (blob.type === 'image/webp') {
    for (const quality of [0.88, 0.8, 0.7]) {
      if (blob.size <= maxBytes) return blob
      blob = await canvasToBlob(canvas, 'image/webp', quality)
    }
    if (blob.size <= maxBytes) return blob
  }

  // Safari/WebKit canvas does not encode WebP (it returns PNG). Fall back to JPEG for large photos.
  if (blob.size <= maxBytes) return blob
  let jpg = await canvasToBlob(canvas, 'image/jpeg', 0.92)
  for (const quality of [0.85, 0.78, 0.7]) {
    if (jpg.size <= maxBytes) return jpg
    jpg = await canvasToBlob(canvas, 'image/jpeg', quality)
  }
  if (jpg.size > maxBytes) throw new UpscaleError('The result is too large to upload. Choose a smaller factor.')
  return jpg
}
