/**
 * Cross-platform canvas & DOM eyedropper with a live magnified pixel loupe.
 * Works on every platform (macOS/iOS WKWebView, Android WebView, Windows, Linux, Safari, Firefox, Chrome)
 * without depending on Chromium-only `window.EyeDropper`.
 */

interface EyeDropperLike {
  open(): Promise<{ sRGBHex: string }>
}

interface Rgb {
  r: number
  g: number
  b: number
}

const GRID = 11 // 11x11 sampled pixels (center pixel at index 5,5)
const CELL = 10 // CSS px per magnified pixel
const LOUPE_SIZE = GRID * CELL // 110px

function toHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase()
}

function parseCssRgb(css: string | null | undefined): { r: number; g: number; b: number; a: number } | null {
  if (!css || css === 'transparent') return null
  const m = css.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i)
  if (!m) return null
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: m[4] !== undefined ? Number(m[4]) : 1,
  }
}

function getEffectiveBg(el: Element | null): Rgb {
  let cur: Element | null = el
  while (cur) {
    const parsed = parseCssRgb(window.getComputedStyle(cur).backgroundColor)
    if (parsed && parsed.a > 0.05) {
      return { r: parsed.r, g: parsed.g, b: parsed.b }
    }
    cur = cur.parentElement
  }
  return { r: 255, g: 255, b: 255 }
}

interface SampleResult {
  hex: string
  rgb: Rgb
  /** RGBA flat array of GRID * GRID * 4 bytes for the loupe */
  patch: Uint8ClampedArray
}

function makeSolidPatch(rgb: Rgb): Uint8ClampedArray {
  const patch = new Uint8ClampedArray(GRID * GRID * 4)
  for (let i = 0; i < GRID * GRID; i++) {
    const o = i * 4
    patch[o] = rgb.r
    patch[o + 1] = rgb.g
    patch[o + 2] = rgb.b
    patch[o + 3] = 255
  }
  return patch
}

function sampleFromCanvas(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  bg: Rgb,
): SampleResult | null {
  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0 || canvas.width <= 0 || canvas.height <= 0) return null
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null

  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  const scaleX = canvas.width / rect.width
  const scaleY = canvas.height / rect.height
  const cx = Math.floor((clientX - rect.left) * scaleX)
  const cy = Math.floor((clientY - rect.top) * scaleY)
  const half = Math.floor(GRID / 2)

  // Read the bounding box clamped to canvas bounds, then composite over `bg`
  const sx = Math.max(0, cx - half)
  const sy = Math.max(0, cy - half)
  const ex = Math.min(canvas.width, cx + half + 1)
  const ey = Math.min(canvas.height, cy + half + 1)
  const sw = ex - sx
  const sh = ey - sy
  if (sw <= 0 || sh <= 0) return null

  let data: Uint8ClampedArray
  try {
    data = ctx.getImageData(sx, sy, sw, sh).data
  } catch {
    return null
  }

  const patch = makeSolidPatch(bg)
  for (let gy = 0; gy < GRID; gy++) {
    const srcY = cy - half + gy
    if (srcY < sy || srcY >= ey) continue
    for (let gx = 0; gx < GRID; gx++) {
      const srcX = cx - half + gx
      if (srcX < sx || srcX >= ex) continue
      const si = ((srcY - sy) * sw + (srcX - sx)) * 4
      const a = data[si + 3] / 255
      const r = data[si] * a + bg.r * (1 - a)
      const g = data[si + 1] * a + bg.g * (1 - a)
      const b = data[si + 2] * a + bg.b * (1 - a)
      const di = (gy * GRID + gx) * 4
      patch[di] = Math.round(r)
      patch[di + 1] = Math.round(g)
      patch[di + 2] = Math.round(b)
      patch[di + 3] = 255
    }
  }

  const centerOffset = (half * GRID + half) * 4
  const rgb = { r: patch[centerOffset], g: patch[centerOffset + 1], b: patch[centerOffset + 2] }
  return { hex: toHex(rgb.r, rgb.g, rgb.b), rgb, patch }
}

function sampleAtPoint(overlay: HTMLElement, clientX: number, clientY: number): SampleResult {
  // 1. Check all visible artboard lower canvases directly first (fast & exact)
  const artboards = document.querySelectorAll<HTMLElement>('[data-artboard]')
  for (const artboard of artboards) {
    const aRect = artboard.getBoundingClientRect()
    if (clientX < aRect.left || clientX > aRect.right || clientY < aRect.top || clientY > aRect.bottom) continue
    const bg = getEffectiveBg(artboard)
    // Fabric renders artwork on `.lower-canvas` (first canvas inside the host); skip `.upper-canvas`
    const canvases = artboard.querySelectorAll<HTMLCanvasElement>('canvas:not(.upper-canvas)')
    for (const canvas of canvases) {
      const res = sampleFromCanvas(canvas, clientX, clientY, bg)
      if (res) return res
    }
    return { hex: toHex(bg.r, bg.g, bg.b), rgb: bg, patch: makeSolidPatch(bg) }
  }

  // 2. Fallback: sample computed background color of whatever UI element is underneath
  overlay.style.pointerEvents = 'none'
  const under = document.elementFromPoint(clientX, clientY)
  overlay.style.pointerEvents = 'auto'
  const rgb = getEffectiveBg(under)
  return { hex: toHex(rgb.r, rgb.g, rgb.b), rgb, patch: makeSolidPatch(rgb) }
}

let activeCancel: (() => void) | null = null

/**
 * Opens an interactive cross-platform eyedropper overlay with a live zoomed pixel loupe.
 * Resolves to an uppercase `#RRGGBB` string on click/tap, or `null` if cancelled.
 */
export function pickColorFromCanvas(): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null)
  // Cancel any previous in-flight eyedropper session
  activeCancel?.()

  return new Promise<string | null>((resolve) => {
    const overlay = document.createElement('div')
    overlay.dataset.eyedropperOverlay = 'true'
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483640',
      cursor: 'crosshair',
      touchAction: 'none',
      userSelect: 'none',
      WebkitUserSelect: 'none',
    })

    // Floating loupe wrapper
    const loupeWrap = document.createElement('div')
    Object.assign(loupeWrap.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      display: 'none',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '8px',
      pointerEvents: 'none',
      willChange: 'transform',
    })

    const loupeRing = document.createElement('div')
    Object.assign(loupeRing.style, {
      width: `${LOUPE_SIZE}px`,
      height: `${LOUPE_SIZE}px`,
      borderRadius: '50%',
      overflow: 'hidden',
      border: '3px solid #ffffff',
      boxShadow: '0 0 0 1px rgba(0,0,0,0.35), 0 10px 28px rgba(0,0,0,0.32)',
      background: '#18181b',
    })

    const loupeCanvas = document.createElement('canvas')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    loupeCanvas.width = LOUPE_SIZE * dpr
    loupeCanvas.height = LOUPE_SIZE * dpr
    Object.assign(loupeCanvas.style, {
      width: `${LOUPE_SIZE}px`,
      height: `${LOUPE_SIZE}px`,
      display: 'block',
    })
    loupeRing.appendChild(loupeCanvas)
    const lctx = loupeCanvas.getContext('2d')

    const badge = document.createElement('div')
    Object.assign(badge.style, {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      padding: '4px 10px',
      borderRadius: '999px',
      background: 'rgba(24, 24, 27, 0.92)',
      color: '#fafafa',
      font: '600 12px / 1.2 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      letterSpacing: '0.03em',
      boxShadow: '0 4px 14px rgba(0,0,0,0.28), inset 0 0 0 1px rgba(255,255,255,0.12)',
    })
    const dot = document.createElement('span')
    Object.assign(dot.style, {
      width: '10px',
      height: '10px',
      borderRadius: '50%',
      border: '1px solid rgba(255,255,255,0.45)',
      background: '#000000',
      flexShrink: '0',
    })
    const hexLabel = document.createElement('span')
    hexLabel.textContent = '#000000'
    badge.append(dot, hexLabel)

    loupeWrap.append(loupeRing, badge)
    overlay.appendChild(loupeWrap)

    // Bottom hint pill with Cancel (and optional native screen picker on Chromium)
    const hint = document.createElement('div')
    Object.assign(hint.style, {
      position: 'fixed',
      left: '50%',
      bottom: 'max(20px, env(safe-area-inset-bottom, 20px))',
      transform: 'translateX(-50%)',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '10px',
      padding: '8px 14px',
      borderRadius: '999px',
      background: 'rgba(24, 24, 27, 0.92)',
      color: '#fafafa',
      font: '500 12.5px / 1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      boxShadow: '0 8px 24px rgba(0,0,0,0.28), inset 0 0 0 1px rgba(255,255,255,0.12)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      whiteSpace: 'nowrap',
    })
    const hintText = document.createElement('span')
    hintText.textContent = 'Click or tap canvas to pick color'
    hint.appendChild(hintText)

    const nativeCtor = (window as unknown as { EyeDropper?: new () => EyeDropperLike }).EyeDropper
    if (nativeCtor) {
      const screenBtn = document.createElement('button')
      screenBtn.type = 'button'
      screenBtn.textContent = 'Screen'
      Object.assign(screenBtn.style, {
        padding: '4px 10px',
        border: '1px solid rgba(255,255,255,0.2)',
        borderRadius: '999px',
        background: 'rgba(255,255,255,0.1)',
        color: '#fafafa',
        font: '600 11.5px / 1 -apple-system, BlinkMacSystemFont, sans-serif',
        cursor: 'pointer',
      })
      screenBtn.addEventListener('pointerdown', (e) => e.stopPropagation())
      screenBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        cleanup()
        new nativeCtor()
          .open()
          .then((r) => resolve(r.sRGBHex.toUpperCase()))
          .catch(() => resolve(null))
      })
      hint.appendChild(screenBtn)
    }

    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.textContent = 'Cancel'
    Object.assign(cancelBtn.style, {
      padding: '4px 10px',
      border: '1px solid rgba(255,255,255,0.2)',
      borderRadius: '999px',
      background: 'transparent',
      color: '#d4d4d8',
      font: '600 11.5px / 1 -apple-system, BlinkMacSystemFont, sans-serif',
      cursor: 'pointer',
    })
    cancelBtn.addEventListener('pointerdown', (e) => e.stopPropagation())
    cancelBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      finish(null)
    })
    hint.appendChild(cancelBtn)
    overlay.appendChild(hint)

    let latestHex: string | null = null
    let finished = false

    const renderLoupe = (clientX: number, clientY: number, isTouch: boolean): SampleResult => {
      const sample = sampleAtPoint(overlay, clientX, clientY)
      latestHex = sample.hex

      if (lctx) {
        lctx.save()
        lctx.scale(dpr, dpr)
        lctx.imageSmoothingEnabled = false
        for (let gy = 0; gy < GRID; gy++) {
          for (let gx = 0; gx < GRID; gx++) {
            const o = (gy * GRID + gx) * 4
            lctx.fillStyle = `rgb(${sample.patch[o]},${sample.patch[o + 1]},${sample.patch[o + 2]})`
            lctx.fillRect(gx * CELL, gy * CELL, CELL, CELL)
          }
        }
        // Subtle pixel grid
        lctx.strokeStyle = 'rgba(0,0,0,0.12)'
        lctx.lineWidth = 0.5
        for (let i = 1; i < GRID; i++) {
          lctx.beginPath()
          lctx.moveTo(i * CELL, 0)
          lctx.lineTo(i * CELL, LOUPE_SIZE)
          lctx.stroke()
          lctx.beginPath()
          lctx.moveTo(0, i * CELL)
          lctx.lineTo(LOUPE_SIZE, i * CELL)
          lctx.stroke()
        }
        // Center target pixel reticle
        const mid = Math.floor(GRID / 2) * CELL
        lctx.strokeStyle = '#ffffff'
        lctx.lineWidth = 2
        lctx.strokeRect(mid + 1, mid + 1, CELL - 2, CELL - 2)
        lctx.strokeStyle = '#09090b'
        lctx.lineWidth = 1
        lctx.strokeRect(mid - 0.5, mid - 0.5, CELL + 1, CELL + 1)
        lctx.restore()
      }

      loupeRing.style.borderColor = sample.hex
      dot.style.background = sample.hex
      hexLabel.textContent = sample.hex

      const offsetY = isTouch ? -LOUPE_SIZE - 56 : -LOUPE_SIZE - 26
      let x = clientX - LOUPE_SIZE / 2
      let y = clientY + offsetY
      if (y < 12) y = clientY + (isTouch ? 42 : 24)
      x = Math.max(12, Math.min(window.innerWidth - LOUPE_SIZE - 12, x))
      loupeWrap.style.display = 'flex'
      loupeWrap.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
      return sample
    }

    const onPointerMove = (e: PointerEvent): void => {
      renderLoupe(e.clientX, e.clientY, e.pointerType === 'touch')
    }

    const onPointerDown = (e: PointerEvent): void => {
      if (e.button === 2) {
        e.preventDefault()
        finish(null)
        return
      }
      e.preventDefault()
      e.stopPropagation()
      renderLoupe(e.clientX, e.clientY, e.pointerType === 'touch')
      // On desktop mouse, pick immediately on click; on touch, let user drag to aim and release to pick
      if (e.pointerType !== 'touch') {
        finish(latestHex)
      }
    }

    const onPointerUp = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') {
        e.preventDefault()
        e.stopPropagation()
        const sample = renderLoupe(e.clientX, e.clientY, true)
        finish(sample.hex)
      }
    }

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        finish(null)
      }
    }

    const onContextMenu = (e: MouseEvent): void => {
      e.preventDefault()
      finish(null)
    }

    const cleanup = (): void => {
      if (activeCancel === cancel) activeCancel = null
      overlay.removeEventListener('pointermove', onPointerMove)
      overlay.removeEventListener('pointerdown', onPointerDown)
      overlay.removeEventListener('pointerup', onPointerUp)
      overlay.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('keydown', onKeyDown, true)
      overlay.remove()
    }

    const finish = (hex: string | null): void => {
      if (finished) return
      finished = true
      cleanup()
      resolve(hex)
    }

    const cancel = (): void => finish(null)
    activeCancel = cancel

    overlay.addEventListener('pointermove', onPointerMove)
    overlay.addEventListener('pointerdown', onPointerDown)
    overlay.addEventListener('pointerup', onPointerUp)
    overlay.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('keydown', onKeyDown, true)
    document.body.appendChild(overlay)
  })
}
