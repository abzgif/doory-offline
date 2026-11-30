/** Public repository of the project. Self-hosters may point this at a fork. */
export const REPO_URL = 'https://github.com/shaongitbd/doory'

/** The address of a new GitHub issue with the title and text already filled in. */
export function newIssueUrl(title: string, body: string): string {
  const params = new URLSearchParams()
  if (title) params.set('title', title)
  if (body) params.set('body', body)
  const query = params.toString()
  return `${REPO_URL}/issues/new${query ? `?${query}` : ''}`
}

/** Open an external URL in the device's dedicated browser instead of the in-app WebView. */
export function openExternalUrl(url: string): void {
  const trimmed = url.trim()
  if (!/^(https?:\/\/|mailto:)/i.test(trimmed)) return

  if (typeof window !== 'undefined') {
    const bridge = (window as Window & { DooryAndroid?: { openExternalUrl?: (target: string) => void } }).DooryAndroid
    if (typeof bridge?.openExternalUrl === 'function') {
      bridge.openExternalUrl(trimmed)
      return
    }

    if ('__TAURI_INTERNALS__' in window) {
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke('open_external_url', { url: trimmed }))
        .catch(() => {
          window.open(trimmed, '_blank', 'noopener,noreferrer')
        })
      return
    }

    window.open(trimmed, '_blank', 'noopener,noreferrer')
  }
}

/**
 * Intercept clicks on external `<a>` links inside the Tauri WebView so they open in the
 * system's default browser application instead of navigating inside the app.
 */
export function installExternalLinkInterceptor(): () => void {
  if (typeof document === 'undefined') return () => undefined

  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented) return
    const target = event.target as Element | null
    const anchor = target?.closest('a[href]') as HTMLAnchorElement | null
    if (!anchor) return

    const href = anchor.getAttribute('href')?.trim()
    if (!href || !/^(https?:\/\/|mailto:)/i.test(href)) return

    if (!href.toLowerCase().startsWith('mailto:')) {
      try {
        const parsed = new URL(href, window.location.href)
        if (parsed.origin === window.location.origin) return
      } catch {
        return
      }
    }

    event.preventDefault()
    event.stopPropagation()
    openExternalUrl(href)
  }

  document.addEventListener('click', onClick, true)
  return () => document.removeEventListener('click', onClick, true)
}
