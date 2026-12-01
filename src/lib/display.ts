// Display preferences for comfortable reading: text size, diagram size, line spacing and the ambient reading mode.
// Stored under `ui:` so "Reset preferences" clears them too. Applied through CSS variables on <html> (see index.css).

export interface Display {
  text: number                     // percent of the normal text size
  diagram: number                  // percent of the normal diagram size
  reading: boolean                 // ambient reading mode (warm, graded light)
  auto: boolean                    // reading mode follows the time of day
  warmth: 1 | 2 | 3                // fixed warmth when auto is off
  spacing: 'normal' | 'relaxed' | 'loose'
}

export const DEFAULT_DISPLAY: Display = { text: 100, diagram: 100, reading: false, auto: true, warmth: 2, spacing: 'normal' }
export const TEXT_MIN = 80, TEXT_MAX = 200, TEXT_STEP = 10
export const DIAGRAM_MIN = 60, DIAGRAM_MAX = 250, DIAGRAM_STEP = 10
export const DISPLAY_KEY = 'ui:display'

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function loadDisplay(): Display {
  try {
    const raw = JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? 'null') as Partial<Display> | null
    if (!raw || typeof raw !== 'object') return DEFAULT_DISPLAY
    return {
      text: clamp(Number(raw.text) || 100, TEXT_MIN, TEXT_MAX),
      diagram: clamp(Number(raw.diagram) || 100, DIAGRAM_MIN, DIAGRAM_MAX),
      reading: !!raw.reading,
      auto: raw.auto !== false,
      warmth: raw.warmth === 1 || raw.warmth === 3 ? raw.warmth : 2,
      spacing: raw.spacing === 'relaxed' || raw.spacing === 'loose' ? raw.spacing : 'normal',
    }
  } catch { return DEFAULT_DISPLAY }
}

export function saveDisplay(d: Display) {
  try {
    if (JSON.stringify(d) === JSON.stringify(DEFAULT_DISPLAY)) localStorage.removeItem(DISPLAY_KEY)
    else localStorage.setItem(DISPLAY_KEY, JSON.stringify(d))
  } catch { /* storage may be unavailable */ }
}

/** Sets the CSS variables and data attributes the stylesheet reads. */
export function applyDisplay(d: Display) {
  const el = document.documentElement
  el.style.setProperty('--text-scale', String(d.text / 100))
  el.style.setProperty('--diagram-scale', String(d.diagram / 100))
  // reading mode brings a calmer line height with it unless the reader chose a looser one
  const spacing = d.reading && d.spacing === 'normal' ? 'relaxed' : d.spacing
  if (spacing === 'normal') el.removeAttribute('data-spacing'); else el.setAttribute('data-spacing', spacing)
  if (d.reading) el.setAttribute('data-reading', 'on'); else el.removeAttribute('data-reading')
}

/** How warm the light is, 0 (soft day light) to 1 (night): follows the clock, or the fixed level the reader picked. */
export function warmthAt(d: Display, now: Date): number {
  if (!d.auto) return d.warmth === 1 ? 0.3 : d.warmth === 2 ? 0.6 : 0.95
  const h = now.getHours() + now.getMinutes() / 60
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  if (h >= 6 && h < 16) return 0.3
  if (h >= 16 && h < 20) return lerp(0.3, 0.85, (h - 16) / 4)
  if (h >= 20 && h < 23) return lerp(0.85, 1, (h - 20) / 3)
  if (h >= 23 || h < 5) return 1
  return lerp(1, 0.3, h - 5)   // 5 to 6: the light eases back to day
}

/** The ambient overlay: a vertical linear gradient from a light amber at the top to a deeper amber at the bottom, multiplied over the page. */
export function ambientGradient(d: Display, now: Date): string {
  const w = warmthAt(d, now)
  const top = (0.08 + 0.2 * w).toFixed(3), bottom = (0.16 + 0.3 * w).toFixed(3)
  return `linear-gradient(180deg, rgba(255,240,205,${top}) 0%, rgba(255,214,150,${((Number(top) + Number(bottom)) / 2).toFixed(3)}) 55%, rgba(255,184,104,${bottom}) 100%)`
}
