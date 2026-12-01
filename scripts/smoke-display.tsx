// Headless check of the Settings popup (text size, diagram size, reading mode, spacing, theme, print/reset) and of both top bars.
// Run: npm i --no-save jsdom && node scripts/smoke-display.mjs   (jsdom is deliberately not in package.json)
import { JSDOM } from 'jsdom'
const dom = new JSDOM('<!doctype html><html class="dark"><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis as any
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'sessionStorage', 'Event', 'KeyboardEvent', 'MouseEvent', 'HTMLInputElement', 'HTMLTextAreaElement', 'SVGElement']) { try { g[k] = (dom.window as any)[k] } catch { Object.defineProperty(g, k, { value: (dom.window as any)[k], configurable: true }) } }
g.IS_REACT_ACT_ENVIRONMENT = true
g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
;(dom.window as any).matchMedia = g.matchMedia = (q: string) => ({ matches: q.includes('min-width'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })
;(dom.window as any).scrollTo = () => {}
;(dom.window.HTMLElement.prototype as any).scrollIntoView = () => {}
;(dom.window.Element.prototype as any).scrollTo = () => {}
const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { act } = await import('react')
const { MemoryRouter } = await import('react-router-dom')
const { DisplayProvider } = await import('../src/hooks/useDisplay')
const { default: SettingsDialog } = await import('../src/components/SettingsDialog')
const { applyDisplay, loadDisplay } = await import('../src/lib/display')
let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const doc = dom.window.document, html = doc.documentElement
const errors: string[] = []; const oe = console.error; console.error = (...a: unknown[]) => { errors.push(String(a[0]).slice(0, 200)); void oe }
applyDisplay(loadDisplay())
let closed = 0
const root = createRoot(doc.getElementById('root')!)
await act(async () => { root.render(<MemoryRouter><DisplayProvider><SettingsDialog onClose={() => { closed++ }} extras={<p>extra row</p>} onPrintCourse={() => {}} /></DisplayProvider></MemoryRouter>) })
const btn = (label: string) => [...doc.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || (b.textContent ?? '').trim() === label) as HTMLButtonElement | undefined
const click = async (b: HTMLElement | undefined, m: string) => { ok(!!b, `found: ${m}`); if (b) await act(async () => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) }) }
const scale = () => html.style.getPropertyValue('--text-scale')
ok(!!doc.querySelector('[role=dialog][aria-modal=true]'), 'dialog is rendered with role=dialog')
ok(doc.activeElement?.getAttribute('aria-label') === 'Close settings', 'focus starts on the close button')
await click(btn('Make text size larger'), 'text +'); ok(scale() === '1.1', `text scale 1.1 (${scale()})`)
await click(btn('150%'), '150% preset'); ok(scale() === '1.5', `text scale 1.5 (${scale()})`)
await click(btn('Make text size smaller'), 'text -'); ok(scale() === '1.4', `text scale 1.4 (${scale()})`)
await click(btn('200%'), '200% preset'); await click(btn('Make text size larger'), 'text + at max'); ok(scale() === '2', 'text scale clamps at 2')
await click(btn('Make diagram size larger'), 'diagram +'); ok(html.style.getPropertyValue('--diagram-scale') === '1.1', 'diagram scale 1.1')
await click(btn('250%'), '250% diagram'); ok(html.style.getPropertyValue('--diagram-scale') === '2.5', 'diagram scale 2.5')
ok(JSON.parse(dom.window.localStorage.getItem('ui:display') ?? '{}').text === 200, 'saved to ui:display')
// reading mode
ok(!doc.querySelector('.reading-light'), 'no reading light at first')
const sw = [...doc.querySelectorAll('[role=switch]')].find((s) => s.getAttribute('aria-labelledby') && doc.getElementById(s.getAttribute('aria-labelledby')!)?.textContent === 'Reading mode') as HTMLElement
await click(sw, 'reading mode switch')
ok(html.getAttribute('data-reading') === 'on', 'data-reading=on')
const light = doc.querySelector('.reading-light') as HTMLElement | null
ok(!!light && /linear-gradient\(180deg/.test(light.style.backgroundImage), 'ambient linear gradient overlay present')
ok(html.getAttribute('data-spacing') === 'relaxed', 'reading mode relaxes the line spacing')
ok(!!btn('Soft') === false, 'warmth buttons hidden while following the clock')
const auto = [...doc.querySelectorAll('[role=switch]')].find((s) => doc.getElementById(s.getAttribute('aria-labelledby')!)?.textContent === 'Follow the time of day') as HTMLElement
await click(auto, 'follow time off')
await click(btn('Deep'), 'deep warmth'); ok(/rgba\(255,\s*184,\s*104,\s*0\.4/.test(doc.querySelector<HTMLElement>('.reading-light')!.style.backgroundImage), 'deep warmth gives a stronger bottom tint')
await click(btn('Loose'), 'loose spacing'); ok(html.getAttribute('data-spacing') === 'loose', 'loose spacing')
// theme
await click(btn('Light'), 'light theme'); ok(!html.classList.contains('dark') && dom.window.localStorage.getItem('theme') === 'light', 'light theme applied and stored')
await click(btn('Dark'), 'dark theme'); ok(html.classList.contains('dark') && dom.window.localStorage.getItem('theme') === 'dark', 'dark theme applied and stored')
ok(!!btn('Print this page') && !!btn('Print the whole course (A4, with answers)') && !!btn('Reset all preferences'), 'print and reset actions are present')
ok((doc.body.textContent ?? '').includes('extra row'), 'host extras are shown')
// reset display only
await click(btn('Reset text size, diagrams and reading mode'), 'reset display')
ok(scale() === '1' && !html.hasAttribute('data-reading') && !doc.querySelector('.reading-light') && dom.window.localStorage.getItem('ui:display') === null, 'reset restores defaults and clears storage')
// escape closes
doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ok(closed === 1, 'Escape closes the dialog')

// the real top bars open the same popup
localStorage.setItem('x', '1')
const done = { v: 1, imagineRead: true, labs: {}, chaos: {}, attempts: {}, gate: {}, quiz: { passed: true, best: 1 }, focus: null, stageComplete: true }
for (const id of ['stage-1-manual-vps', 'stage-2-systemd-nginx', 'stage-3-shell-automation']) dom.window.localStorage.setItem(`devops:v1:progress:${id}`, JSON.stringify(done))
const { CourseProvider } = await import('../src/hooks/useCourse')
const { default: DevOpsRoutes } = await import('../src/courses/devops/routes')
const root2 = createRoot(doc.createElement('div'))
const host = doc.createElement('div'); doc.body.appendChild(host)
const root3 = createRoot(host)
await act(async () => { root3.render(<MemoryRouter initialEntries={['/stage/3']}><DisplayProvider><CourseProvider><DevOpsRoutes /></CourseProvider></DisplayProvider></MemoryRouter>) })
await act(async () => { await new Promise((r) => setTimeout(r, 300)) })
const gear = [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Settings') as HTMLElement | undefined
ok(!!gear, 'DevOps top bar has a Settings button')
const before = doc.querySelectorAll('[role=dialog]').length
if (gear) await act(async () => { gear.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
ok(doc.querySelectorAll('[role=dialog]').length === before + 1, 'DevOps Settings button opens the popup')
ok(![...host.querySelectorAll('button')].some((b) => /Switch to (light|dark) mode/.test(b.getAttribute('aria-label') ?? '')), 'the old inline theme button is gone from the DevOps bar')
void root2
{
  const { AuthProvider } = await import('../src/hooks/useAuth')
  const { ProgressProvider } = await import('../src/hooks/useProgress')
  const { IdeProvider } = await import('../src/hooks/useIde')
  const { default: App } = await import('../src/App')
  const h2 = doc.createElement('div'); doc.body.appendChild(h2)
  const r = createRoot(h2)
  await act(async () => { r.render(<MemoryRouter initialEntries={['/roadmap']}><DisplayProvider><CourseProvider><AuthProvider><ProgressProvider><IdeProvider><App /></IdeProvider></ProgressProvider></AuthProvider></CourseProvider></DisplayProvider></MemoryRouter>) })
  await act(async () => { await new Promise((res) => setTimeout(res, 600)) })
  const g2 = [...h2.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Settings') as HTMLElement | undefined
  ok(!!g2, 'main top bar has a Settings button')
  const n0 = doc.querySelectorAll('[role=dialog]').length
  if (g2) await act(async () => { g2.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
  ok(doc.querySelectorAll('[role=dialog]').length === n0 + 1, 'main Settings button opens the popup')
  const txt = doc.body.textContent ?? ''
  ok(txt.includes('Day streak') && txt.includes('Print the whole course'), 'main popup shows the streak and the print-course action')
}
console.log('console errors:', errors.length, errors.slice(0, 2))
console.log(fails ? `${fails} FAILED` : 'ALL OK')
process.exit(fails ? 1 : 0)
