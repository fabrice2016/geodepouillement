import { paintTopPx, paintWallPx, type TexOut, type TopIn, type WallIn } from './texPaint'

type Req = { type: 'wall'; input: WallIn } | { type: 'top'; input: TopIn }
interface Pending { stale?: () => boolean; req: Req; resolve: (o: TexOut) => void; reject: (e: Error) => void }
interface Slot { w: Worker; busy: { id: number; p: Pending } | null }

let slots: Slot[] | null = null, broken = false, seq = 0
const queue: Pending[] = []

const runSync = (r: Req) => (r.type === 'wall' ? paintWallPx(r.input) : paintTopPx(r.input))

function pump() {
  if (!slots) return
  for (const s of slots) {
    if (s.busy || !queue.length) continue
    let p = queue.shift()!
    while (p.stale?.()) { p.reject(new Error('stale')); if (!queue.length) return; p = queue.shift()! } // travail devenu inutile : on ne le dessine pas
    const id = ++seq
    s.busy = { id, p }
    s.w.postMessage({ id, ...p.req })
  }
}

function start() {
  if (slots || broken) return
  try {
    const n = taille()
    slots = Array.from({ length: n }, () => {
      const w = new Worker(new URL('./texWorker.ts', import.meta.url), { type: 'module' }), s: Slot = { w, busy: null }
      w.onmessage = (e: MessageEvent<{ id: number; out: TexOut }>) => { const b = s.busy; if (b && b.id === e.data.id) { s.busy = null; b.p.resolve(e.data.out) } pump() }
      w.onerror = () => fallback() // Worker indisponible ou en erreur : on dessine sur le fil principal
      return s
    })
  } catch { fallback() }
}

/** Repli : tout ce qui est en cours ou en attente est refait sur le fil principal, et les Workers ne sont plus utilisés */
function fallback() {
  broken = true
  const pend = [...(slots ?? []).flatMap((s) => (s.busy ? [s.busy.p] : [])), ...queue.splice(0)]
  slots?.forEach((s) => s.w.terminate()); slots = null
  pend.forEach((p) => setTimeout(() => { try { p.resolve(runSync(p.req)) } catch (e) { p.reject(e as Error) } }, 0))
}

const taille = () => Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1))

/**
 * Dessine une texture en la partageant en bandes de lignes, une par Worker : toutes les bandes avancent en même temps,
 * puis elles sont recollées. Le résultat est identique pixel pour pixel à un dessin d'un seul tenant.
 */
export async function paintBands(req: Req, stale?: () => boolean): Promise<TexOut> {
  const H = req.type === 'wall' ? req.input.H : req.input.S, W = req.type === 'wall' ? req.input.W : req.input.S
  const n = broken ? 1 : Math.min(taille(), Math.max(1, Math.floor(H / 32)))
  if (n <= 1) return paintAsync(req, stale)
  const cuts = Array.from({ length: n + 1 }, (_, i) => Math.round((i * H) / n))
  const parts = await Promise.all(cuts.slice(0, -1).map((y0, i) => paintAsync({ ...req, input: { ...req.input, y0, y1: cuts[i + 1] } } as Req, stale)))
  const rgba = new Uint8ClampedArray(W * H * 4), bump = new Uint8ClampedArray(W * H * 4)
  parts.forEach((p, i) => { rgba.set(p.rgba, cuts[i] * W * 4); bump.set(p.bump, cuts[i] * W * 4) })
  return { rgba, bump }
}

/** Dessine une texture dans un Worker (ou, à défaut, sur le fil principal après une pause) */
export function paintAsync(req: Req, stale?: () => boolean): Promise<TexOut> {
  return new Promise((resolve, reject) => {
    const p: Pending = { req, resolve, reject, stale }
    if (broken) { setTimeout(() => { try { resolve(runSync(req)) } catch (e) { reject(e as Error) } }, 0); return }
    start()
    if (broken) { setTimeout(() => { try { resolve(runSync(req)) } catch (e) { reject(e as Error) } }, 0); return }
    queue.push(p); pump()
  })
}

/** Arrête les Workers (les travaux en attente sont abandonnés) */
export function shutdownPool() {
  queue.splice(0).forEach((p) => p.reject(new Error('stop')))
  slots?.forEach((s) => { s.busy?.p.reject(new Error('stop')); s.w.terminate() }); slots = null
}
