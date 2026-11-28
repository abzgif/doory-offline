export const APP_VERSION = '0.1.0'
export const OFFLINE_REPO_SLUG = 'abzgif/doory-offline'
export const OFFLINE_REPO_URL = `https://github.com/${OFFLINE_REPO_SLUG}`
export const OFFLINE_RELEASES_URL = `${OFFLINE_REPO_URL}/releases`
const LATEST_RELEASE_API = `https://api.github.com/repos/${OFFLINE_REPO_SLUG}/releases/latest`

export function isDesktopApp(): boolean {
  if (typeof window === 'undefined') return false
  const isTauri = '__TAURI_INTERNALS__' in window
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  return isTauri && !isMobile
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

interface GitHubReleaseResponse {
  tag_name?: string
  name?: string
  body?: string
  html_url?: string
  published_at?: string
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

    if (compareVersions(latestVersion, APP_VERSION) > 0) {
      return {
        status: 'update-available',
        currentVersion: APP_VERSION,
        latestVersion,
        releaseName: data.name?.trim() || `v${latestVersion}`,
        notes: data.body?.trim() || '',
        releaseUrl,
        publishedAt: data.published_at ?? null,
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
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      message: 'Could not reach GitHub. Connect to the internet to check for updates.',
    }
  }
}
