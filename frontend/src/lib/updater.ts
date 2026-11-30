export const APP_VERSION = '0.1.3'
export const OFFLINE_REPO_SLUG = 'abzgif/doory-offline'
export const OFFLINE_REPO_URL = `https://github.com/${OFFLINE_REPO_SLUG}`
export const OFFLINE_RELEASES_URL = `${OFFLINE_REPO_URL}/releases`
const LATEST_RELEASE_API = `https://api.github.com/repos/${OFFLINE_REPO_SLUG}/releases/latest`
const FALLBACK_CONFIG_URL = `https://raw.githubusercontent.com/${OFFLINE_REPO_SLUG}/main/frontend/src-tauri/tauri.conf.json`

export type AppPlatform = 'macos' | 'windows' | 'linux' | 'android' | 'ios' | 'web'

export interface ReleaseAsset {
  name: string
  url: string
  size: number
}

export function isTauriApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export function detectPlatform(): AppPlatform {
  if (typeof navigator === 'undefined') return 'web'
  const ua = navigator.userAgent || ''
  if (/Android/i.test(ua)) return 'android'
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  if (/Mac/i.test(ua)) return 'macos'
  if (/Win/i.test(ua)) return 'windows'
  if (/Linux/i.test(ua)) return 'linux'
  return 'web'
}

export function isDesktopApp(): boolean {
  if (!isTauriApp()) return false
  const p = detectPlatform()
  return p === 'macos' || p === 'windows' || p === 'linux'
}

export function supportsInAppInstall(): boolean {
  return isDesktopApp()
}

function parseSemver(raw: string): number[] {
  return raw
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
}

/** Returns > 0 if `a` is newer than `b`, < 0 if older, 0 if equal. */
export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

export type UpdateCheckResult =
  | {
      status: 'update-available'
      currentVersion: string
      latestVersion: string
      releaseName: string
      notes: string
      releaseUrl: string
      publishedAt: string | null
      asset: ReleaseAsset | null
    }
  | {
      status: 'up-to-date'
      currentVersion: string
      latestVersion: string
      releaseUrl: string
    }
  | {
      status: 'no-releases'
      currentVersion: string
      releasesUrl: string
    }
  | {
      status: 'error'
      currentVersion: string
      message: string
    }

interface GitHubReleaseAsset {
  name?: string
  browser_download_url?: string
  size?: number
}

interface GitHubReleaseResponse {
  tag_name?: string
  name?: string
  body?: string
  html_url?: string
  published_at?: string
  assets?: GitHubReleaseAsset[]
}

function pickPlatformAsset(assets: GitHubReleaseAsset[] | undefined, platform: AppPlatform): ReleaseAsset | null {
  if (!assets || assets.length === 0) return null
  const valid = assets
    .filter((a): a is Required<GitHubReleaseAsset> => Boolean(a.name && a.browser_download_url))
    .map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size ?? 0 }))

  const find = (re: RegExp): ReleaseAsset | null => valid.find((a) => re.test(a.name)) ?? null

  switch (platform) {
    case 'macos':
      return find(/universal.*\.dmg$/i) ?? find(/aarch64.*\.dmg$/i) ?? find(/\.dmg$/i)
    case 'windows':
      return find(/-setup\.exe$/i) ?? find(/\.exe$/i) ?? find(/\.msi$/i)
    case 'linux':
      return find(/\.AppImage$/i) ?? find(/\.deb$/i)
    case 'android':
      return find(/\.apk$/i)
    case 'ios':
      return find(/\.ipa$/i)
    default:
      return null
  }
}

async function checkViaRawConfig(signal?: AbortSignal): Promise<UpdateCheckResult | null> {
  try {
    const res = await fetch(FALLBACK_CONFIG_URL, { cache: 'no-store', signal })
    if (!res.ok) return null
    const data = (await res.json()) as { version?: string }
    const latestVersion = (data.version ?? '').trim().replace(/^v/i, '')
    if (!latestVersion) return null
    const releaseUrl = `${OFFLINE_RELEASES_URL}/latest`
    if (compareVersions(latestVersion, APP_VERSION) > 0) {
      return {
        status: 'update-available',
        currentVersion: APP_VERSION,
        latestVersion,
        releaseName: `Doory Offline v${latestVersion}`,
        notes: '',
        releaseUrl,
        publishedAt: null,
        asset: null,
      }
    }
    return {
      status: 'up-to-date',
      currentVersion: APP_VERSION,
      latestVersion,
      releaseUrl,
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    return null
  }
}

export async function checkForDesktopUpdate(signal?: AbortSignal): Promise<UpdateCheckResult> {
  try {
    const response = await fetch(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    })
    if (response.status === 404) {
      return {
        status: 'no-releases',
        currentVersion: APP_VERSION,
        releasesUrl: OFFLINE_RELEASES_URL,
      }
    }
    if (!response.ok) {
      const fallback = await checkViaRawConfig(signal)
      if (fallback) return fallback
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: `GitHub returned HTTP ${response.status}. Try again later.`,
      }
    }
    const data = (await response.json()) as GitHubReleaseResponse
    const latestTag = (data.tag_name ?? '').trim()
    const latestVersion = latestTag.replace(/^v/i, '') || APP_VERSION
    const releaseUrl = data.html_url || OFFLINE_RELEASES_URL
    const asset = pickPlatformAsset(data.assets, detectPlatform())

    if (compareVersions(latestVersion, APP_VERSION) > 0) {
      return {
        status: 'update-available',
        currentVersion: APP_VERSION,
        latestVersion,
        releaseName: data.name?.trim() || `v${latestVersion}`,
        notes: data.body?.trim() || '',
        releaseUrl,
        publishedAt: data.published_at ?? null,
        asset,
      }
    }

    return {
      status: 'up-to-date',
      currentVersion: APP_VERSION,
      latestVersion,
      releaseUrl,
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    const fallback = await checkViaRawConfig(signal)
    if (fallback) return fallback
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      message: 'Could not reach GitHub. Connect to the internet to check for updates.',
    }
  }
}

export interface DownloadProgress {
  loaded: number
  total: number
  percent: number | null
}

/**
 * Downloads the release asset inside the app (with live progress) and launches the native installer
 * on desktop (macOS DMG, Windows EXE/MSI, Linux AppImage/DEB), or hands the direct APK URL to Android.
 */
export async function downloadAndInstallUpdate(
  asset: ReleaseAsset,
  onProgress?: (progress: DownloadProgress) => void,
  signal?: AbortSignal,
): Promise<{ installed: boolean; savedPath?: string }> {
  const platform = detectPlatform()

  // On Android, trigger the system download manager / browser directly so Android prompts to install the APK.
  if (platform === 'android') {
    const bridge = (window as Window & { DooryAndroid?: { openExternalUrl?: (url: string) => void } }).DooryAndroid
    if (typeof bridge?.openExternalUrl === 'function') {
      bridge.openExternalUrl(asset.url)
    } else {
      window.open(asset.url, '_blank', 'noopener,noreferrer')
    }
    return { installed: false }
  }

  // On desktop Tauri, stream the installer with progress and launch it natively via Rust.
  if (isDesktopApp()) {
    const response = await fetch(asset.url, { signal })
    if (!response.ok) {
      throw new Error(`Download failed (HTTP ${response.status}).`)
    }
    const total = Number(response.headers.get('content-length') || asset.size || 0)
    const reader = response.body?.getReader()
    const chunks: Uint8Array[] = []
    let loaded = 0

    if (reader) {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          chunks.push(value)
          loaded += value.byteLength
          onProgress?.({
            loaded,
            total,
            percent: total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null,
          })
        }
      }
    } else {
      const buf = new Uint8Array(await response.arrayBuffer())
      chunks.push(buf)
      loaded = buf.byteLength
      onProgress?.({ loaded, total: loaded, percent: 100 })
    }

    const combined = new Uint8Array(loaded)
    let offset = 0
    for (const chunk of chunks) {
      combined.set(chunk, offset)
      offset += chunk.byteLength
    }

    const { invoke } = await import('@tauri-apps/api/core')
    const savedPath = await invoke<string>('save_and_install_update', {
      filename: asset.name,
      bytes: Array.from(combined),
    })
    return { installed: true, savedPath }
  }

  // Web preview fallback: open the asset download link directly.
  window.open(asset.url, '_blank', 'noopener,noreferrer')
  return { installed: false }
}
