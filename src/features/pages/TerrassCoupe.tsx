import * as React from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Card } from '@/components/ui/card'
import { depthMax } from '@/core/calc'
import type { LigneTerrass } from '@/core/terrass'
import type { Project } from '@/core/types'
import { exportSvg } from '@/features/iso/shared'
import { fmtNum } from '@/lib/utils'

const DEB = '#ea580c', REM = '#16a34a', FIN = '#111827', FDN = '#334155', FORCE = '#1d4ed8'
const f2 = (v: number) => fmtNum(v, 2)

/** Coupe des terrassements : sondages côte à côte, terrain naturel, niveaux finis, fonds de forme, déblais et remblais hachurés */
export function TerrassCoupe({ project, lignes, hMax, onAssise }: { project: Project; lignes: LigneTerrass[]; hMax: number; onAssise: (sdId: string, z: number | null) => void }) {
  const ref = React.useRef<SVGSVGElement>(null)
  const [entier, setEntier] = React.useState(false)
  // largeur disponible : les colonnes s'élargissent pour occuper toute la carte
  const boite = React.useRef<HTMLDivElement>(null)
  const [dispo, setDispo] = React.useState(0)
  React.useLayoutEffect(() => {
    const el = boite.current; if (!el) return
    const ro = new ResizeObserver(([e]) => setDispo(Math.floor(e.contentRect.width)))
    ro.observe(el); return () => ro.disconnect()
  }, [lignes.some((l) => l.tn !== null)])
  const [drag, setDrag] = React.useState<{ id: string; z: number; y0: number; bouge: boolean } | null>(null)
  const L = lignes.filter((l) => l.tn !== null)
  if (!L.length) return <Card className="p-4 text-sm text-muted-foreground">Coupe indisponible : aucun sondage n’a de cote de terrain naturel (NGF).</Card>
  const CW = 24, ML = 64, MR = 92, MT = 88, MB = 30, n = L.length
  const COL = Math.max(120, dispo > 0 ? (dispo - ML - MR) / n : 120)
  const W = ML + n * COL + MR
  const zs = L.flatMap((l) => [l.tn as number, ...(l.zFini !== null ? [l.zFini] : [])])
  const fonds = L.flatMap((l) => [Math.min(l.tn as number, l.zFF ?? Infinity) - (l.purge ?? 0), ...(l.zAssise !== null ? [l.zAssise] : [])])
  // par défaut : zoom sur la zone terrassée (2 m sous le fond de forme le plus bas) ; sinon sondages entiers
  const bas = entier ? L.flatMap((l) => [(l.tn as number) - depthMax(l.sd), ...fonds]) : fonds.map((z) => z - 2)
  const zTop = Math.ceil(Math.max(...zs) + 0.3), zBot = Math.floor(Math.min(...bas) - 0.2)
  const pxm = Math.max(14, Math.min(80, 420 / ((zTop - zBot) || 1)))
  const H = MT + (zTop - zBot) * pxm + MB
  const Y = (z: number) => MT + (zTop - z) * pxm
  const xc = (k: number) => ML + k * COL + COL / 2
  // terrain naturel : ligne brisée entre sondages, à plat aux extrémités
  const tnAt = (x: number) => {
    if (x <= xc(0)) return L[0].tn as number
    if (x >= xc(n - 1)) return L[n - 1].tn as number
    const k = Math.min(n - 2, Math.floor((x - xc(0)) / COL)), u = (x - xc(k)) / COL
    return (L[k].tn as number) * (1 - u) + (L[k + 1].tn as number) * u
  }
  const zones: React.ReactNode[] = []
  L.forEach((l, k) => {
    if (l.zFF === null) return
    const x0 = xc(k) - COL / 2, x1 = xc(k) + COL / 2, f = l.zFF, N = 12
    for (let i = 0; i < N; i++) {
      const a = x0 + ((x1 - x0) * i) / N, b = x0 + ((x1 - x0) * (i + 1)) / N, ta = tnAt(a), tb = tnAt(b)
      const quad = (xa: number, za: number, xb: number, zb: number, c: string) => zones.push(<polygon key={`${k}-${i}-${xa.toFixed(1)}`} points={`${xa},${Y(za)} ${xb},${Y(zb)} ${xb},${Y(f)} ${xa},${Y(f)}`} fill={`url(#tr-${c})`} stroke="none" />)
      if ((ta - f) * (tb - f) >= 0) { if (ta + tb !== 2 * f) quad(a, ta, b, tb, ta + tb > 2 * f ? 'd' : 'r') }
      else { const xm = a + ((b - a) * (ta - f)) / (ta - tb); quad(a, ta, xm, f, ta > f ? 'd' : 'r'); quad(xm, f, b, tb, tb > f ? 'd' : 'r') }
    }
  })
  const tnPath = [`M${xc(0) - COL / 2},${Y(L[0].tn as number)}`, ...L.map((l, k) => `L${xc(k)},${Y(l.tn as number)}`), `L${xc(n - 1) + COL / 2},${Y(L[n - 1].tn as number)}`].join(' ')
  const ticks: number[] = []; const pas = zTop - zBot > 12 ? 2 : 1
  for (let z = zBot; z <= zTop; z += pas) ticks.push(z)
  const used = [...new Set(L.flatMap((l) => l.sd.strata.map((s) => s.layerId)))].map((id) => project.layers.find((q) => q.id === id)).filter(Boolean)
  // une étiquette par suite de sondages sur la même plateforme
  // fondations : assise affichée (en cours de glissement, sinon calculée ou forcée)
  const zA = (l: LigneTerrass) => (drag?.id === l.sd.id && drag.bouge ? drag.z : l.zAssise)
  const zDe = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return zTop - ((e.clientY - r.top) * (H / r.height) - MT) / pxm }
  const borne = (l: LigneTerrass, z: number) => Math.round(Math.max(zBot, Math.min(Math.min(l.zFF ?? Infinity, l.tn as number), z)) * 20) / 20
  const segAssise: string[] = []
  L.forEach((l, k) => { const z = zA(l); if (z === null) return; const prev = k > 0 ? zA(L[k - 1]) : null; segAssise.push(`${prev !== null ? 'L' : 'M'}${xc(k)},${Y(z)}`) })
  // nappe continue : de projet (horizontale), sinon reliée entre les sondages où elle est mesurée, prolongée à plat en tirets
  const NAP = '#2563eb'
  const nProj = L.find((l) => l.nappeSrc === 'projet')?.zNappe ?? null
  const nPts = L.map((l, k) => (l.zNappe !== null ? ([xc(k), l.zNappe] as [number, number]) : null)).filter((q): q is [number, number] => !!q)
  const xG = xc(0) - COL / 2, xD = xc(n - 1) + COL / 2
  // talus : aux bords de chaque suite de sondages sur la même plateforme, du fond de fouille jusqu'au TN (ou au fond de la plateforme voisine)
  const talus: React.ReactNode[] = [], pentes = new Set<string>()
  const penteTxt = (pen: number) => (Math.abs(pen - 1.5) < 1e-6 ? '3/2' : Math.abs(pen - 1) < 1e-6 ? '1/1' : Math.abs(pen - 2) < 1e-6 ? '2/1' : `${fmtNum(pen, 2)}/1`)
  L.forEach((l, k) => {
    if (l.zFF === null || !l.fouille || l.emprise === null) return
    const zf = l.zFF - (l.purge ?? 0), pen = l.emprise / l.fouille
    for (const side of [-1, 1] as const) {
      const nb = L[k + side]
      if (nb && nb.pl?.id === l.pl?.id && nb.zFF !== null) continue // même plateforme : pas de bord
      const fNb = nb && nb.zFF !== null ? nb.zFF - (nb.purge ?? 0) : null
      if (fNb !== null && fNb <= zf + 1e-6) continue // la plateforme voisine est plus basse : c'est elle qui porte le talus
      const xe = xc(k) + (side * COL) / 2, zTop = fNb !== null ? Math.min(tnAt(xe), fNb) : tnAt(xe), hh = zTop - zf
      if (hh < 0.05) continue
      const xb = xe + side * hh * pen * pxm
      pentes.add(penteTxt(pen))
      talus.push(<g key={`t${k}${side}`}>
        <polygon points={`${xe},${Y(zf)} ${xb},${Y(zTop)} ${xe},${Y(zTop)}`} fill="url(#tr-d)" opacity={0.6} />
        <line x1={xe} y1={Y(zf)} x2={xb} y2={Y(zTop)} stroke={DEB} strokeWidth={1.6} />
        <title>{`${l.sd.name} : talus ${penteTxt(pen)} sur ${f2(hh)} m, emprise ${f2(hh * pen)} m`}</title>
      </g>)
    }
  })
  const etiq = L.map((l, k) => (l.zFini !== null && (k === 0 || L[k - 1].pl?.id !== l.pl?.id || L[k - 1].zFini === null) ? k : -1)).filter((k) => k >= 0)

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 text-xs">
        <h2 className="mr-auto text-sm font-semibold">Coupe des terrassements</h2>
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><rect width="18" height="10" fill={DEB} fillOpacity={0.35} stroke={DEB} /></svg>Déblai</span>
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><rect width="18" height="10" fill={REM} fillOpacity={0.35} stroke={REM} /></svg>Remblai</span>
        <span className="inline-flex items-center gap-1.5"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke={FIN} strokeWidth={2.2} /></svg>Niveau fini</span>
        <span className="inline-flex items-center gap-1.5"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke={FIN} strokeDasharray="4 3" /></svg>Fond de forme</span>
        <span className="inline-flex items-center gap-1.5"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke="#78716c" strokeWidth={1.5} /></svg>Terrain naturel</span>
        <span className="inline-flex items-center gap-1.5" title="Glisser le bas de la fondation au droit d’un sondage pour forcer sa cote d’assise ; double-clic pour revenir au calcul"><svg width="18" height="12"><rect x="1" y="0" width="16" height="9" fill="#94a3b8" fillOpacity={0.5} stroke={FDN} /><line x1="0" x2="18" y1="10" y2="10" stroke={FDN} strokeWidth={2.5} /></svg>Fondation <span className="text-muted-foreground">(glisser l’assise)</span></span>
        {L.some((l) => l.zFF !== null && l.ancNom !== null && l.zAssise === null) && <span className="inline-flex items-center gap-1.5" title="Couche d’ancrage absente ou non atteinte au droit du sondage : survolez le bloc pour le motif"><svg width="18" height="12"><rect x="1" y="1" width="16" height="10" fill="#fff7ed" stroke={DEB} strokeDasharray="3 2" /><path d="M9,2.5 l4,7 h-8 z" fill={DEB} /></svg>Assise non définie</span>}
        {nPts.length > 0 && <span className="inline-flex items-center gap-1.5" title={nProj !== null ? 'Nappe de projet saisie dans les réglages' : 'Nappe mesurée, reliée entre les sondages (tirets : prolongée à plat)'}><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke={NAP} strokeWidth={1.6} /></svg>Nappe {nProj !== null ? 'de projet' : 'mesurée'}</span>}
        {L.some((l) => (l.sousNappe ?? 0) > 0) && <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><rect width="18" height="10" fill={NAP} fillOpacity={0.18} stroke={NAP} strokeDasharray="3 2" /></svg>Sous la nappe (rabattement)</span>}
        {talus.length > 0 && <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><line x1="1" y1="9" x2="17" y2="1" stroke={DEB} strokeWidth={1.6} /></svg>Talus {[...pentes].join(', ')}</span>}
        <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={entier} onCheckedChange={setEntier} />Sondages entiers</label>
        <Button variant="outline" size="sm" className="h-8" onClick={() => exportSvg(ref.current, 'terrassements', 'svg', project)}><Download /> SVG</Button>
        <Button variant="outline" size="sm" className="h-8" onClick={() => exportSvg(ref.current, 'terrassements', 'png', project)}><Download /> PNG</Button>
      </div>
      <div ref={boite} className="overflow-x-auto bg-card scroll-thin">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Coupe des terrassements" className="max-w-none">
          <defs>
            {([['d', DEB], ['r', REM]] as const).map(([k, c]) => (
              <pattern key={k} id={`tr-${k}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform={`rotate(${k === 'd' ? 45 : -45})`}>
                <rect width="7" height="7" fill={c} fillOpacity={0.22} /><line x1="0" y1="0" x2="0" y2="7" stroke={c} strokeWidth={1.4} strokeOpacity={0.8} />
              </pattern>
            ))}
            <clipPath id="tr-clip"><rect x={0} y={0} width={W} height={Y(zBot)} /></clipPath>
          </defs>
          <text x={ML - 8} y={MT - 10} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">NGF</text>
          {ticks.map((z) => <g key={z}><line x1={ML - 4} x2={W - MR} y1={Y(z)} y2={Y(z)} stroke="hsl(var(--border))" /><text x={ML - 8} y={Y(z) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{fmtNum(z, 0)}</text></g>)}
          {zones}
          {L.map((l, k) => (
            <g key={l.sd.id}>
              <g clipPath="url(#tr-clip)">{[...l.sd.strata].filter((s) => s.base > s.top).map((s) => { const c = project.layers.find((q) => q.id === s.layerId)?.color ?? '#ccc'; return <rect key={s.id} x={xc(k) - CW / 2} y={Y((l.tn as number) - s.top)} width={CW} height={(s.base - s.top) * pxm} fill={c} stroke="#475569" strokeWidth={0.6}><title>{`${project.layers.find((q) => q.id === s.layerId)?.name ?? ''} · ${f2(s.top)} à ${f2(s.base)} m`}</title></rect> })}</g>
              {!entier && (l.tn as number) - depthMax(l.sd) < zBot && <path d={`M${xc(k) - CW / 2 - 3},${Y(zBot) - 3} l${CW / 2 + 3},6 l${CW / 2 + 3},-6`} fill="none" stroke="#475569" strokeWidth={1} />}
              {l.nappeSrc !== 'mesuree' || l.zNappe === null || l.zNappe < zBot ? null : <path d={`M${xc(k) + CW / 2 + 2},${Y(l.zNappe) - 7} l10,0 l-5,7 z`} fill="#2563eb"><title>{`Nappe ${f2(l.zNappe)} NGF`}</title></path>}
              <text x={xc(k)} y={22} textAnchor="middle" fontSize={12} fontWeight={600} fill="hsl(var(--foreground))">{l.sd.name}</text>
              <text x={xc(k)} y={35} textAnchor="middle" fontSize={9.5} fill="hsl(var(--muted-foreground))">TN {f2(l.tn as number)}</text>
              {l.deblai !== null && (l.deblai > 0
                ? <text x={xc(k)} y={50} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={DEB}>Déblai {f2(l.deblai)} m</text>
                : (l.remblai ?? 0) > 0 ? <text x={xc(k)} y={50} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={REM}>Remblai {f2(l.remblai as number)} m</text>
                  : <text x={xc(k)} y={50} textAnchor="middle" fontSize={10.5} fill="hsl(var(--muted-foreground))">au niveau</text>)}
              {(l.purge ?? 0) > 0 && <text x={xc(k)} y={62} textAnchor="middle" fontSize={9.5} fill={DEB}>+ purge {f2(l.purge as number)} m</text>}
              {l.blindage.length > 0 && <text x={xc(k)} y={76} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={DEB}>{`⚠ blindage${l.blindage.includes('tranchee') && !l.blindage.includes('fouille') ? ' (tranchée)' : ''}`}<title>{l.blindage.map((b) => (b === 'fouille' ? `fouille de ${f2(l.fouille as number)} m` : `tranchée de fondation de ${f2(l.hFond as number)} m`)).join(' et ') + ' : au-delà du seuil, talus, blindage ou étaiement à prévoir'}</title></text>}
              {l.manque && l.zFF === null && <text x={xc(k)} y={50} textAnchor="middle" fontSize={9.5} fill="hsl(var(--muted-foreground))">{l.manque}</text>}
            </g>
          ))}
          <path d={tnPath} fill="none" stroke="#78716c" strokeWidth={1.5} />
          <g clipPath="url(#tr-clip)">{talus}</g>
          {L.map((l, k) => { // travaux sous la nappe
            if (!(l.sousNappe && l.sousNappe > 0) || l.zNappe === null || l.zFF === null) return null
            const bas = l.zNappe - l.sousNappe
            return <rect key={'rn' + l.sd.id} x={xc(k) - CW / 2 - 12} y={Y(l.zNappe)} width={CW + 24} height={l.sousNappe * pxm} fill={NAP} fillOpacity={0.18} stroke={NAP} strokeDasharray="3 2"><title>{`${l.sd.name} : travaux jusqu’à ${f2(bas)} NGF, ${f2(l.sousNappe)} m sous la nappe : rabattement ou épuisement à prévoir`}</title></rect>
          })}
          <g clipPath="url(#tr-clip)" pointerEvents="none">
            {nProj !== null ? <line x1={xG} x2={xD} y1={Y(nProj)} y2={Y(nProj)} stroke={NAP} strokeWidth={1.6} />
              : nPts.length > 0 && <>
                {nPts.length > 1 && <polyline points={nPts.map(([x, z]) => `${x},${Y(z)}`).join(' ')} fill="none" stroke={NAP} strokeWidth={1.6} />}
                <line x1={xG} x2={nPts[0][0]} y1={Y(nPts[0][1])} y2={Y(nPts[0][1])} stroke={NAP} strokeWidth={1.2} strokeDasharray="5 4" />
                <line x1={nPts[nPts.length - 1][0]} x2={xD} y1={Y(nPts[nPts.length - 1][1])} y2={Y(nPts[nPts.length - 1][1])} stroke={NAP} strokeWidth={1.2} strokeDasharray="5 4" />
              </>}
            {nPts.length > 0 && <text x={xD - 4} y={Y(nProj ?? nPts[nPts.length - 1][1]) - 4} textAnchor="end" fontSize={9.5} fontWeight={600} fill={NAP} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{`Nappe ${nProj !== null ? 'de projet ' : ''}${f2(nProj ?? nPts[nPts.length - 1][1])}`}</text>}
          </g>
          {L.map((l, k) => l.zFini !== null && l.zFF !== null && (
            <g key={'n' + l.sd.id}>
              <line x1={xc(k) - COL / 2} x2={xc(k) + COL / 2} y1={Y(l.zFini)} y2={Y(l.zFini)} stroke={FIN} strokeWidth={2.2} />
              <line x1={xc(k) - COL / 2} x2={xc(k) + COL / 2} y1={Y(l.zFF)} y2={Y(l.zFF)} stroke={FIN} strokeWidth={1} strokeDasharray="4 3" />
              {(l.purge ?? 0) > 0 && <rect x={xc(k) - CW / 2 - 3} y={Y(l.zFF)} width={CW + 6} height={(l.purge as number) * pxm} fill="none" stroke={DEB} strokeWidth={1.4} strokeDasharray="3 2"><title>{`Purge ${f2(l.purge as number)} m sous le fond de forme`}</title></rect>}
            </g>
          ))}
          {segAssise.length > 1 && <path d={segAssise.join(' ')} fill="none" stroke={FDN} strokeWidth={1.2} strokeDasharray="7 3 2 3" />}
          {L.map((l, k) => {
            if (l.zFF === null || (l.ancNom === null && l.zAssise === null)) return null
            const z = zA(l), forcee = l.assiseForcee || (drag?.id === l.sd.id && drag.bouge), c = forcee ? FORCE : FDN
            const zh = z ?? l.zFF, hF = z !== null ? l.zFF - z : null, trop = hF !== null && hF > hMax
            const x0 = xc(k) - CW / 2 - 8, w = CW + 16
            return (
              <g key={'f' + l.sd.id}>
                {z !== null && hF !== null && hF > 0 && <rect x={x0} y={Y(l.zFF)} width={w} height={hF * pxm} fill="#94a3b8" fillOpacity={0.5} stroke={c} strokeWidth={1}><title>{`Fondation ${f2(hF)} m sous le fond de forme`}</title></rect>}
                {z !== null && <line x1={x0 - 4} x2={x0 + w + 4} y1={Y(z)} y2={Y(z)} stroke={c} strokeWidth={3} />}
                {z !== null
                  ? <text x={x0 + w + 6} y={Y(z) + 3.5} fontSize={9.5} fontWeight={600} fill={c} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{f2(z)}{hF !== null && <tspan fill={trop ? DEB : c} fontWeight={trop ? 700 : 400}>{` · h ${f2(hF)}`}</tspan>}</text>
                  : <g style={{ cursor: 'help' }}>{/* assise non définie : bloc en tirets et pictogramme, le motif au survol */}
                    <rect x={x0} y={Y(l.zFF)} width={w} height={Math.max(14, 0.4 * pxm)} fill="#fff7ed" fillOpacity={0.7} stroke={DEB} strokeWidth={1.2} strokeDasharray="4 3" />
                    <path d={`M${xc(k)},${Y(l.zFF) + Math.max(14, 0.4 * pxm) / 2 - 6} l6.5,11 h-13 z`} fill={DEB} />
                    <text x={xc(k)} y={Y(l.zFF) + Math.max(14, 0.4 * pxm) / 2 + 4} textAnchor="middle" fontSize={8.5} fontWeight={700} fill="#fff">!</text>
                    <title>{`${l.sd.name} : assise non définie · ${l.noteAssise ?? 'couche d’ancrage absente'}`}</title></g>}
                <rect x={x0 - 6} y={Y(zh) - 6} width={w + 12} height={12} fill="transparent" style={{ cursor: 'ns-resize', touchAction: 'none' }}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id: l.sd.id, z: zh, y0: e.clientY, bouge: false }) }}
                  onPointerMove={(e) => { if (drag?.id === l.sd.id && (drag.bouge || Math.abs(e.clientY - drag.y0) > 3)) setDrag({ ...drag, z: borne(l, zDe(e)), bouge: true }) }}
                  onPointerUp={() => { if (drag?.id === l.sd.id && drag.bouge) onAssise(l.sd.id, drag.z); setDrag(null) }}
                  onPointerCancel={() => setDrag(null)}
                  onDoubleClick={() => { setDrag(null); onAssise(l.sd.id, null) }}>
                  <title>{`${l.sd.name} : glisser pour ajuster la cote d’assise${l.assiseForcee ? ' · double-clic pour revenir au calcul' : ''}`}</title>
                </rect>
              </g>
            )
          })}
          {etiq.map((k) => { const l = L[k]; return <text key={'e' + k} x={xc(k) - COL / 2 + 3} y={Y(l.zFini as number) - 4} fontSize={10} fontWeight={600} fill={FIN} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{`${l.pl?.nom ?? ''} ${f2(l.zFini as number)}`}</text> })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground">
        {used.map((l) => <span key={l!.id} className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border" style={{ background: l!.color }} />{l!.name}</span>)}
        <span className="ml-auto">Espacement régulier, sondages dans l’ordre de la coupe · TN interpolé entre sondages, à contrôler avec le levé topographique</span>
      </div>
    </Card>
  )
}
