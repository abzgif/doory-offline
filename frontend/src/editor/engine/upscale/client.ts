import wasmUrlAsset from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { UpscaleWorkerReply, UpscaleWorkerRequest } from './protocol'
import { t } from '../../strings'
import { AI_UPSCALE_MODEL_PATH, aiUpscaleImageData } from './ai'
import { decodeImage, encodeResult } from './image'
import { UpscaleError, type UpscaleRequestOptions } from './types'

export type UpscaleProgress = (percent: number) => void

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError')
}

function resolveAssetUrls(): { modelUrl: string; wasmUrl: string } {
  const base = typeof location !== 'undefined' && location.href ? location.href : 'http://localhost/'
  return {
    modelUrl: new URL(AI_UPSCALE_MODEL_PATH, base).href,
    wasmUrl: new URL(wasmUrlAsset, base).href,
  }
}

async function upscaleInMainThread(
  image: Blob,
  options: UpscaleRequestOptions,
  onProgress?: UpscaleProgress,
  signal?: AbortSignal,
): Promise<Blob> {
  if (signal?.aborted) throw abortError(signal)
  onProgress?.(2)
  await new Promise<void>((r) => setTimeout(r, 0))
  if (signal?.aborted) throw abortError(signal)
  try {
    const { modelUrl, wasmUrl } = resolveAssetUrls()
    const decoded = await decodeImage(image)
    if (signal?.aborted) throw abortError(signal)
    const result = await aiUpscaleImageData(
      decoded.rgba,
      decoded.width,
      decoded.height,
      options.scale,
      modelUrl,
      wasmUrl,
      (percent) => {
        if (!signal?.aborted) onProgress?.(Math.min(96, Math.max(4, percent)))
      },
      signal,
      true,
    )
    if (signal?.aborted) throw abortError(signal)
    const encoded = await encodeResult(result.data, result.width, result.height, options.method ?? 'photo', options.maxBytes)
    if (signal?.aborted) throw abortError(signal)
    onProgress?.(100)
    return encoded
  } catch (err) {
    if (signal?.aborted) throw abortError(signal)
    if (err instanceof UpscaleError) throw err
    throw new UpscaleError(t.errors.upscale)
  }
}

/**
 * Runs one AI upscale using Real-ESRGAN General x4v3 (`realesr-general-x4v3.onnx`) in a dedicated
 * Web Worker and returns the encoded image. Automatically falls back to main-thread processing if
 * the worker cannot start or fails in a WebView/Safari environment.
 */
export function upscaleImage(image: Blob, options: UpscaleRequestOptions, onProgress?: UpscaleProgress, signal?: AbortSignal): Promise<Blob> {
  if (signal?.aborted) return Promise.reject(abortError(signal))

  const canUseWorker = typeof Worker !== 'undefined'
  if (!canUseWorker) {
    return upscaleInMainThread(image, options, onProgress, signal)
  }

  let worker: Worker
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'doory-upscale' })
  } catch {
    return upscaleInMainThread(image, options, onProgress, signal)
  }

  return new Promise<Blob>((resolve, reject) => {
    let settled = false
    const finish = (done: () => void): void => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      worker.terminate()
      done()
    }
    const fallbackOrReject = (fallbackError: UpscaleError): void => {
      finish(() => {
        if (typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
          upscaleInMainThread(image, options, onProgress, signal)
            .then(resolve)
            .catch(() => reject(fallbackError))
        } else {
          reject(fallbackError)
        }
      })
    }
    const onAbort = (): void => finish(() => reject(signal ? abortError(signal) : new DOMException('Aborted', 'AbortError')))

    signal?.addEventListener('abort', onAbort, { once: true })
    onProgress?.(0)
    worker.onmessage = (event: MessageEvent<UpscaleWorkerReply>) => {
      const reply = event.data
      if (reply.type === 'progress') {
        if (!settled) onProgress?.(reply.percent)
        return
      }
      if (reply.type === 'done') {
        finish(() => resolve(reply.result))
      } else if (!reply.message) {
        fallbackOrReject(new UpscaleError(t.errors.upscale))
      } else {
        finish(() => reject(new UpscaleError(reply.message || t.errors.upscale)))
      }
    }
    // An uncaught error in the worker (module load failure, WebKit OffscreenCanvas bug, etc.) falls back to main thread.
    worker.onerror = () => fallbackOrReject(new UpscaleError(t.errors.upscale))
    worker.onmessageerror = () => fallbackOrReject(new UpscaleError(t.errors.upscale))

    const { modelUrl, wasmUrl } = resolveAssetUrls()
    const request: UpscaleWorkerRequest = { type: 'run', id: 1, image, options, modelUrl, wasmUrl }
    worker.postMessage(request)
  })
}
