import * as React from 'react'
import { RotateCcw, ArrowLeftRight, X as Fermer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { NumInput } from '@/components/common'
import { posOf } from '@/features/pages/Plan'
import { abscisse, centre, normAz, type PtPlan } from '@/core/profil'
import type { Project, Sondage } from '@/core/types'

const W = 240, H = 180, PAD = 18

/**
 * Encart du plan d'implantation : la ligne de profil passe par le centre des sondages et pivote autour de lui
 * (poignée B à faire glisser, ou angle saisi). La coupe multi-sondages range les sondages de A vers B.
 */
export function ProfilInset({ project, list, az, auto, setAz, onClose }: { project: Project; list: Sondage[]; az: number; auto: boolean; setAz: (az: number | null) => void; onClose: () => void }) {
  const pts: (PtPlan & { name: string })[] = React.useMemo(() => list.map((s) => { const p = posOf(project, s); return { id: s.id, name: s.name, x: p.x, y: p.y, auto: p.auto } }), [project, list])
  const placed = pts.filter((p) => !p.auto)
  // emprise des sondages positionnés, échelle unique (plan non déformé), nord en haut ; le profil pivote autour du milieu de l'emprise
  // (l'ordre de la coupe ne dépend pas du point de pivot, seulement de la direction)
  const c0 = centre(pts)
  const xs = placed.length ? placed.map((p) => p.x) : [c0.x], ys = placed.length ? placed.map((p) => p.y) : [c0.y]
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
  const span = Math.max(x1 - x0, y1 - y0, 10)
  const k = Math.min((W - 2 * PAD) / Math.max(x1 - x0, span * 0.2), (H - 2 * PAD) / Math.max(y1 - y0, span * 0.2))
  const ox = W / 2 - ((x0 + x1) / 2) * k, oy = H / 2 + ((y0 + y1) / 2) * k
  const X = (x: number) => ox + x * k, Y = (y: number) => oy - y * k
  const r = (az * Math.PI) / 180, ux = Math.sin(r), uy = Math.cos(r)
  const L = (Math.hypot(W, H) / k) * 0.5 // demi-longueur du trait, en mètres (déborde de l'encart, rogné)
  // repères A et B : juste au-delà des sondages extrêmes de chaque côté, mais toujours dans l'encart (marge 14 px) pour rester saisissables
  const M = 14, cx = X(c.x), cy = Y(c.y)
  const bord = (dx: number, dy: number) => Math.min( // distance (px) du centre au bord intérieur, dans la direction écran (dx, dy)
    dx > 1e-9 ? (W - M - cx) / dx : dx < -1e-9 ? (M - cx) / dx : Infinity,
    dy > 1e-9 ? (H - M - cy) / dy : dy < -1e-9 ? (M - cy) / dy : Infinity)
  const s = placed.map((p) => abscisse(p, c, az))
  const tB = Math.max(4 / k, Math.min(L, Math.max(0, ...s) * 1.15 + 6 / k, bord(ux, -uy) / k))
  const tA = Math.max(4 / k, Math.min(L, -Math.min(0, ...s) * 1.15 + 6 / k, bord(-ux, uy) / k))
  const A = { x: c.x - ux * tA, y: c.y - uy * tA }, B = { x: c.x + ux * tB, y: c.y + uy * tB }
  const svgRef = React.useRef<SVGSVGElement>(null)
  const [drag, setDrag] = React.useState(false)
  const toWorld = (e: React.PointerEvent) => { const b = svgRef.current!.getBoundingClientRect(); const sx = ((e.clientX - b.left) / b.width) * W, sy = ((e.clientY - b.top) / b.height) * H; return { x: (sx - ox) / k, y: (oy - sy) / k } }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    const w = toWorld(e), dx = w.x - c.x, dy = w.y - c.y
    if (Math.hypot(dx, dy) * k < 4) return
    let a = (Math.atan2(dx, dy) * 180) / Math.PI
    if (!e.shiftKey) a = Math.round(a) // Maj : sans arrondi au degré
    setAz(normAz(a))
  }
  return (
    <div className="w-[260px] rounded-xl border bg-card/95 p-2 shadow-lg backdrop-blur" data-ui>
      <div className="mb-1 flex items-center gap-1 px-1 text-xs font-medium">
        Profil d’alignement
        <Tip label="Masquer l’encart (l’ordre du profil est conservé)"><Button variant="ghost" size="icon-sm" className="ml-auto" onClick={onClose} aria-label="Masquer l’encart du profil"><Fermer /></Button></Tip>
      </div>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="block w-full touch-none select-none rounded-md border bg-muted/30" role="img" aria-label={`Plan des sondages, profil orienté à ${Math.round(az)}°`}
        onPointerMove={onMove} onPointerUp={() => setDrag(false)} onPointerLeave={() => setDrag(false)}>
        <defs><clipPath id="pf-clip"><rect width={W} height={H} rx={6} /></clipPath></defs>
        <g clipPath="url(#pf-clip)">
          <line x1={X(c.x - ux * L)} y1={Y(c.y - uy * L)} x2={X(c.x + ux * L)} y2={Y(c.y + uy * L)} stroke="hsl(var(--primary))" strokeWidth={1.5} strokeDasharray="5 4" />
          {placed.map((p) => {
            // pied de la perpendiculaire sur le profil : montre à quelle abscisse le sondage est rangé
            const s = abscisse(p, c, az), fx = c.x + ux * s, fy = c.y + uy * s
            return <line key={'f' + p.id} x1={X(p.x)} y1={Y(p.y)} x2={X(fx)} y2={Y(fy)} stroke="hsl(var(--muted-foreground))" strokeWidth={0.6} opacity={0.5} />
          })}
          {placed.map((p) => (
            <g key={p.id}>
              <circle cx={X(p.x)} cy={Y(p.y)} r={3} fill="hsl(var(--foreground))" />
              <text x={X(p.x) + 4} y={Y(p.y) - 4} fontSize={8.5} fill="hsl(var(--foreground))">{p.name}</text>
            </g>
          ))}
          <g fontSize={10} fontWeight={700}>
            <circle cx={X(A.x)} cy={Y(A.y)} r={8} fill="hsl(var(--card))" stroke="hsl(var(--primary))" />
            <text x={X(A.x)} y={Y(A.y) + 3.5} textAnchor="middle" fill="hsl(var(--primary))">A</text>
            <g style={{ cursor: drag ? 'grabbing' : 'grab' }} onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); setDrag(true) }}>
              <circle cx={X(B.x)} cy={Y(B.y)} r={9} fill="hsl(var(--primary))" />
              <text x={X(B.x)} y={Y(B.y) + 3.5} textAnchor="middle" fill="hsl(var(--primary-foreground))">B</text>
              <title>Faire glisser pour orienter le profil (Maj : sans arrondi au degré)</title>
            </g>
          </g>
          <g transform={`translate(${W - 14},16)`} fontSize={9} fill="hsl(var(--muted-foreground))"><path d="M0 -9 L4 3 L0 0 L-4 3 Z" fill="hsl(var(--muted-foreground))" /><text y={13} textAnchor="middle">N</text></g>
        </g>
      </svg>
      <div className="mt-2 flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
        <label className="flex items-center gap-1">Azimut A→B<NumInput className="h-7 w-16 border-input" value={Math.round(az * 10) / 10} decimals={1} onCommit={(v) => v !== null && setAz(normAz(v))} />°</label>
        <Tip label="Inverser le sens (B → A)"><Button variant="ghost" size="icon-sm" onClick={() => setAz(normAz(az + 180))} aria-label="Inverser le sens du profil"><ArrowLeftRight /></Button></Tip>
        <Tip label="Revenir à l’axe principal des sondages"><Button variant="ghost" size="icon-sm" disabled={auto} onClick={() => setAz(null)} aria-label="Axe principal des sondages"><RotateCcw /></Button></Tip>
      </div>
      <p className="px-1 pt-1 text-[11px] leading-snug text-muted-foreground">
        Coupe rangée de A (à gauche) vers B (à droite).{pts.length > placed.length ? ` ${pts.length - placed.length} sondage(s) sans coordonnées : placés à la fin.` : ''}
      </p>
    </div>
  )
}
