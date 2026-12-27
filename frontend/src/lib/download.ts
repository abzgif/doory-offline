function browserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

function isAndroidTauriRuntime(): boolean {
  return isTauriRuntime() && /Android/i.test(navigator.userAgent)
}

type AndroidResult = (success: boolean, message: string) => void

declare global {
  interface Window {
    __dooryAndroidResult?: (callbackId: string, success: boolean, message: string) => void
  }
}

const androidCallbacks = new Map<string, AndroidResult>()
let androidCallbackSequence = 0

function callAndroidBridge(call: (callbackId: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const callbackId = `doory-${Date.now()}-${androidCallbackSequence++}`
    androidCallbacks.set(callbackId, (success, message) => {
      if (success) resolve()
      else if (message === 'cancelled') reject(new DOMException('Save cancelled.', 'AbortError'))
      else reject(new Error(message || 'The Android export failed.'))
    })
    window.__dooryAndroidResult = (id, success, message) => {
      const callback = androidCallbacks.get(id)
      if (!callback) return
      androidCallbacks.delete(id)
      callback(success, message)
    }
    try {
      call(callbackId)
    } catch (error) {
      androidCallbacks.delete(callbackId)
      reject(error instanceof Error ? error : new Error('The Android export failed.'))
    }
  })
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file data'))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(blob)
  })
}

/**
 * Saves an exported file:
 * - On Android (Tauri): uses the native ActivityResult CreateDocument bridge so files write full bytes instead of 0 KB.
 * - On Desktop (Tauri): uses Tauri's native Save dialog + plugin-fs.
 * - On Web: uses standard browser download.
 *
 * Android failures are propagated to the caller. Falling back to an anchor
 * download inside the WebView would silently lose the file.
 */
export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  const bridge = typeof window !== 'undefined' ? window.DooryAndroid : undefined
  if (bridge || isAndroidTauriRuntime()) {
    if (typeof bridge?.saveFile !== 'function') {
      throw new Error('Android file saving is unavailable in this build.')
    }
    const base64 = await blobToBase64(blob)
    const mimeType = filename.toLowerCase().endsWith('.doory')
      ? 'application/octet-stream'
      : blob.type || 'application/octet-stream'
    await callAndroidBridge((callbackId) => bridge.saveFile?.(filename, mimeType, base64, callbackId))
    return
  }

  if (!isTauriRuntime()) {
    browserDownload(blob, filename)
    return
  }

  const [{ save }, { writeFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ])
  const ext = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() : undefined
  const path = await save({
    defaultPath: filename,
    filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined,
  })
  if (!path) throw new DOMException('Save cancelled.', 'AbortError')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  await writeFile(path, bytes)
}

/** Copies a PNG through the Android bridge when it is available. */
export async function copyPngWithAndroidBridge(blob: Blob): Promise<boolean> {
  const bridge = typeof window !== 'undefined' ? window.DooryAndroid : undefined
  if (typeof bridge?.copyImage !== 'function') return false
  const base64 = await blobToBase64(blob)
  await callAndroidBridge((callbackId) => bridge.copyImage?.(base64, callbackId))
  return true
}
