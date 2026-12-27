import { useSyncExternalStore } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'
export type EffectiveTheme = 'light' | 'dark'

interface DooryAndroidBridge {
  setTheme?: (isDark: boolean) => void
  saveFile?: (filename: string, mimeType: string, base64Data: string, callbackId: string) => void
  copyImage?: (base64Data: string, callbackId: string) => void
}

declare global {
  interface Window {
    DooryAndroid?: DooryAndroidBridge
  }
}

const STORAGE_KEY = 'doory.theme'
const listeners = new Set<() => void>()

let preference: ThemePreference = 'system'
let mediaQuery: MediaQueryList | null = null
let cachedSnapshot: { preference: ThemePreference; effective: EffectiveTheme } | null = null

function systemTheme(): EffectiveTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function readStoredPreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // ignore storage errors
  }
  return 'system'
}

function resolveEffective(pref: ThemePreference): EffectiveTheme {
  return pref === 'system' ? systemTheme() : pref
}

function applyTheme(): void {
  const effective = resolveEffective(preference)
  cachedSnapshot = { preference, effective }

  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = effective
    document.documentElement.style.colorScheme = effective
    const meta = document.querySelector('meta[name="theme-color"]:not([media])')
    if (meta) {
      meta.setAttribute('content', effective === 'dark' ? '#09090b' : '#ffffff')
    }
  }

  try {
    window.DooryAndroid?.setTheme?.(effective === 'dark')
  } catch {
    // ignore bridge errors
  }
}

function notify(): void {
  applyTheme()
  for (const listener of listeners) listener()
}

export function initTheme(): void {
  preference = readStoredPreference()
  applyTheme()
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !mediaQuery) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    mediaQuery.addEventListener('change', () => {
      if (preference === 'system') notify()
    })
  }
}

export function setThemePreference(next: ThemePreference): void {
  preference = next
  try {
    if (next === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // ignore storage errors
  }
  notify()
}

export function toggleTheme(): void {
  const effective = resolveEffective(preference)
  setThemePreference(effective === 'dark' ? 'light' : 'dark')
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): { preference: ThemePreference; effective: EffectiveTheme } {
  if (!cachedSnapshot) {
    cachedSnapshot = { preference, effective: resolveEffective(preference) }
  }
  return cachedSnapshot
}

export function useTheme(): {
  preference: ThemePreference
  effective: EffectiveTheme
  setTheme: (next: ThemePreference) => void
  toggleTheme: () => void
} {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return {
    preference: snap.preference,
    effective: snap.effective,
    setTheme: setThemePreference,
    toggleTheme,
  }
}
