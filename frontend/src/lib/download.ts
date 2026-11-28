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

/**
 * Saves an exported file: uses Tauri's native Save dialog on desktop when running inside Tauri,
 * and falls back cleanly to a browser/WebView download on web or mobile.
 */
export function downloadBlob(blob: Blob, filename: string): void {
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
