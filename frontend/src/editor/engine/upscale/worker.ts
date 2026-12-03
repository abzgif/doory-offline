/**
 * The upscaling worker: decode, run Real-ESRGAN General x4v3 ONNX super-resolution, and encode
 * the result off the editor's main thread so the UI stays responsive.
 */
import { aiUpscaleImageData } from './ai'
import { upscaleImageData } from './core'
import { decodeImage, encodeResult } from './image'
import type { UpscaleWorkerReply, UpscaleWorkerRequest } from './protocol'
import { UpscaleError } from './types'

interface WorkerScope {
  postMessage(message: UpscaleWorkerReply): void
  onmessage: ((event: MessageEvent<UpscaleWorkerRequest>) => void) | null
}

const scope = self as unknown as WorkerScope

async function run(request: Extract<UpscaleWorkerRequest, { type: 'run' }>): Promise<void> {
  const { id } = request
  try {
    const image = await decodeImage(request.image)
    scope.postMessage({ type: 'progress', id, percent: 2 })
    const result =
      request.modelUrl && request.wasmUrl
        ? await aiUpscaleImageData(
            image.rgba,
            image.width,
            image.height,
            request.options.scale,
            request.modelUrl,
            request.wasmUrl,
            (percent) => scope.postMessage({ type: 'progress', id, percent: Math.round(percent * 0.96) }),
          )
        : upscaleImageData(image.rgba, image.width, image.height, {
            scale: request.options.scale,
            method: request.options.method,
            detail: request.options.detail,
            onProgress: (percent) => scope.postMessage({ type: 'progress', id, percent: Math.round(percent * 0.95) }),
          })
    const encoded = await encodeResult(result.data, result.width, result.height, request.options.method ?? 'photo', request.options.maxBytes)
    scope.postMessage({ type: 'progress', id, percent: 100 })
    scope.postMessage({ type: 'done', id, result: encoded })
  } catch (error) {
    // A browser error ("Array buffer allocation failed", a canvas that could not be made) means nothing to
    // the person; the client retries on the main thread or shows its own friendly message.
    scope.postMessage({ type: 'failed', id, message: error instanceof UpscaleError ? error.message : undefined })
  }
}

scope.onmessage = (event) => {
  if (event.data.type === 'run') void run(event.data)
}
