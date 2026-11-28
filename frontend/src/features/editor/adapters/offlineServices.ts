import { localRepository, type LocalRepository } from '@/lib/local'
import { uuid as newUuid } from '@/lib/uuid'
import type {
  AssetRef,
  CommentViewer,
  EditorServices,
  UserFontsService,
  VideoService,
} from '@/types/adapter'
import type {
  BrandKit,
  CommentInput,
  CommentMove,
  CommentT,
  FontCategory,
  FontFamily,
  FontVariant,
  Page,
  UserFontUploadInput,
  UserFontUploadOptions,
  VersionDetail,
  VersionSummary,
  VideoInfo,
} from '@/types/api'
import type { DoryDocument } from '@/types/document'

const BRAND_STORAGE_KEY = 'doory.offline.brandKits.v1'
const USER_FONTS_KEY = 'doory.offline.userFonts.v1'
const VERSIONS_KEY_PREFIX = 'doory.offline.versions.v1.'
const COMMENTS_KEY_PREFIX = 'doory.offline.comments.v1.'
const VIDEOS_META_KEY = 'doory.offline.videos.v1'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/* -------------------------------------------------------------------------- */
/*  Local Brand Kits                                                          */
/* -------------------------------------------------------------------------- */

export function createLocalBrandService(): NonNullable<EditorServices['brand']> {
  return {
    async list(): Promise<BrandKit[]> {
      return readJson<BrandKit[]>(BRAND_STORAGE_KEY, [])
    },
    async save(kit: BrandKit): Promise<BrandKit> {
      const all = readJson<BrandKit[]>(BRAND_STORAGE_KEY, [])
      const now = new Date().toISOString()
      const saved: BrandKit = {
        ...kit,
        id: kit.id || newUuid(),
        created_at: kit.created_at || now,
        updated_at: now,
      }
      const idx = all.findIndex((k) => k.id === saved.id)
      let next = idx >= 0 ? all.map((k, i) => (i === idx ? saved : k)) : [...all, saved]
      if (saved.is_default) {
        next = next.map((k) => (k.id === saved.id ? k : { ...k, is_default: false }))
      }
      writeJson(BRAND_STORAGE_KEY, next)
      return saved
    },
    async remove(id: string): Promise<void> {
      const all = readJson<BrandKit[]>(BRAND_STORAGE_KEY, [])
      writeJson(
        BRAND_STORAGE_KEY,
        all.filter((k) => k.id !== id),
      )
    },
  }
}

/* -------------------------------------------------------------------------- */
/*  Local Custom User Fonts (IndexedDB blobs + localStorage metadata)         */
/* -------------------------------------------------------------------------- */

interface StoredFontVariant {
  weight: number
  style: 'normal' | 'italic'
  assetId: string
}

interface StoredUserFont {
  id: string
  family: string
  category: FontCategory
  variants: StoredFontVariant[]
}

function inferFontMeta(filename: string): { family: string; weight: number; style: 'normal' | 'italic' } {
  const stem = filename.replace(/\.[^.]+$/, '')
  const lower = stem.toLowerCase()
  const style: 'normal' | 'italic' = /italic|oblique/.test(lower) ? 'italic' : 'normal'
  let weight = 400
  if (/thin|hairline/.test(lower)) weight = 100
  else if (/extralight|ultralight/.test(lower)) weight = 200
  else if (/light/.test(lower)) weight = 300
  else if (/medium/.test(lower)) weight = 500
  else if (/semibold|demibold/.test(lower)) weight = 600
  else if (/extrabold|ultrabold/.test(lower)) weight = 800
  else if (/black|heavy/.test(lower)) weight = 900
  else if (/bold/.test(lower)) weight = 700

  const family = stem
    .replace(/[-_](thin|hairline|extralight|ultralight|light|regular|normal|medium|semibold|demibold|bold|extrabold|ultrabold|black|heavy|italic|oblique)+/gi, '')
    .replace(/[-_]+/g, ' ')
    .trim()
  return { family: family || stem || 'Custom Font', weight, style }
}

async function resolveStoredFont(stored: StoredUserFont, repo: LocalRepository): Promise<FontFamily> {
  const variants: FontVariant[] = []
  for (const v of stored.variants) {
    const url = await repo.getAssetObjectUrl(v.assetId)
    if (url) variants.push({ weight: v.weight, style: v.style, url })
  }
  return {
    id: stored.id,
    family: stored.family,
    category: stored.category,
    scripts: ['latin'],
    is_variable: false,
    is_user_font: true,
    variants,
    popularity: 9999,
  }
}

export function createLocalUserFontsService(repo: LocalRepository = localRepository): UserFontsService {
  return {
    async list(): Promise<FontFamily[]> {
      const stored = readJson<StoredUserFont[]>(USER_FONTS_KEY, [])
      const resolved = await Promise.all(stored.map((f) => resolveStoredFont(f, repo)))
      return resolved.filter((f) => f.variants.length > 0)
    },
    async upload(input: UserFontUploadInput, options: UserFontUploadOptions = {}): Promise<FontFamily> {
      const stored = readJson<StoredUserFont[]>(USER_FONTS_KEY, [])
      const firstMeta = input.files[0] ? inferFontMeta(input.files[0].name) : { family: 'Custom Font', weight: 400, style: 'normal' as const }
      const familyName = (input.family?.trim() || firstMeta.family).slice(0, 80)
      const category: FontCategory = input.category ?? 'sans-serif'

      const existing = stored.find((f) => f.family.toLowerCase() === familyName.toLowerCase())
      const variants: StoredFontVariant[] = existing ? [...existing.variants] : []

      let done = 0
      for (const file of input.files) {
        const meta = inferFontMeta(file.name)
        const asset = await repo.putAsset({
          blob: file,
          name: file.name,
          mime: file.type || 'font/ttf',
          width: 0,
          height: 0,
        })
        const idx = variants.findIndex((v) => v.weight === meta.weight && v.style === meta.style)
        const nextVariant: StoredFontVariant = { weight: meta.weight, style: meta.style, assetId: asset.id }
        if (idx >= 0) variants[idx] = nextVariant
        else variants.push(nextVariant)
        done++
        options.onProgress?.(done / Math.max(1, input.files.length))
      }

      const entry: StoredUserFont = existing
        ? { ...existing, category, variants }
        : { id: newUuid(), family: familyName, category, variants }

      const nextList = existing ? stored.map((f) => (f.id === entry.id ? entry : f)) : [...stored, entry]
      writeJson(USER_FONTS_KEY, nextList)
      return resolveStoredFont(entry, repo)
    },
    async remove(id: string): Promise<void> {
      const stored = readJson<StoredUserFont[]>(USER_FONTS_KEY, [])
      const target = stored.find((f) => f.id === id)
      if (target) {
        await Promise.all(target.variants.map((v) => repo.deleteAsset(v.assetId).catch(() => undefined)))
      }
      writeJson(
        USER_FONTS_KEY,
        stored.filter((f) => f.id !== id),
      )
    },
  }
}

/* -------------------------------------------------------------------------- */
/*  Local Version History                                                     */
/* -------------------------------------------------------------------------- */

export function createLocalVersionsService(
  localId: string,
  repo: LocalRepository = localRepository,
): NonNullable<EditorServices['versions']> {
  const key = `${VERSIONS_KEY_PREFIX}${localId}`

  return {
    async list(): Promise<VersionSummary[]> {
      const items = readJson<VersionDetail[]>(key, [])
      return items.map(({ document: _doc, ...summary }) => summary)
    },
    async create(label: string): Promise<VersionSummary> {
      const design = await repo.getDesign(localId)
      if (!design) throw new Error('Design not found locally.')
      const entry: VersionDetail = {
        id: newUuid(),
        label: label.trim() || 'Snapshot',
        is_auto: false,
        page_count: design.document.pages.length,
        thumbnail_url: null,
        created_at: new Date().toISOString(),
        document: structuredClone(design.document),
      }
      const items = readJson<VersionDetail[]>(key, [])
      writeJson(key, [entry, ...items].slice(0, 30))
      const { document: _doc, ...summary } = entry
      return summary
    },
    async restore(id: string): Promise<DoryDocument> {
      const items = readJson<VersionDetail[]>(key, [])
      const found = items.find((v) => v.id === id)
      if (!found) throw new Error('Version snapshot not found.')
      return structuredClone(found.document)
    },
  }
}

/* -------------------------------------------------------------------------- */
/*  Local Comments / Design Notes                                             */
/* -------------------------------------------------------------------------- */

export function createLocalCommentsService(localId: string): NonNullable<EditorServices['comments']> {
  const key = `${COMMENTS_KEY_PREFIX}${localId}`
  const localAuthor = { id: 'local-user', name: 'You', avatar_url: null }

  return {
    async list(): Promise<CommentT[]> {
      return readJson<CommentT[]>(key, [])
    },
    async create(input: CommentInput): Promise<CommentT> {
      const all = readJson<CommentT[]>(key, [])
      const created: CommentT = {
        id: newUuid(),
        author: localAuthor,
        body: input.body,
        page_id: input.page_id ?? null,
        x: input.x ?? null,
        y: input.y ?? null,
        parent: input.parent ?? null,
        resolved: false,
        created_at: new Date().toISOString(),
      }
      writeJson(key, [...all, created])
      return created
    },
    async resolve(id: string, resolved: boolean): Promise<CommentT> {
      const all = readJson<CommentT[]>(key, [])
      let updated: CommentT | null = null
      const next = all.map((c) => {
        if (c.id === id) {
          updated = { ...c, resolved }
          return updated
        }
        return c
      })
      if (!updated) throw new Error('Comment not found.')
      writeJson(key, next)
      return updated
    },
    async remove(id: string): Promise<void> {
      const all = readJson<CommentT[]>(key, [])
      writeJson(
        key,
        all.filter((c) => c.id !== id && c.parent !== id),
      )
    },
    async move(id: string, to: CommentMove): Promise<CommentT> {
      const all = readJson<CommentT[]>(key, [])
      let updated: CommentT | null = null
      const next = all.map((c) => {
        if (c.id === id) {
          updated = { ...c, page_id: to.page_id, x: to.x, y: to.y }
          return updated
        }
        return c
      })
      if (!updated) throw new Error('Comment not found.')
      writeJson(key, next)
      return updated
    },
    async viewer(): Promise<CommentViewer | null> {
      return { id: localAuthor.id, owner: true }
    },
  }
}

/* -------------------------------------------------------------------------- */
/*  Local Video Clips (IndexedDB + browser metadata & poster frame capture)   */
/* -------------------------------------------------------------------------- */

interface StoredVideoMeta {
  id: string
  name: string
  width: number
  height: number
  durationMs: number
  posterAssetId: string
  createdAt: number
}

async function fallbackVideoPoster(width: number, height: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = Math.min(Math.max(width, 320), 640)
      canvas.height = Math.max(180, Math.round((canvas.width / Math.max(1, width)) * Math.max(1, height)))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(null)
        return
      }
      ctx.fillStyle = '#18181b'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#ffffff'
      const cx = canvas.width / 2
      const cy = canvas.height / 2
      const r = Math.min(canvas.width, canvas.height) * 0.14
      ctx.beginPath()
      ctx.moveTo(cx - r * 0.5, cy - r * 0.7)
      ctx.lineTo(cx + r * 0.8, cy)
      ctx.lineTo(cx - r * 0.5, cy + r * 0.7)
      ctx.closePath()
      ctx.fill()
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    } catch {
      resolve(null)
    }
  })
}

async function probeVideoFile(file: File): Promise<{ width: number; height: number; durationMs: number; poster: Blob | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    let settled = false

    const finish = (width: number, height: number, durationMs: number, poster: Blob | null) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      URL.revokeObjectURL(url)
      video.removeAttribute('src')
      video.load()
      if (poster) {
        resolve({ width, height, durationMs, poster })
      } else {
        void fallbackVideoPoster(width, height).then((fb) => resolve({ width, height, durationMs, poster: fb }))
      }
    }

    const capture = () => {
      const width = video.videoWidth || 1280
      const height = video.videoHeight || 720
      const durationMs = Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration * 1000) : 5000
      try {
        const canvas = document.createElement('canvas')
        canvas.width = Math.min(width, 640)
        canvas.height = Math.max(1, Math.round((canvas.width / width) * height))
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          canvas.toBlob(
            (blob) => finish(width, height, durationMs, blob),
            'image/png',
          )
          return
        }
      } catch {
        // Fallback below
      }
      finish(width, height, durationMs, null)
    }

    const timeout = setTimeout(() => finish(video.videoWidth || 1280, video.videoHeight || 720, 5000, null), 6000)

    video.onloadeddata = () => {
      if (video.currentTime === 0 && Number.isFinite(video.duration) && video.duration > 0.2) {
        video.onseeked = capture
        try {
          video.currentTime = 0.1
          return
        } catch {
          // Capture frame 0 directly
        }
      }
      capture()
    }

    video.onerror = () => finish(1280, 720, 5000, null)

    video.src = url
  })
}

function storedVideoToRef(meta: StoredVideoMeta): AssetRef {
  const url = `idb://${meta.id}`
  const posterUrl = meta.posterAssetId ? `idb://${meta.posterAssetId}` : ''
  return {
    id: meta.id,
    url,
    thumbUrl: posterUrl,
    width: meta.width,
    height: meta.height,
    name: meta.name,
    kind: 'video',
    video: {
      status: 'ready',
      error: '',
      posterUrl,
      audioUrl: '',
      durationMs: meta.durationMs,
      fps: 30,
      filmstrip: null,
    },
  }
}

export async function deleteLocalVideoMeta(id: string, repo: LocalRepository = localRepository): Promise<void> {
  const all = readJson<StoredVideoMeta[]>(VIDEOS_META_KEY, [])
  const target = all.find((v) => v.id === id)
  writeJson(
    VIDEOS_META_KEY,
    all.filter((v) => v.id !== id),
  )
  if (target?.posterAssetId) {
    await repo.deleteAsset(target.posterAssetId).catch(() => undefined)
  }
}

export function createLocalVideoService(repo: LocalRepository = localRepository): VideoService {
  const infoData: VideoInfo = {
    enabled: true,
    max_upload_bytes: 200 * 1024 * 1024,
    max_duration_ms: 10 * 60 * 1000,
    providers: [],
    all: [],
    default: '',
  }

  return {
    async info(): Promise<VideoInfo> {
      return infoData
    },
    async list(page: number): Promise<Page<AssetRef>> {
      const all = readJson<StoredVideoMeta[]>(VIDEOS_META_KEY, []).sort((a, b) => b.createdAt - a.createdAt)
      const pageSize = 20
      const start = (Math.max(1, page) - 1) * pageSize
      const slice = all.slice(start, start + pageSize)
      return {
        count: all.length,
        next: start + pageSize < all.length ? `?page=${page + 1}` : null,
        previous: page > 1 ? `?page=${page - 1}` : null,
        results: slice.map(storedVideoToRef),
      }
    },
    async get(id: string): Promise<AssetRef> {
      const all = readJson<StoredVideoMeta[]>(VIDEOS_META_KEY, [])
      const found = all.find((v) => v.id === id)
      if (!found) throw new Error('Video not found.')
      return storedVideoToRef(found)
    },
    async upload(file: File, options = {}): Promise<AssetRef> {
      options.onProgress?.(0.2)
      const probe = await probeVideoFile(file)
      options.onProgress?.(0.6)
      const videoAsset = await repo.putAsset({
        blob: file,
        name: file.name,
        mime: file.type || 'video/mp4',
        width: probe.width,
        height: probe.height,
      })
      let posterAssetId = ''
      if (probe.poster) {
        const posterAsset = await repo.putAsset({
          blob: probe.poster,
          name: `${file.name}-poster.png`,
          mime: 'image/png',
          width: probe.width,
          height: probe.height,
        })
        posterAssetId = posterAsset.id
      }
      const meta: StoredVideoMeta = {
        id: videoAsset.id,
        name: file.name,
        width: probe.width,
        height: probe.height,
        durationMs: probe.durationMs,
        posterAssetId,
        createdAt: Date.now(),
      }
      const all = readJson<StoredVideoMeta[]>(VIDEOS_META_KEY, [])
      writeJson(VIDEOS_META_KEY, [meta, ...all])
      options.onProgress?.(1)
      return storedVideoToRef(meta)
    },
    async search() {
      return { configured: false, provider: '', total: 0, next_page: null, results: [] }
    },
    async importVideo() {
      throw new Error('Stock videos are disabled in offline mode.')
    },
  }
}
