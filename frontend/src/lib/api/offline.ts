import type {
  AppConfig,
  ElementItem,
  ElementPack,
  FontCategory,
  FontFamily,
  Page,
} from '@/types/api'
import { ApiError, type QueryValue, type RequestOptions } from './client'

/** True when running as the standalone offline application (disabled in Vitest unit tests unless forced). */
export function isOfflineApp(): boolean {
  if (import.meta.env.VITE_OFFLINE_APP === 'true') return true
  if (import.meta.env.VITE_OFFLINE_APP === 'false') return false
  return import.meta.env.MODE !== 'test'
}

export const OFFLINE_CONFIG: AppConfig = {
  google_client_id: '',
  features: {
    stock_photos: false,
    server_pdf: false,
    google_login: false,
    oidc_login: false,
    email_verification: false,
    background_removal: true,
    realtime: false,
    mcp: false,
    ai_providers: false,
    image_optimize: null,
  },
  limits: {
    max_upload_bytes: 50 * 1024 * 1024,
    max_pages: 100,
    max_document_bytes: 50 * 1024 * 1024,
  },
  assets: {
    background_removal_model: {
      id: 'u2netp',
      name: 'U²-Net (small)',
      url: '/media/models/u2netp.onnx',
      bytes: 4574861,
      sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
      input: {
        name: 'input.1',
        size: 320,
        mean: [0.485, 0.456, 0.406],
        std: [0.229, 0.224, 0.225],
        rescale: 'max',
      },
      output: '1959',
    },
  },
}

interface OfflineElementsBundle {
  packs: ElementPack[]
  items: ElementItem[]
}

let elementsCache: Promise<OfflineElementsBundle> | null = null
let presetsCache: Promise<unknown> | null = null

async function loadJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new ApiError({ status: response.status, code: 'offline_asset_missing', message: `Offline asset not found: ${url}` })
  }
  return (await response.json()) as T
}

function getElementsBundle(): Promise<OfflineElementsBundle> {
  elementsCache ??= loadJson<OfflineElementsBundle>('/offline-data/elements.json')
  return elementsCache
}

function getSizePresetsBundle(): Promise<unknown> {
  presetsCache ??= loadJson<unknown>('/offline-data/size-presets.json')
  return presetsCache
}

/** Bundled variable fonts (loaded via @fontsource-variable in main.tsx) plus universally available system fonts. */
const OFFLINE_FONTS: FontFamily[] = [
  { id: 'font-inter', family: 'Inter Variable', category: 'sans-serif', scripts: ['latin'], is_variable: true, is_user_font: false, variants: [], popularity: 1 },
  { id: 'font-jakarta', family: 'Plus Jakarta Sans Variable', category: 'sans-serif', scripts: ['latin'], is_variable: true, is_user_font: false, variants: [], popularity: 2 },
  { id: 'font-nunito', family: 'Nunito Variable', category: 'sans-serif', scripts: ['latin'], is_variable: true, is_user_font: false, variants: [], popularity: 3 },
  { id: 'font-fraunces', family: 'Fraunces Variable', category: 'serif', scripts: ['latin'], is_variable: true, is_user_font: false, variants: [], popularity: 4 },
  { id: 'font-caveat', family: 'Caveat Variable', category: 'handwriting', scripts: ['latin'], is_variable: true, is_user_font: false, variants: [], popularity: 5 },
  { id: 'font-helvetica', family: 'Helvetica Neue', category: 'sans-serif', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 10 },
  { id: 'font-arial', family: 'Arial', category: 'sans-serif', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 11 },
  { id: 'font-verdana', family: 'Verdana', category: 'sans-serif', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 12 },
  { id: 'font-trebuchet', family: 'Trebuchet MS', category: 'sans-serif', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 13 },
  { id: 'font-georgia', family: 'Georgia', category: 'serif', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 14 },
  { id: 'font-times', family: 'Times New Roman', category: 'serif', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 15 },
  { id: 'font-palatino', family: 'Palatino', category: 'serif', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 16 },
  { id: 'font-impact', family: 'Impact', category: 'display', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 17 },
  { id: 'font-courier', family: 'Courier New', category: 'monospace', scripts: ['latin'], is_variable: false, is_user_font: false, variants: [], popularity: 18 },
]

function paginate<T>(items: T[], query: Record<string, QueryValue>): Page<T> {
  const page = Math.max(1, Number(query.page) || 1)
  const pageSize = Math.max(1, Math.min(200, Number(query.page_size) || 40))
  const start = (page - 1) * pageSize
  const results = items.slice(start, start + pageSize)
  const hasNext = start + pageSize < items.length
  const hasPrev = page > 1
  return {
    count: items.length,
    next: hasNext ? `?page=${page + 1}&page_size=${pageSize}` : null,
    previous: hasPrev ? `?page=${page - 1}&page_size=${pageSize}` : null,
    results,
  }
}

/** Handles all `/api/v1/*` requests locally with zero network calls. */
export async function handleOfflineRequest<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const query = (options.query ?? {}) as Record<string, QueryValue>
  const cleanPath = path.endsWith('/') ? path : `${path}/`

  // Auth & config
  if (cleanPath === '/auth/me/') return { user: null } as T
  if (cleanPath === '/auth/csrf/') return undefined as T
  if (cleanPath === '/config/') return OFFLINE_CONFIG as T

  // Size presets
  if (cleanPath === '/size-presets/') {
    return (await getSizePresetsBundle()) as T
  }

  // Templates (disabled in Doory Offline)
  if (cleanPath === '/template-categories/') {
    return [] as T
  }
  if (cleanPath === '/templates/') {
    return { count: 0, next: null, previous: null, results: [] } as T
  }
  if (/^\/templates\/([^/]+)\/$/.test(cleanPath) && method === 'GET') {
    throw new ApiError({ status: 404, code: 'not_found', message: 'Templates are disabled in Doory Offline.' })
  }

  // Elements
  if (cleanPath === '/elements/packs/') {
    const bundle = await getElementsBundle()
    return bundle.packs as T
  }
  if (cleanPath === '/elements/') {
    const bundle = await getElementsBundle()
    let list = bundle.items
    const pack = typeof query.pack === 'string' ? query.pack : ''
    const kind = typeof query.kind === 'string' ? query.kind : ''
    const style = typeof query.style === 'string' ? query.style : ''
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : ''

    if (pack) list = list.filter((e) => e.pack.slug === pack || e.pack.id === pack)
    if (kind) list = list.filter((e) => e.kind === kind)
    if (style) list = list.filter((e) => e.style === style)
    if (q) {
      const words = q.split(/\s+/).filter(Boolean)
      list = list.filter((e) => {
        const hay = `${e.name} ${e.pack.name} ${e.kind} ${e.tags.join(' ')}`.toLowerCase()
        return words.every((w) => hay.includes(w))
      })
    }

    const ordering = typeof query.ordering === 'string' ? query.ordering : ''
    if (ordering === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name))
    else if (ordering === '-name') list = [...list].sort((a, b) => b.name.localeCompare(a.name))

    return paginate(list, query) as T
  }

  // Fonts
  if (cleanPath === '/fonts/weights/') {
    return { enabled: false, weights: [] } as T
  }
  if (cleanPath === '/fonts/mine/') {
    return { count: 0, next: null, previous: null, results: [] } as T
  }
  if (cleanPath === '/fonts/') {
    let list = [...OFFLINE_FONTS]
    const category = typeof query.category === 'string' ? (query.category as FontCategory) : ''
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : ''
    if (category) list = list.filter((f) => f.category === category)
    if (q) list = list.filter((f) => f.family.toLowerCase().includes(q))
    const ordering = typeof query.ordering === 'string' ? query.ordering : 'popularity'
    if (ordering === 'family') list.sort((a, b) => a.family.localeCompare(b.family))
    else if (ordering === '-family') list.sort((a, b) => b.family.localeCompare(a.family))
    else list.sort((a, b) => a.popularity - b.popularity)
    return paginate(list, query) as T
  }

  // Stock media (disabled offline)
  if (cleanPath === '/stock/providers/') return { providers: [], all: [], default: '' } as T
  if (cleanPath === '/stock/audio/info/') return { configured: false } as T
  if (cleanPath === '/stock/videos/providers/') {
    return { enabled: false, max_upload_bytes: 0, max_duration_ms: 0, providers: [], all: [], default: '' } as T
  }

  // Account/cloud endpoints safely return empty or offline error
  if (method === 'GET' && (cleanPath === '/designs/' || cleanPath === '/folders/' || cleanPath === '/assets/')) {
    return { count: 0, next: null, previous: null, results: [] } as T
  }
  if (method === 'GET' && (cleanPath === '/brand-kits/' || cleanPath === '/auth/tokens/' || cleanPath === '/auth/tokens/scopes/')) {
    return [] as T
  }

  throw new ApiError({
    status: 503,
    code: 'offline_mode',
    message: 'This feature is disabled in Doory Offline.',
  })
}
