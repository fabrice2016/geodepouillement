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
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))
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
