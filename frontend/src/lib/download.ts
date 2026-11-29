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
 */
export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof window !== 'undefined' && typeof window.DooryAndroid?.saveFile === 'function') {
    void (async () => {
      try {
        const base64 = await blobToBase64(blob)
        const mimeType = filename.toLowerCase().endsWith('.doory')
          ? 'application/octet-stream'
          : blob.type || 'application/octet-stream'
        window.DooryAndroid?.saveFile?.(filename, mimeType, base64)
      } catch {
        browserDownload(blob, filename)
      }
    })()
    return
  }

  if (!isTauriRuntime()) {
    browserDownload(blob, filename)
    return
  }

  void (async () => {
    try {
      const [{ save }, { writeFile }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/plugin-fs'),
      ])
      const ext = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() : undefined
      const path = await save({
        defaultPath: filename,
        filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined,
      })
      if (!path) return
      const bytes = new Uint8Array(await blob.arrayBuffer())
      await writeFile(path, bytes)
    } catch {
      browserDownload(blob, filename)
    }
  })()
}
