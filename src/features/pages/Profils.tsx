import * as React from 'react'
import { useFigs } from '@/lib/figures'
import { useUI } from '@/store/ui'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'
import { ChartSpline, Check, Copy, Download, FileDown, PanelRightClose, PanelRightOpen, RotateCcw, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { EmptyState, Field, PageHeader } from '@/components/common'
import { depthMax, groupColor, groupsOf, stats } from '@/core/calc'
import { paramOptions, pointsOf } from '@/features/iso/field'
import { gdLire } from '@/features/guide/guide'
import { CAT, computeEssai, depOf, motifDe, motifsPour, rowsFor, type Statut } from '@/core/raw/api'
import { CATALOG, paramsOf, pv } from '@/core/catalog'
import { useProject } from '@/store/project'
import { CONVERTIBLES, essaisSous, rawActions } from '@/store/raw'
import { resolveCssVars } from '@/lib/coupe'
import { download, slug, stamp } from '@/lib/io'
import { useVisible } from '@/lib/useVisible'
import { OuvrageSelect } from '@/features/coupe/filtres'
import { ProfilBouton, ProfilEncart } from '@/features/coupe/ProfilControls'
import { useOrdreProfil } from '@/features/coupe/useOrdreProfil'
import { cn, fmtNum } from '@/lib/utils'
import { placer, type Pt } from '@/lib/etiquettes'
import { useProjetAffiche } from '@/lib/useAffiche'

/** 20 couleurs distinctes (une par sondage) */
const PAL = ['#2563eb', '#ea580c', '#16a34a', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777', '#65a30d', '#4f46e5', '#0d9488', '#b45309', '#7c3aed', '#be123c', '#0369a1', '#a16207', '#15803d', '#c026d3', '#475569', '#ef4444']
/** Type de trait par groupe quand la couleur sert aux sondages */
const DASH = ['', '7 4', '2 3', '9 3 2 3', '4 4']
const GRIS = '#a1a1aa'
/** Profils en profondeur : un paramètre, plusieurs sondages superposés */
export function ProfilsPage() {
  const { project: projetBrut, list: visibles } = useVisible()
  const project = useProjetAffiche(projetBrut) // rendu : nom et couleur de la formation en mode Stratigraphie
  const { ordered: list } = useOrdreProfil(project, visibles) // ordre du profil tracé sur le plan (vue côte à côte, légende)
  const opts = React.useMemo(() => paramOptions(project, list), [project, list])
  const [sel, setSel] = React.useState('')
  const [pick, setPick] = React.useState<string[] | null>(null)
  const [log, setLog] = React.useState(false)
  const [byGroup, setByGroup] = React.useState(false)
  const [foc, setFoc] = React.useState<string | null>(null) // sondage survolé
  const [pin, setPin] = React.useState<string | null>(null) // sondage épinglé (clic)
  const [env, setEnv] = React.useState(false) // enveloppe min-max et moyenne par couche
  const [liste, setListe0] = React.useState(() => localStorage.getItem('gd.profils.liste') !== '0') // panneau des sondages affiché
  const setListe = (v: boolean) => { setListe0(v); try { localStorage.setItem('gd.profils.liste', v ? '1' : '0') } catch { /* stockage indisponible */ } }
  const [parPanneau, setParPanneau0] = React.useState(() => localStorage.getItem('gd.profils.echPanneau') === '1') // vue côte à côte : échelle propre à chaque panneau
  const setParPanneau = (v: boolean) => { setParPanneau0(v); try { localStorage.setItem('gd.profils.echPanneau', v ? '1' : '0') } catch { /* stockage indisponible */ } }
  const [vue, setVue] = React.useState<'sup' | 'sd' | 'grp'>('sup') // superposé, ou côte à côte par sondage / par groupe
  const svgRef = React.useRef<SVGSVGElement>(null)
  const boiteRef = React.useRef<HTMLDivElement>(null)
  const [larg, setLarg] = React.useState(0) // largeur disponible pour la vue côte à côte (px)
  React.useEffect(() => {
    const el = boiteRef.current; if (!el) return
    const ro = new ResizeObserver(() => setLarg(Math.floor(el.clientWidth)))
    ro.observe(el); setLarg(Math.floor(el.clientWidth))
    return () => ro.disconnect()
  }, [vue])
  const [adjust, setAdjust] = React.useState(false)
  const dragRef = React.useRef<{ eid: string; x0: number; y0: number; on: boolean; lock: 'v' | 'z' | 'both' | null; z0: number; c0: number | null } | null>(null)
  const cur = opts.find((o) => o.id === sel) ?? opts[0]
  // sélections rectangulaires (profondeur × valeur) et leur synthèse
  const [sels, setSels] = React.useState<Selection[]>([])
  const [draw, setDraw] = React.useState<{ a: [number, number]; b: [number, number] } | null>(null)
  const drawRef = React.useRef<{ a: [number, number]; b: [number, number] } | null>(null)
  const [byLayer, setByLayer] = React.useState(true)
  const [lab, setLab] = React.useState<'none' | 'val' | 'sd' | 'both' | 'z'>('val')
  const [extra, setExtra] = React.useState<string[]>([])
  const [merged, setMerged] = React.useState(true) // paramètres superposés dans un tableau unique
  React.useEffect(() => { setSels([]) }, [cur?.id])
  // clic sur un point ou sa valeur : statut de l'essai (retenu, à revoir, écarté)
  const [menu, setMenu] = React.useState<{ x: number; y: number; eid: string; pid: string; pl: string } | null>(null)
  // essais écartés ou à revoir du paramètre affiché : absents des mesures, montrés à part (en creux) pour pouvoir les retenir de nouveau ;
  // pas pour les essais en continu (paramètres de forage…), dont le statut vaut pour tout l'enregistrement
  const horsDe = React.useCallback((o: NonNullable<typeof cur>) => {
    if (CAT[o.test]?.profile) return []
    const ids = new Set(list.map((s) => s.id))
    // même chemin que les mesures retenues : lignes de l'essai, puis valeur du paramètre (pv), pour tous les paramètres (EM, Pl*, Pf…)
    return depOf(project).essais.filter((e) => ids.has(e.sd) && e.key === o.test && (e.statut !== 'retenu' || (Array.isArray(e.exclP) && e.exclP.includes(o.param.id)))).flatMap((e) => {
      const sd = list.find((q) => q.id === e.sd)!
      return rowsFor(project, e).flatMap((r) => { const v = pv(o.test, o.param, r, { proj: project, sd }); return typeof v === 'number' && Number.isFinite(v) ? [{ eid: e.id, sd: e.sd, z: typeof r.z === 'number' ? r.z : e.z, v, st: e.statut === 'retenu' ? 'param' : e.statut, mo: motifDe(e, e.statut === 'retenu' ? o.param.id : undefined) }] : [] }).slice(0, 1)
    })
  }, [project, list])
  const hors = React.useMemo(() => (cur ? horsDe(cur) : []), [cur, horsDe])

  const C = cur ? CAT[cur.test] : null
  const canAdjust = !!cur && !!C && !C.profile && C.sorties.some((q) => q.k === cur.param.id)
  const editing = adjust && canAdjust
  const series = React.useMemo(() => {
    if (!cur) return []
    if (editing) {
      const es = depOf(project).essais
      return list.map((s, i) => ({ s, i, pts: es.filter((e) => e.sd === s.id && e.key === cur.test && e.statut !== 'ecarte').map((e) => { const v = computeEssai(project, e).out[cur.param.id]; return typeof v === 'number' ? { z: e.z, v, eid: e.id, adj: e.ovr?.[cur.param.id] != null } : null }).filter(Boolean).sort((a, b) => a!.z - b!.z) as { z: number; v: number; eid: string; adj: boolean }[] })).filter((x) => x.pts.length)
    }
    return list.map((s, i) => ({ s, pts: pointsOf(project, s, cur, 0.25) as { z: number; v: number; eid?: string; adj?: boolean }[], i })).filter((x) => x.pts.length)
  }, [project, list, cur, editing])
  const on = (id: string) => (pick ? pick.includes(id) : true)
  const shown = series.filter((x) => on(x.s.id))
  /** essai ponctuel (même sondage, même type, à ±5 cm) qui a donné un point tracé ; aucun pour un essai en continu */
  const essaiAt = (test: string, sdId: string, z: number) => {
    if (CAT[test]?.profile) return null
    let best: string | null = null, dmin = 0.051
    depOf(project).essais.forEach((e) => { const d = Math.abs(e.z - z); if (e.sd === sdId && e.key === test && d < dmin) { dmin = d; best = e.id } })
    return best
  }
  // mesures pressiométriques saisies directement dans le sondage (sans essai brut) : cliquables, converties en essais au premier clic
  const sansEssai = (test: string, sdId: string) => CONVERTIBLES.has(test) && !essaisSous(project, sdId, test).length && !!list.find((q) => q.id === sdId)?.data[test]?.length
  const cliquable = (test: string, sdId: string, z: number) => !!essaiAt(test, sdId, z) || sansEssai(test, sdId)
  const ouvrirPt = (ev: React.MouseEvent, test: string, sdId: string, z: number, o: NonNullable<typeof cur>) => {
    let eid: string | null = essaiAt(test, sdId, z)
    if (!eid && sansEssai(test, sdId)) {
      ev.stopPropagation()
      const nom = list.find((q) => q.id === sdId)?.name ?? ''
      const n = rawActions.convertirMesures(sdId, test)
      let dmin = 0.051
      depOf(useProject.getState().project).essais.forEach((e) => { const d = Math.abs(e.z - z); if (e.sd === sdId && e.key === test && d < dmin) { dmin = d; eid = e.id } })
      if (n) toast.info(`${nom} : ${n} mesures converties en essais`, { description: 'Mesures saisies sans essai brut : elles deviennent des essais retenus, valeurs inchangées, pour pouvoir changer leur statut (Ctrl+Z pour annuler).' })
    }
    ouvrir(ev, eid, o)
  }
  const ouvrir = (ev: React.MouseEvent, eid: string | null, o: NonNullable<typeof cur>) => { if (!eid) return; ev.stopPropagation(); setMenu({ x: ev.clientX, y: ev.clientY, eid, pid: o.param.id, pl: o.param.l }) }
  const horsV = hors.filter((h) => on(h.sd))
  const HCOL = { ecarte: '#6b7280', revoir: '#ea580c', param: '#7c3aed' } as Record<string, string> // gris : essai écarté, orange : à revoir, violet : ce paramètre seul écarté
  const HFOND = { ecarte: '#e5e7eb', revoir: '#fff7ed', param: '#f5f3ff' } as Record<string, string>
  const HTXT = { ecarte: 'essai écarté', revoir: 'à revoir', param: 'paramètre écarté' } as Record<string, string>
  const fg = useFigs(project.layers.map((l) => l.id), 1.8)
  if (!list.length || !cur) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<ChartSpline />} title="Pas de profil à tracer" description="Il faut un paramètre avec au moins 3 mesures dans les sondages affichés." /></div>

  const W = 760, H = 620, L = 54, R = 20, T = 28, B = 40
  const zmax = Math.max(2, Math.ceil(Math.max(...shown.map((x) => depthMax(x.s)), 1)))
  const vals = shown.flatMap((x) => x.pts.map((p) => p.v))
  const useLog = log && vals.every((v) => v > 0)
  /** échelle horizontale d'un jeu de valeurs : linéaire recadrée (pas « rond » 1, 2, 2,5, 5 × 10ⁿ pour ~6 graduations,
   *  origine à 0 si les valeurs en sont proches, marge à droite pour les étiquettes) ou logarithmique par décades */
  const echelle = (vs: number[], lg: boolean) => {
    if (lg) {
      const lo = Math.pow(10, Math.floor(Math.log10(Math.min(...vs, 1)))), hi = Math.pow(10, Math.ceil(Math.log10(Math.max(...vs, 1))))
      const xt = Array.from({ length: 6 }, (_, i) => Math.pow(10, Math.log10(lo) + (i / 5) * (Math.log10(hi) - Math.log10(lo))))
      return { lo, hi, xt, frac: (v: number) => (Math.log10(v) - Math.log10(lo)) / ((Math.log10(hi) - Math.log10(lo)) || 1), fmt: (v: number) => fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0) }
    }
    let lo = 0, hi = 1, st = 0.2
    if (vs.length) {
      const vmin = Math.min(...vs), vmax = Math.max(...vs)
      const a = vmin >= 0 && vmin <= 0.25 * vmax ? 0 : vmin
      const span = vmax - a || Math.abs(vmax) || 1
      const raw = span / 6, e = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / e
      st = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e
      lo = Math.floor(a / st + 1e-9) * st
      hi = Math.ceil(vmax / st - 1e-9) * st
      if (hi - vmax < 0.05 * (hi - lo) || hi <= lo) hi += st
    }
    const xt = Array.from({ length: Math.round((hi - lo) / st) + 1 }, (_, i) => Math.round((lo + i * st) / st) * st)
    const dec = st >= 1 ? 0 : st >= 0.1 ? (Math.abs(st * 10 - Math.round(st * 10)) < 1e-9 ? 1 : 2) : st >= 0.01 ? 2 : 3
    return { lo, hi, xt, frac: (v: number) => (v - lo) / (hi - lo || 1), fmt: (v: number) => fmtNum(v, dec) }
  }
  const sc = echelle(vals, useLog)
  const lo = sc.lo, hi = sc.hi
  const X = (v: number) => L + (((useLog ? Math.log10(v) - Math.log10(lo) : v - lo) / ((useLog ? Math.log10(hi) - Math.log10(lo) : hi - lo) || 1)) * (W - L - R))
  const Y = (z: number) => T + (z / zmax) * (H - T - B)
  const colOf = (x: (typeof series)[number]) => (byGroup && x.s.grp ? groupColor(project, x.s.grp) : PAL[x.i % PAL.length])
  const grps = groupsOf(project)
  const dashOf = (x: (typeof series)[number]) => (!byGroup && x.s.grp ? DASH[(grps.indexOf(x.s.grp) + 1) % DASH.length] || undefined : undefined)
  const act = foc ?? (pin && shown.some((x) => x.s.id === pin) ? pin : null)
  const dim = (x: (typeof series)[number]) => act !== null && x.s.id !== act
  const echant = (x: (typeof series)[number]) => x.pts.filter((_, k) => x.pts.length <= 40 || k % Math.ceil(x.pts.length / 14) === 0)
  const texte = (x: (typeof series)[number], p: { z: number; v: number }) => (lab === 'val' ? fmtV(p.v) : lab === 'sd' ? x.s.name : lab === 'z' ? `${fmtNum(p.z, 1)} m` : `${x.s.name} · ${fmtV(p.v)}`)
  /** sondage le plus proche d'un point du graphique (px), à moins de 10 px d'une courbe ou d'un point */
  const proche = (q: [number, number]) => {
    let best: string | null = null, dmin = 10
    shown.forEach((x) => {
      const P = x.pts.map((p) => [X(p.v), Y(p.z)] as [number, number])
      P.forEach(([px, py], k) => {
        let d = Math.hypot(q[0] - px, q[1] - py)
        if (k > 0) { const [ax, ay] = P[k - 1], vx = px - ax, vy = py - ay, L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, ((q[0] - ax) * vx + (q[1] - ay) * vy) / L2)) : 0; d = Math.min(d, Math.hypot(q[0] - ax - t * vx, q[1] - ay - t * vy)) }
        if (d < dmin) { dmin = d; best = x.s.id }
      })
    })
    return best
  }
  const toSvg = (ev: React.PointerEvent): [number, number] => { const sv = svgRef.current!; const pt = sv.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const q = pt.matrixTransform(sv.getScreenCTM()!.inverse()); return [Math.max(L, Math.min(W - R, q.x)), Math.max(T, Math.min(H - B, q.y))] }
  const Xinv = (px: number) => { const t = (px - L) / (W - L - R); return useLog ? Math.pow(10, Math.log10(lo) + t * (Math.log10(hi) - Math.log10(lo))) : lo + t * (hi - lo) }
  const Zinv = (py: number) => ((py - T) / (H - T - B)) * zmax
  const layerAt = (sd: (typeof list)[number], z: number) => { const st = [...sd.strata].sort((a, b) => a.top - b.top); const q = st.find((t) => z >= t.top - 1e-9 && z < t.base) ?? st.filter((t) => z >= t.top).pop(); return project.layers.find((l) => l.id === q?.layerId)?.name ?? '(hors couche)' }
  const ptsIn = (q: { z0: number; z1: number; v0: number; v1: number }) => shown.flatMap((x) => x.pts.filter((p) => p.z >= q.z0 && p.z <= q.z1 && p.v >= q.v0 && p.v <= q.v1).map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) })))
  const layerRows = (src: { s: (typeof list)[number]; pts: { z: number; v: number }[] }[] = shown) => {
    const all = src.flatMap((x) => x.pts.map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) })))
    const order = project.layers.map((l) => l.name)
    return [...new Set(all.map((p) => p.layer))].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999)).map((nm) => ({ key: 'L:' + nm, name: nm, col: project.layers.find((l) => l.name === nm)?.color ?? '#9ca3af', pts: all.filter((p) => p.layer === nm), layer: true }))
  }
  const fmtV = (v: number) => fmtNum(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2)
  // familles d'essais : un type d'essai (Pressiomètre, Paramètres de forage…) ou tout le laboratoire ; choisir une famille affiche tous ses paramètres côte à côte
  const familles = React.useMemo(() => {
    const F: { id: string; label: string; ids: string[] }[] = []
    for (const o of opts) { const t = CATALOG.find((c) => c.key === o.test); const lab = t?.tab === 'labo'; const id = 'f:' + o.test; let f = F.find((q) => q.id === id); if (!f) F.push(f = { id, label: lab ? `${t?.label ?? o.test} (laboratoire)` : (t?.label ?? o.test), ids: [] }); f.ids.push(o.id) }
    const labo = opts.filter((o) => CATALOG.find((c) => c.key === o.test)?.tab === 'labo').map((o) => o.id)
    if (labo.length && F.filter((f) => f.label.endsWith('(laboratoire)')).length > 1) F.push({ id: 'f:lab', label: 'Tous les essais de laboratoire', ids: labo })
    return F
  }, [opts])
  // note « exclus de la synthèse » reprise dans les exports (copie Word/Excel, CSV) : sondage, profondeur, nature de l'exclusion, motif
  const noteExclus = (os: NonNullable<typeof cur>[]) => {
    const L = os.flatMap((o) => (o === cur ? hors : horsDe(o)).filter((h) => on(h.sd)).map((h) => ({ o, h })))
    if (!L.length) return [] as string[]
    const nat = (o: NonNullable<typeof cur>, st: string) => (st === 'param' ? `${o.param.l} écarté seul` : st === 'revoir' ? 'essai à revoir' : 'essai écarté')
    const vus = new Set<string>()
    const items = L.filter(({ o, h }) => { const k = h.eid + (h.st === 'param' ? o.id : ''); if (vus.has(k)) return false; vus.add(k); return true })
      .sort((a, b) => (list.findIndex((q) => q.id === a.h.sd) - list.findIndex((q) => q.id === b.h.sd)) || a.h.z - b.h.z)
      .map(({ o, h }) => `${list.find((q) => q.id === h.sd)?.name ?? ''} à ${fmtNum(h.z)} m : ${nat(o, h.st)}${h.mo ? ` (${h.mo})` : ' (motif non renseigné)'}`)
    return [`Exclus de la synthèse (${items.length}) : ${items.join(' ; ')}.`]
  }
  const choisirFamille = (fid: string) => { const f = familles.find((q) => q.id === fid); if (!f) return; setSel(f.ids[0]); setExtra(f.ids.slice(1)) }
  const extraOpts = extra.map((id) => opts.find((o) => o.id === id)).filter((o): o is NonNullable<typeof o> => !!o && o.id !== cur.id)
  const xt = sc.xt, fmtT = sc.fmt
  const zt = Array.from({ length: Math.floor(zmax / (zmax > 30 ? 5 : 2)) + 1 }, (_, i) => i * (zmax > 30 ? 5 : 2))

  /** Vue côte à côte : un petit profil par sondage (avec sa colonne de couches) ou par groupe, mêmes axes */
  const multiples = () => {
    // paramètres tracés : le paramètre choisi, puis ceux ajoutés plus bas (« + Ajouter un paramètre ») : une colonne chacun dans chaque panneau
    const defs = [{ o: cur, ser: shown, lg: useLog, hv: horsV }, ...extraOpts.map((o) => {
      const ser = shown.map((x) => ({ ...x, pts: pointsOf(project, x.s, o, 0.25) as { z: number; v: number }[] }))
      const vs = ser.flatMap((x) => x.pts.map((p) => p.v))
      return { o, ser, lg: log && !!o.param.log && vs.length > 0 && vs.every((v) => v > 0), hv: horsDe(o).filter((h) => on(h.sd)) }
    })]
    const nd = defs.length
    const scD = defs.map((d, j) => (j === 0 ? sc : echelle(d.ser.flatMap((x) => x.pts.map((p) => p.v)), d.lg)))
    const lbl = (o: (typeof defs)[number]['o']) => `${o.param.l}${o.unit ? ` (${o.unit})` : ''}`
    const panels = vue === 'sd'
      ? shown.map((x) => ({ key: x.s.id, titre: x.s.name, sous: x.s.grp ?? '', xs: [x] }))
      : [...new Set(shown.map((x) => x.s.grp ?? ''))].sort((a, b) => (a ? (b ? a.localeCompare(b, 'fr', { numeric: true }) : -1) : 1)).map((g) => { const xs = shown.filter((x) => (x.s.grp ?? '') === g); return { key: g || '__sans', titre: g || 'Sans groupe', sous: `${xs.length} sondage(s)`, xs } })
    if (!panels.length) return <p className="p-6 text-sm text-muted-foreground">Aucun sondage coché.</p>
    // autant de colonnes que la largeur le permet, lignes équilibrées, chaque panneau étiré à la largeur disponible ; plus large s'il porte plusieurs paramètres
    const dispo = Math.max(320, larg || 1000), minPW = (vue === 'sd' ? 150 : 240) * (1 + 0.75 * (nd - 1))
    const c0 = Math.min(panels.length, Math.max(1, Math.floor(dispo / minPW))), rows = Math.ceil(panels.length / c0), cols = Math.ceil(panels.length / rows)
    const PW = dispo / cols, PH = rows === 1 ? Math.max(360, Math.min(620, window.innerHeight - 330)) : 400, pl = 34, pr = 10, pt = nd > 1 ? 54 : 40, pb = 28, gap = 12
    const W2 = cols * PW, H2 = rows * PH
    return (
      <svg ref={svgRef} viewBox={`0 0 ${W2} ${H2}`} className="block h-auto w-full select-none" role="img" aria-label={`Profils de ${defs.map((d) => d.o.label).join(', ')}, côte à côte`}>
        {fg.defs}
        {panels.map((P, n) => {
          const ox = (n % cols) * PW, oy = Math.floor(n / cols) * PH, x0 = ox + pl, x1 = ox + PW - pr, y0 = oy + pt, y1 = oy + PH - pb
          const cw = (x1 - x0 - (nd - 1) * gap) / nd, Yp = (z: number) => y0 + (z / zmax) * (y1 - y0)
          const ids = new Set(P.xs.map((x) => x.s.id))
          return (
            <g key={P.key}>
              <text x={ox + pl} y={oy + 16} fontSize={13} fontWeight={700} fill="hsl(var(--foreground))">{P.titre}</text>
              <text x={ox + pl} y={oy + 30} fontSize={10} fill="hsl(var(--muted-foreground))">{P.sous}</text>
              {zt.map((z) => <text key={z} x={x0 - 4} y={Yp(z) + 3.5} textAnchor="end" fontSize={9.5} fill="hsl(var(--muted-foreground))">{z}</text>)}
              {defs.map((d, j) => {
                const cx0 = x0 + j * (cw + gap), cx1 = cx0 + cw
                const xs = d.ser.filter((x) => ids.has(x.s.id))
                const pv = parPanneau ? xs.flatMap((x) => x.pts.map((p) => p.v)) : []
                const ps = parPanneau ? echelle(pv, d.lg && pv.every((v) => v > 0)) : scD[j], pxt = ps.xt
                const Xp = (v: number) => cx0 + ps.frac(v) * (cx1 - cx0)
                const labs = lab === 'none' ? [] : placer(xs.flatMap((x) => echant(x).map((p) => ({ px: Xp(p.v), py: Yp(p.z), t: lab === 'sd' && vue === 'sd' ? fmtV(p.v) : texte(x, p), c: colOf(x), sd: x.s.id, z: p.z }))), xs.map((x) => x.pts.map((p) => [Xp(p.v), Yp(p.z)] as Pt)), [cx0 + 1, y0 + 1, cx1 - 1, y1 - 1], 9.5)
                return (
                  <g key={d.o.id}>
                    {nd > 1 && <text x={cx0} y={y0 - 6} fontSize={9.5} fontWeight={600} fill="hsl(var(--muted-foreground))">{lbl(d.o)}<title>{lbl(d.o)}</title></text>}
                    <rect x={cx0} y={y0} width={cx1 - cx0} height={y1 - y0} fill="none" stroke="hsl(var(--border))" />
                    {zt.map((z) => <line key={z} x1={cx0} x2={cx1} y1={Yp(z)} y2={Yp(z)} stroke="hsl(var(--border))" strokeOpacity={0.6} />)}
                    {pxt.map((v, i) => <line key={'gx' + i} x1={Xp(v)} x2={Xp(v)} y1={y0} y2={y1} stroke="hsl(var(--border))" strokeOpacity={0.6} strokeDasharray="2 3" />)}
                    {pxt.filter((_, i) => pxt.length <= Math.max(3, Math.floor((cx1 - cx0) / 34)) || i % 2 === 0 || i === pxt.length - 1).map((v, i, arr) => <text key={i} x={Xp(v)} y={y1 + 13} textAnchor={i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle'} fontSize={9.5} fill="hsl(var(--muted-foreground))">{ps.fmt(v)}</text>)}
                    {j === 0 && vue === 'sd' && P.xs[0].s.strata.filter((t) => t.base > t.top).map((t) => <rect key={t.id} x={cx0 + 1} y={Yp(t.top)} width={7} height={Math.max(0, Yp(Math.min(t.base, zmax)) - Yp(t.top))} fill={project.layers.find((l) => l.id === t.layerId)?.color ?? '#ccc'}><title>{project.layers.find((l) => l.id === t.layerId)?.name ?? ''}</title></rect>)}
                    {j === 0 && vue === 'sd' && P.xs[0].s.strata.filter((t) => t.base > t.top && fg.has(t.layerId)).map((t) => <rect key={'f' + t.id} x={cx0 + 1} y={Yp(t.top)} width={7} height={Math.max(0, Yp(Math.min(t.base, zmax)) - Yp(t.top))} fill={fg.fill(t.layerId)} pointerEvents="none" />)}
                    {xs.map((x) => <g key={x.s.id}>
                      {x.pts.length > 1 && <polyline fill="none" stroke={colOf(x)} strokeWidth={1.8} strokeDasharray={vue === 'grp' ? dashOf(x) : undefined} strokeLinejoin="round" points={x.pts.map((p) => `${Xp(p.v)},${Yp(p.z)}`).join(' ')} />}
                      {echant(x).map((p, k) => { const eid = cliquable(d.o.test, x.s.id, p.z); return <g key={k} style={eid ? { cursor: 'pointer' } : undefined} onClick={eid ? (ev) => ouvrirPt(ev, d.o.test, x.s.id, p.z, d.o) : undefined}><Mark k={x.i} x={Xp(p.v)} y={Yp(p.z)} col={colOf(x)} />{eid && <circle cx={Xp(p.v)} cy={Yp(p.z)} r={6} fill="transparent" />}</g> })}
                    </g>)}
                    {d.hv.filter((h) => ids.has(h.sd) && (!d.lg || h.v > 0)).map((h) => { const cx = Math.max(cx0, Math.min(cx1, Xp(h.v))), cy = Yp(h.z); return (
                      <g key={h.eid} style={{ cursor: 'pointer' }} onClick={(ev) => ouvrir(ev, h.eid, d.o)}>
                        <circle cx={cx} cy={cy} r={4} fill={HFOND[h.st]} stroke={HCOL[h.st]} strokeWidth={1.8} strokeDasharray={h.st === 'param' ? '2.5 1.5' : undefined} />
                        {lab !== 'none' && <text x={cx + 6} y={cy + 3.5} fontSize={9.5} fontWeight={600} fill={HCOL[h.st]} textDecoration={h.st !== 'revoir' ? 'line-through' : undefined} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">{fmtV(h.v)}</text>}
                        <title>{`${HTXT[h.st]}${h.mo ? ` (${h.mo})` : ''} · z=${fmtNum(h.z)} m · ${fmtV(h.v)} : cliquer pour changer le statut`}</title>
                      </g>) })}
                    {!xs.some((x) => x.pts.length) && <text x={(cx0 + cx1) / 2} y={(y0 + y1) / 2} textAnchor="middle" fontSize={10} fill="hsl(var(--muted-foreground))">aucune mesure</text>}
                    {labs.map((q, k) => { const eid = cliquable(d.o.test, q.sd, q.z); return <text key={'t' + k} x={q.x} y={q.y} textAnchor="start" fontSize={9.5} fontWeight={600} fill={q.c} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke" style={eid ? { cursor: 'pointer' } : undefined} onClick={eid ? (ev) => ouvrirPt(ev, d.o.test, q.sd, q.z, d.o) : undefined}>{q.t}</text> })}
                  </g>
                )
              })}
            </g>
          )
        })}
        <text x={W2 / 2} y={H2 - 4} textAnchor="middle" fontSize={11} fill="hsl(var(--foreground))">{defs.map((d) => lbl(d.o)).join(' · ')} · profondeur (m/TN)</text>
      </svg>
    )
  }

  const exportSvg = () => {
    if (!svgRef.current) return
    const c = svgRef.current.cloneNode(true) as SVGSVGElement
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#ffffff'); c.insertBefore(bg, c.firstChild)
    download(resolveCssVars(new XMLSerializer().serializeToString(c)), `${slug(project.name)}_profils_${slug(cur.param.l)}_${stamp()}.svg`, 'image/svg+xml'); toast.success('Profils exportés (.svg)')
  }
  const exportCsv = () => {
    const lines = [['Sondage', 'Groupe', 'z (m)', `${cur.param.l}${cur.unit ? ` (${cur.unit})` : ''}`]]
    shown.forEach((x) => x.pts.forEach((p) => lines.push([x.s.name, x.s.grp ?? '', String(p.z).replace('.', ','), String(p.v).replace('.', ',')])))
    download('﻿' + lines.map((r) => r.join(';')).join('\r\n'), `${slug(project.name)}_profils_${slug(cur.param.l)}_${stamp()}.csv`, 'text/csv;charset=utf-8'); toast.success('Profils exportés (.csv)')
  }

  return (
    <div className="space-y-4 p-3">
      <PageHeader title="Profils en profondeur" description="Un même paramètre pour plusieurs sondages, superposés sur un axe de profondeur commun : repérez les écarts et les tendances entre sondages."
        actions={<><OuvrageSelect project={project} /><ProfilBouton /><Button variant="outline" onClick={exportCsv}><FileDown /> CSV</Button><Button variant="outline" onClick={exportSvg}><Download /> SVG</Button></>} />
      <ProfilEncart project={project} list={visibles} className="fixed bottom-12 right-4" />
      {menu && <StatutMenu menu={menu} close={() => setMenu(null)} />}
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Paramètre" className="w-80"><Select value={cur.id} onValueChange={setSel}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{opts.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}{o.unit ? ` (${o.unit})` : ''} · {o.n}</SelectItem>)}</SelectContent></Select></Field>
        <Field label="Vue" className="w-52"><Select value={vue} onValueChange={(v) => setVue(v as typeof vue)}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sup">Superposée</SelectItem><SelectItem value="sd">Côte à côte, par sondage</SelectItem><SelectItem value="grp">Côte à côte, par groupe</SelectItem></SelectContent></Select></Field>
        {vue !== 'sup' && (() => {
          const actifs = [cur.id, ...extra.filter((q) => q !== cur.id)]
          const fam = familles.find((f) => f.ids.length === actifs.length && f.ids.every((q) => actifs.includes(q)))
          return <Field label="Famille d’essais" className="w-60"><Select value={fam?.id ?? 'libre'} onValueChange={(v) => v !== 'libre' && choisirFamille(v)}><SelectTrigger className="h-9" title="Affiche d’un coup tous les paramètres de la famille, chacun dans sa colonne"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="libre">{fam ? 'Paramètres au choix' : `Au choix (${actifs.length} paramètre${actifs.length > 1 ? 's' : ''})`}</SelectItem>
            {familles.map((f) => <SelectItem key={f.id} value={f.id}>{f.label} · {f.ids.length} param.</SelectItem>)}
          </SelectContent></Select></Field>
        })()}
        <Field label="Étiquettes des points" className="w-48"><Select value={lab} onValueChange={(v) => setLab(v as typeof lab)}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Aucune</SelectItem><SelectItem value="val">Valeur</SelectItem><SelectItem value="sd">Nom du sondage</SelectItem><SelectItem value="both">Sondage et valeur</SelectItem><SelectItem value="z">Profondeur</SelectItem></SelectContent></Select></Field>
        {(() => {
          // réglages d'affichage secondaires, regroupés dans un menu ; le badge compte ceux qui s'écartent du réglage par défaut
          const actifs = [cur.param.log && log, canAdjust && adjust, vue !== 'sup' && parPanneau, byGroup, vue === 'sup' && env].filter(Boolean).length
          const opt = (on: boolean, set: (b: boolean) => void, l: string, t: string) => <label className="flex items-start justify-between gap-3 text-sm" title={t}><span><span className="block">{l}</span><span className="block text-xs text-muted-foreground">{t}</span></span><Switch className="mt-0.5 shrink-0" checked={on} onCheckedChange={set} /></label>
          return <Popover><PopoverTrigger asChild><Button variant="outline" size="sm" className="mb-1"><SlidersHorizontal /> Options d’affichage{actifs > 0 && <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 tabular-nums">{actifs}</Badge>}</Button></PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Options d’affichage</p>
              {cur.param.log && opt(log, setLog, 'Échelle logarithmique', 'Axe des valeurs en log (paramètres sur plusieurs ordres de grandeur)')}
              {opt(byGroup, setByGroup, 'Couleur par groupe', 'Sinon une couleur par sondage, le groupe en type de trait')}
              {vue === 'sup' && opt(env, setEnv, 'Enveloppe par couche', 'Bande min-max et moyenne des valeurs de chaque couche, en fond')}
              {vue !== 'sup' && opt(parPanneau, setParPanneau, 'Échelle par panneau', 'Chaque panneau recadré sur ses propres valeurs (sinon une échelle commune, pour comparer)')}
              {canAdjust && opt(adjust, setAdjust, 'Ajuster les points à la souris', 'Glisser un point : horizontalement pour la valeur, verticalement pour la profondeur de l’essai')}
              <Button size="xs" variant="ghost" className="w-full text-muted-foreground" onClick={() => { setLog(false); setByGroup(false); setEnv(false); setParPanneau(false); setAdjust(false); setLab('val') }}><RotateCcw /> Réinitialiser l’affichage</Button>
            </PopoverContent></Popover>
        })()}
        {!liste && <Button variant="outline" size="sm" className="mb-1 ml-auto" onClick={() => setListe(true)} title="Afficher la liste des sondages"><PanelRightOpen /> Sondages ({shown.length}/{series.length})</Button>}
      </div>
      <div className={cn('grid items-start gap-4', liste && 'lg:grid-cols-[minmax(0,1fr)_240px]')}>
        <Card className="overflow-auto p-2 scroll-thin">
          {vue !== 'sup' ? <div ref={boiteRef}>{multiples()}</div> : <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="mx-auto h-auto max-h-[calc(100vh-17rem)] w-full select-none" style={{ touchAction: 'none' }} role="img" aria-label={`Profils de ${cur.label}`}>
            {zt.map((z) => <g key={z}><line x1={L} x2={W - R} y1={Y(z)} y2={Y(z)} stroke="hsl(var(--border))" /><text x={L - 6} y={Y(z) + 3.5} textAnchor="end" fontSize={11} fill="hsl(var(--muted-foreground))">{z}</text></g>)}
            {xt.map((v, i) => <g key={i}><line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke="hsl(var(--border))" strokeDasharray="2 3" /><text x={X(v)} y={H - B + 15} textAnchor="middle" fontSize={11} fill="hsl(var(--muted-foreground))">{fmtT(v)}</text></g>)}
            <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="none" stroke="hsl(var(--border))" />
            <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={12} fill="hsl(var(--foreground))">{cur.param.l}{cur.unit ? ` (${cur.unit})` : ''}</text>
            <text transform={`translate(13 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fill="hsl(var(--foreground))">Profondeur (m/TN)</text>
            {env && layerRows().map((r) => {
              const zs = r.pts.map((p) => p.z), vs = r.pts.map((p) => p.v); if (!vs.length) return null
              const m = vs.reduce((a, b) => a + b, 0) / vs.length, z0 = Math.min(...zs), z1 = Math.max(...zs), x0 = X(Math.min(...vs)), x1 = X(Math.max(...vs)), h = Math.max(Y(z1) - Y(z0), 6)
              return <g key={r.key} pointerEvents="none"><rect x={x0} y={Y(z0) - (h === 6 ? 3 : 0)} width={Math.max(x1 - x0, 2)} height={h} fill={r.col} fillOpacity={0.22} stroke={r.col} strokeOpacity={0.7} rx={2} />
                <line x1={X(m)} x2={X(m)} y1={Y(z0) - (h === 6 ? 3 : 0)} y2={Y(z0) - (h === 6 ? 3 : 0) + h} stroke="#334155" strokeWidth={2} strokeDasharray="5 3" />
                <text x={x1 + 5} y={Y(z0) + 10} fontSize={10} fill="#334155" stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">{`${r.name} · moy. ${fmtV(m)}`}</text></g>
            })}
            {[...shown.filter((x) => x.s.id !== act), ...shown.filter((x) => x.s.id === act)].map((x) => {
              const c = dim(x) ? GRIS : colOf(x), on2 = x.s.id === act
              return (
              <g key={x.s.id} opacity={act ? (dim(x) ? (env ? 0.35 : 0.5) : 1) : env ? 0.4 : 1}>
                {x.pts.length > 1 && <polyline fill="none" stroke={c} strokeWidth={on2 ? 2.8 : 1.5} strokeOpacity={0.9} strokeDasharray={dashOf(x)} strokeLinejoin="round" points={x.pts.map((p) => `${X(p.v)},${Y(p.z)}`).join(' ')} />}
                {!editing && echant(x).map((p, k) => <Mark key={'m' + k} k={x.i} x={X(p.v)} y={Y(p.z)} col={c} />)}
                {editing && x.pts.length <= 40 && x.pts.map((p, k) => <circle key={k} cx={X(p.v)} cy={Y(p.z)} r={editing ? 5 : 3.2} fill={p.adj ? '#fff' : colOf(x)} stroke={p.adj ? colOf(x) : 'hsl(var(--background))'} strokeWidth={p.adj ? 2.2 : 1} style={editing && p.eid ? { cursor: 'move', touchAction: 'none' } : undefined}
                  onPointerDown={editing && p.eid ? (ev) => { ev.preventDefault(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); const e0 = depOf(project).essais.find((q) => q.id === p.eid)!; dragRef.current = { eid: p.eid!, x0: ev.clientX, y0: ev.clientY, on: false, lock: null, z0: e0.z, c0: p.v } } : undefined}
                  onPointerMove={editing ? (ev) => { const d = dragRef.current; if (!d || !svgRef.current) return; const dx = Math.abs(ev.clientX - d.x0), dy = Math.abs(ev.clientY - d.y0); if (!d.on && dx + dy < 8) return; d.on = true; if (!d.lock) d.lock = dx > dy * 1.4 ? 'v' : dy > dx * 1.4 ? 'z' : 'both'
                    const r = svgRef.current.getBoundingClientRect(), px = ((ev.clientX - r.left) * W) / r.width, py = ((ev.clientY - r.top) * H) / r.height
                    const val = lo + ((px - L) / (W - L - R)) * (hi - lo), z = ((py - T) / (H - T - B)) * zmax
                    rawActions.patch(d.eid, (e) => { if (d.lock !== 'v') e.z = Math.max(0, Math.round(z * 20) / 20); if (d.lock !== 'z') { const dec = cur.param.d === 'sci' ? 4 : (cur.param.d as number) + 1; e.ovr = { ...(e.ovr ?? {}), [cur.param.id]: Math.max(0, +val.toFixed(dec)) } } }, 'lazy') } : undefined}
                  onPointerUp={editing ? () => { const d = dragRef.current; dragRef.current = null; if (d?.on) toast.success('Essai ajusté', { description: 'Valeur ajustée à la main : rétablissez le calcul depuis la fiche de l’essai.' }) } : undefined}><title>{`${x.s.name} · z=${fmtNum(p.z)} m · ${fmtNum(p.v, 2)} ${cur.unit}${p.adj ? ' (ajustée)' : ''}`}</title></circle>)}
              </g>
            )})}
            {act && (() => { const x = shown.find((q) => q.s.id === act)!; return <text x={W - R - 6} y={T + 16} textAnchor="end" fontSize={13} fontWeight={700} fill={colOf(x)} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke" pointerEvents="none">{x.s.name}{x.s.grp ? ` · ${x.s.grp}` : ''}{pin === act ? ' (épinglé)' : ''}</text> })()}
            {/* sélections */}
            {!editing && <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" style={{ cursor: 'crosshair' }}
              onPointerDown={(ev) => { ev.preventDefault(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); const q = toSvg(ev); drawRef.current = { a: q, b: q }; setDraw(drawRef.current) }}
              onPointerMove={(ev) => { if (drawRef.current) { drawRef.current = { a: drawRef.current.a, b: toSvg(ev) }; setDraw(drawRef.current) } else { const id = proche(toSvg(ev)); if (id !== foc) setFoc(id) } }}
              onPointerLeave={() => { if (!drawRef.current) setFoc(null) }}
              onPointerCancel={() => { drawRef.current = null; setDraw(null) }}
              onPointerUp={(ev) => { const dr = drawRef.current; drawRef.current = null; setDraw(null); if (!dr) return; const [ax, ay] = dr.a, [bx, by] = toSvg(ev); if (Math.abs(ax - bx) < 6 && Math.abs(ay - by) < 6) { const id = proche([bx, by]); setPin(id && id !== pin ? id : null); return } if (Math.abs(ax - bx) < 6 || Math.abs(ay - by) < 6) return
                const v0 = Xinv(Math.min(ax, bx)), v1 = Xinv(Math.max(ax, bx)), z0 = Zinv(Math.min(ay, by)), z1 = Zinv(Math.max(ay, by))
                const pts = ptsIn({ z0, z1, v0, v1 }); if (!pts.length) { toast.info('Aucun point dans la sélection'); return }
                const nb = new Map<string, number>(); pts.forEach((p) => nb.set(p.layer, (nb.get(p.layer) ?? 0) + 1))
                const dom = [...nb.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
                setSels((S) => { const used = new Set(S.map((q) => q.name)); let nm = dom || `Sélection ${S.length + 1}`; if (used.has(nm)) nm = `${nm} (${S.length + 1})`; return [...S, { id: Math.random().toString(36).slice(2, 8), name: nm, z0, z1, v0, v1, col: SELCOL[S.length % SELCOL.length] }] }) }} />}
            {lab !== 'none' && (act || !env) && placer(
              (act ? shown.filter((x) => x.s.id === act) : shown).flatMap((x) => echant(x).map((p) => ({ px: X(p.v), py: Y(p.z), t: texte(x, p), c: colOf(x), sd: x.s.id, z: p.z }))),
              shown.map((x) => x.pts.map((p) => [X(p.v), Y(p.z)] as Pt)), [L + 1, T + 1, W - R - 1, H - B - 1], act ? 11.5 : 10.5,
            ).map((q, k) => <text key={'t' + k} x={q.x} y={q.y} textAnchor="start" fontSize={act ? 11.5 : 10.5} fontWeight={600} fill={q.c} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke" {...(editing || CAT[cur.test]?.profile ? { pointerEvents: 'none' } : { style: { cursor: 'pointer' }, onPointerDown: (ev: React.PointerEvent) => ev.stopPropagation(), onClick: (ev: React.MouseEvent) => ouvrirPt(ev, cur.test, q.sd, q.z, cur) })}>{q.t}</text>)}
            {/* points cliquables : statut de l'essai */}
            {!editing && !CAT[cur.test]?.profile && shown.flatMap((x) => echant(x).map((p, k) => <circle key={'h' + x.s.id + k} cx={X(p.v)} cy={Y(p.z)} r={6} fill="transparent" style={{ cursor: 'pointer' }} onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => ouvrirPt(ev, cur.test, x.s.id, p.z, cur)}><title>{`${x.s.name} · z=${fmtNum(p.z)} m · ${fmtV(p.v)} : cliquer pour retenir, mettre à revoir ou écarter l’essai`}</title></circle>))}
            {!editing && horsV.filter((h) => !useLog || h.v > 0).map((h) => { const cx = Math.max(L, Math.min(W - R, X(h.v))), cy = Y(h.z); return (
              <g key={h.eid} style={{ cursor: 'pointer' }} onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => ouvrir(ev, h.eid, cur)}>
                <circle cx={cx} cy={cy} r={4.2} fill={HFOND[h.st]} stroke={HCOL[h.st]} strokeWidth={1.8} strokeDasharray={h.st === 'param' ? '2.5 1.5' : undefined} />
                {lab !== 'none' && <text x={cx + 7} y={cy + 3.5} fontSize={10.5} fontWeight={600} fill={HCOL[h.st]} textDecoration={h.st !== 'revoir' ? 'line-through' : undefined} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">{fmtV(h.v)}</text>}
                <title>{`${list.find((s2) => s2.id === h.sd)?.name ?? ''} · z=${fmtNum(h.z)} m · ${fmtV(h.v)} · ${HTXT[h.st]}${h.mo ? ` (${h.mo})` : ''} : cliquer pour changer le statut`}</title>
              </g>) })}
            {sels.map((q) => <g key={q.id} pointerEvents="none"><rect x={X(q.v0)} y={Y(q.z0)} width={X(q.v1) - X(q.v0)} height={Y(q.z1) - Y(q.z0)} fill={q.col} fillOpacity={0.1} stroke={q.col} strokeWidth={1.5} strokeDasharray="5 3" /><text x={X(q.v0) + 4} y={Y(q.z0) + 13} fontSize={11} fontWeight={600} fill={q.col}>{q.name}</text></g>)}
            {sels.flatMap((q) => ptsIn(q).map((p, k) => <circle key={q.id + k} cx={X(p.v)} cy={Y(p.z)} r={4.2} fill="none" stroke={q.col} strokeWidth={1.6} pointerEvents="none" />))}
            {draw && <rect x={Math.min(draw.a[0], draw.b[0])} y={Math.min(draw.a[1], draw.b[1])} width={Math.abs(draw.a[0] - draw.b[0])} height={Math.abs(draw.a[1] - draw.b[1])} fill="hsl(var(--primary))" fillOpacity={0.08} stroke="hsl(var(--primary))" strokeDasharray="4 3" pointerEvents="none" />}
          </svg>}
          {!editing && vue === 'sup' && <p className="px-2 pb-1 text-xs text-muted-foreground">Cliquez sur un point ou sa valeur pour retenir, mettre à revoir ou écarter l’essai{horsV.length ? ` (${horsV.length} non retenu(s), en creux)` : ''}. Survolez une courbe (ou un nom de la liste) pour la mettre en avant, cliquez à côté d’un point pour l’épingler{pin ? ' (re-cliquez à côté pour libérer)' : ''}. Tracez un rectangle pour sélectionner des points : la synthèse s’affiche sous le graphique.</p>}
        </Card>
        {liste && <Card className="p-3">
          <div className="mb-2 flex items-center justify-between gap-1"><span className="text-xs font-medium text-muted-foreground">Sondages ({shown.length}/{series.length})</span>
            <span className="flex items-center gap-0.5"><Button variant="ghost" size="xs" onClick={() => setPick(null)}>Tout</Button><Button variant="ghost" size="xs" onClick={() => setPick([])}>Aucun</Button>
              <Button variant="ghost" size="xs" className="px-1.5" onClick={() => setListe(false)} title="Masquer la liste (le graphique prend toute la largeur)" aria-label="Masquer la liste des sondages"><PanelRightClose /></Button></span></div>
          <div className="max-h-[540px] space-y-0.5 overflow-y-auto scroll-thin">
            {series.map((x) => <label key={x.s.id} onMouseEnter={() => setFoc(x.s.id)} onMouseLeave={() => setFoc(null)} className={cn('flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent', act === x.s.id && 'bg-accent font-medium')}><Checkbox checked={on(x.s.id)} onCheckedChange={(c) => setPick((p) => { const base = p ?? series.map((q) => q.s.id); return c ? [...new Set([...base, x.s.id])] : base.filter((id) => id !== x.s.id) })} /><svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true"><Mark k={x.i} x={0} y={0} col={colOf(x)} /></svg>{x.s.name}{x.s.grp && <span className="truncate text-[11px] text-muted-foreground">{x.s.grp}</span>}<span className="ml-auto text-xs text-muted-foreground">{x.pts.length}</span></label>)}
          </div>
        </Card>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Superposer la synthèse d’autres paramètres</span>
        <Select value="" onValueChange={(v) => v && setExtra((E) => [...E.filter((q) => q !== v), v])}>
          <SelectTrigger className="h-8 w-72" aria-label="Ajouter un paramètre à la synthèse"><SelectValue placeholder="+ Ajouter un paramètre…" /></SelectTrigger>
          <SelectContent>{opts.filter((o) => o.id !== cur.id && !extra.includes(o.id)).map((o) => <SelectItem key={o.id} value={o.id}>{o.label}{o.unit ? ` (${o.unit})` : ''} · {o.n}</SelectItem>)}</SelectContent>
        </Select>
        {extraOpts.length > 0 && <label className="flex items-center gap-2 text-xs"><Switch checked={merged} onCheckedChange={setMerged} /> Tableau unique</label>}
        {extraOpts.length > 0 && <Button size="xs" variant="ghost" onClick={() => setExtra([])}>Tout retirer</Button>}
        {!extraOpts.length && <span className="text-xs text-muted-foreground">Les sélections tracées s’appliquent aux autres paramètres sur la même tranche de profondeur.</span>}
      </div>
      {(() => {
        // exclus de la synthèse, comptés par paramètre (essai écarté, à revoir, ou ce paramètre seul écarté) ; un clic rouvre le menu de statut
        const grp = [cur, ...extraOpts].map((o) => ({ o, xs: (o === cur ? hors : horsDe(o)).filter((h) => on(h.sd)).sort((a, b) => (list.findIndex((q) => q.id === a.sd) - list.findIndex((q) => q.id === b.sd)) || a.z - b.z) })).filter((g) => g.xs.length)
        if (!grp.length) return null
        return (
          <div className="space-y-1.5 rounded-xl border border-dashed bg-card px-3 py-2 text-xs" role="note" aria-label="Exclus de la synthèse">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground"><span className="font-medium text-foreground">Exclus de la synthèse</span>
              {(['ecarte', 'revoir', 'param'] as const).map((st) => <span key={st} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border-[1.5px]" style={{ borderColor: HCOL[st], background: HFOND[st] }} />{HTXT[st]}</span>)}
              <span>· cliquez une pastille pour changer le statut</span></div>
            {grp.map(({ o, xs }) => (
              <div key={o.id} className="flex flex-wrap items-center gap-1.5">
                <span className="w-24 shrink-0 font-semibold">{o.param.l} <span className="font-normal text-muted-foreground">({xs.length})</span></span>
                {xs.map((h) => <button key={h.eid} type="button" onClick={(ev) => ouvrir(ev, h.eid, o)} title={`${HTXT[h.st]}${h.mo ? ` : ${h.mo}` : ' : motif non renseigné'}`} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 hover:bg-accent" style={{ borderColor: HCOL[h.st], color: HCOL[h.st], background: HFOND[h.st] }}>
                  <span className={h.st !== 'revoir' ? 'line-through' : undefined}>{list.find((q) => q.id === h.sd)?.name} · {fmtNum(h.z)} m</span>
                  {h.mo ? <span className="max-w-[12rem] truncate opacity-80">· {h.mo}</span> : <span className="opacity-60">· sans motif</span>}
                </button>)}
              </div>
            ))}
          </div>
        )
      })()}
      {!(extraOpts.length > 0 && merged) && <SynthCard notes={noteExclus([cur])} unit={cur.unit} label={cur.param.l} tp={[cur.test, cur.param.id]} rows={[
        ...sels.map((q) => ({ key: q.id, name: q.name, col: q.col, pts: ptsIn(q), onRename: (v: string) => setSels((S) => S.map((x) => (x.id === q.id ? { ...x, name: v } : x))), onDel: () => setSels((S) => S.filter((x) => x.id !== q.id)) })),
        ...(byLayer ? layerRows() : []),
      ]} byLayer={byLayer} setByLayer={setByLayer} clear={sels.length ? () => setSels([]) : undefined} file={`${slug(project.name)}_synthese_${slug(cur.param.l)}_${stamp()}`} />}
      {extraOpts.length > 0 && merged && (() => {
        const defs = [{ o: cur, key: cur.id, pts: (q: Selection) => ptsIn(q), lay: layerRows() }, ...extraOpts.map((o) => {
          const src = list.filter((s) => on(s.id)).map((s) => ({ s, pts: pointsOf(project, s, o, 0.25) as { z: number; v: number }[] })).filter((x) => x.pts.length)
          return { o, key: o.id, pts: (q: Selection) => src.flatMap((x) => x.pts.filter((p) => p.z >= q.z0 && p.z <= q.z1).map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) }))), lay: layerRows(src) }
        })]
        const pl = (o: (typeof defs)[number]['o']) => `${o.param.l}${o.unit ? ` (${o.unit})` : ''}`
        const rows: SynthRow[] = []
        sels.forEach((q) => defs.forEach((d, i) => rows.push({ key: q.id + d.key, name: q.name, param: pl(d.o), tp: [d.o.test, d.o.param.id], col: q.col, pts: d.pts(q), ...(i === 0 ? { onRename: (v: string) => setSels((S) => S.map((x) => (x.id === q.id ? { ...x, name: v } : x))), onDel: () => setSels((S) => S.filter((x) => x.id !== q.id)) } : {}) })))
        if (byLayer) {
          const order = project.layers.map((l) => l.name)
          const names = [...new Set(defs.flatMap((d) => d.lay.map((r) => r.name)))].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999))
          names.forEach((nm) => defs.forEach((d) => { const r = d.lay.find((x) => x.name === nm); rows.push({ key: 'L:' + nm + d.key, name: nm, param: pl(d.o), tp: [d.o.test, d.o.param.id], col: project.layers.find((l) => l.name === nm)?.color ?? '#9ca3af', pts: r?.pts ?? [], layer: true }) }))
        }
        return <SynthCard key="merged" notes={noteExclus([cur, ...extraOpts])} unit="" label={defs.map((d) => d.o.param.l).join(' · ')} rows={rows} byLayer={byLayer} setByLayer={setByLayer} clear={sels.length ? () => setSels([]) : undefined} file={`${slug(project.name)}_synthese_superposee_${stamp()}`} />
      })()}
      {!merged && extraOpts.map((o) => {
        const src = list.filter((s) => on(s.id)).map((s) => ({ s, pts: pointsOf(project, s, o, 0.25) as { z: number; v: number }[] })).filter((x) => x.pts.length)
        const inZ = (q: Selection) => src.flatMap((x) => x.pts.filter((p) => p.z >= q.z0 && p.z <= q.z1).map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) })))
        return <SynthCard key={o.id} notes={noteExclus([o])} unit={o.unit} label={o.param.l} tp={[o.test, o.param.id]} onRemove={() => setExtra((E) => E.filter((q) => q !== o.id))} rows={[
          ...sels.map((q) => ({ key: q.id, name: q.name, col: q.col, pts: inZ(q) })),
          ...(byLayer ? layerRows(src) : []),
        ]} byLayer={byLayer} setByLayer={setByLayer} file={`${slug(project.name)}_synthese_${slug(o.param.l)}_${stamp()}`} />
      })}
    </div>
  )
}

/* ---------- sélections et synthèse ---------- */
interface Selection { id: string; name: string; z0: number; z1: number; v0: number; v1: number; col: string }
const SELCOL = ['#dc2626', '#7c3aed', '#0891b2', '#ca8a04', '#db2777', '#16a34a', '#ea580c']
interface SynthRow { key: string; name: string; param?: string; tp?: [string, string]; col: string; pts: { sd: string; z: number; v: number; layer: string }[]; layer?: boolean; onRename?: (v: string) => void; onDel?: () => void }

function SynthCard({ rows: allRows, unit, label, tp: defTp, byLayer, setByLayer, clear, file, onRemove, notes = [] }: { notes?: string[]; rows: SynthRow[]; tp?: [string, string]; unit: string; label: string; byLayer: boolean; setByLayer: (v: boolean) => void; clear?: () => void; file: string; onRemove?: () => void }) {
  const ui = useUI()
  const hid = ui.pfHideCols
  const [rowOff, setRowOff] = React.useState<string[]>([])
  const rows = React.useMemo(() => allRows.filter((r) => !rowOff.includes(r.key)), [allRows, rowOff])
  const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !isFinite(v) ? '—' : fmtNum(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : d))
  const data = rows.map((r) => {
    const s = stats(r.pts.map((p) => p.v))
    const zs = r.pts.map((p) => p.z)
    const cnt = new Map<string, number>(); r.pts.forEach((p) => cnt.set(p.layer, (cnt.get(p.layer) ?? 0) + 1))
    const dom = r.layer ? r.name : [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    const tpr = r.tp ?? defTp
    const gd = tpr && s ? gdLire(tpr[0], tpr[1], r.pts.map((p) => p.v), dom) : null
    return { r, gd: gd ? gd.txt : '', s, cv: s && s.std !== null && s.mean ? (s.std / s.mean) * 100 : null, zr: zs.length ? `${fmtNum(Math.min(...zs), 1)} → ${fmtNum(Math.max(...zs), 1)}` : '—', nsd: new Set(r.pts.map((p) => p.sd)).size }
  })
  const withP = rows.some((r) => r.param)
  const hasGd = data.some((d) => d.gd)
  const ids = ['name', ...(withP ? ['param'] : []), 'sd', 'z', 'n', 'min', 'max', 'mean', 'std', 'cv', 'harm', 'geo', 'car', ...(hasGd ? ['gd'] : [])]
  const vis = ids.map((id) => id === 'name' || !hid.includes(id))
  const fullHead = ['Sélection / couche', ...(withP ? ['Paramètre'] : []), 'Sondages', 'Prof. (m)', 'Nb', 'Min', 'Max', 'Moy. arith.', 'Écart-type σ', 'Dispersion', 'Moy. harm.', 'Moy. géom.', 'Moy. − σ/2', ...(hasGd ? ['Guide ISO 22476'] : [])]
  const head = fullHead.filter((_, i) => vis[i])
  const menuCols: [string, string][] = ids.slice(1).map((id, i) => [id, fullHead[i + 1]])
  const cells = (d: (typeof data)[number]) => fullCells(d).filter((_, i) => vis[i])
  const fullCells = (d: (typeof data)[number]) => [d.r.name, ...(withP ? [d.r.param ?? ''] : []), String(d.nsd), d.zr, String(d.s?.n ?? 0), f(d.s?.min), f(d.s?.max), f(d.s?.mean), f(d.s?.std), d.cv === null ? '—' : `${fmtNum(d.cv, 0)} %`, f(d.s?.harm), f(d.s?.geo), d.s && d.s.std !== null ? f(d.s.mean - d.s.std / 2) : '—', ...(hasGd ? [d.gd || '—'] : [])]
  const copy = async () => {
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999">${t}</th>`, td = (t: string, i: number) => `<td style="padding:4px 8px;border:1px solid #999;text-align:${i < 3 + +withP ? 'left' : 'center'}">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${head.map(th).join('')}</tr>${data.map((d, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${cells(d).map(td).join('')}</tr>`).join('')}</table>${notes.map((n) => `<p style="font-family:Arial;font-size:9pt;margin:4px 0 0">${n.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('')}`
    const txt = [head, ...data.map(cells)].map((r) => r.join('\t')).join('\n') + notes.map((n) => '\n\n' + n).join('')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Tableau copié : collez-le dans Word ou Excel') }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Tableau copié (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  const csv = () => { download('﻿' + [head, ...data.map(cells), ...(notes.length ? [[''], ...notes.map((n) => [`"${n.replace(/"/g, '""')}"`])] : [])].map((r) => r.join(';')).join('\r\n'), file + '.csv', 'text/csv;charset=utf-8'); toast.success('Synthèse exportée (.csv)') }
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="mr-auto"><div className="flex items-center gap-2 text-sm font-semibold">Synthèse · {label}{unit ? ` (${unit})` : ''}<span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">format rapport</span></div><div className="text-xs text-muted-foreground">Une ligne par sélection tracée sur le graphique{byLayer ? ', puis une ligne par couche (tous les points affichés)' : ''}.</div></div>
        <label className="flex items-center gap-2 text-xs"><Switch checked={byLayer} onCheckedChange={setByLayer} /> Synthèse par couche</label>
        {clear && <Button size="sm" variant="ghost" onClick={clear}><Trash2 /> Effacer les sélections</Button>}
        <ColsTestsMenu cols={menuCols} hiddenCols={hid} onCols={(v) => ui.set({ pfHideCols: v })} tests={allRows.map((r) => [r.key, r.param ? `${r.name} · ${r.param}` : r.name] as [string, string])} offTests={rowOff} onTests={setRowOff} testsTitle="Sélections et couches prises en compte" />
        <Button size="sm" variant="outline" onClick={copy} disabled={!data.length}><Copy /> Copier le tableau</Button>
        <Button size="sm" variant="outline" onClick={csv} disabled={!data.length}><FileDown /> CSV</Button>
        {onRemove && <Button size="icon-sm" variant="ghost" aria-label={`Retirer la synthèse ${label}`} title="Retirer cette synthèse" onClick={onRemove}><X /></Button>}
      </div>
      {!data.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Tracez un rectangle sur le graphique pour créer une sélection, ou activez la synthèse par couche.</p> : (
        <div className="overflow-x-auto scroll-thin rounded-lg border">
          <table className="w-full text-sm">
            <thead><tr className="bg-[#3398a8] text-white">{fullHead.map((h, i) => vis[i] && <th key={h} className={cn('whitespace-nowrap px-2.5 py-2 text-xs font-semibold', i < 3 + +withP || (hasGd && i === fullHead.length - 1) ? 'text-left' : 'text-center')}>{h}</th>)}<th className="w-8" /></tr></thead>
            <tbody>
              {data.map((d, k) => (
                <tr key={d.r.key} className={cn(k % 2 ? 'bg-card' : 'bg-muted/60', d.r.layer && k > 0 && !data[k - 1].r.layer && 'border-t-2 border-foreground/20', withP && k > 0 && data[k - 1].r.name !== d.r.name && 'border-t border-foreground/20')}>
                  <td className="px-2.5 py-1.5"><span className={cn('flex items-center gap-2', withP && k > 0 && data[k - 1].r.name === d.r.name && 'opacity-0')}><span className={cn('h-2.5 w-2.5 shrink-0', d.r.layer ? 'rounded-sm' : 'rounded-full')} style={{ background: d.r.col }} />
                    {d.r.onRename ? <input className="w-36 rounded border border-transparent bg-transparent px-1 font-medium hover:border-input focus:border-input focus:outline-none" defaultValue={d.r.name} onBlur={(ev) => ev.target.value.trim() && d.r.onRename!(ev.target.value.trim())} aria-label="Nom de la sélection" /> : <b className="font-medium">{d.r.name}</b>}</span></td>
                  {fullCells(d).slice(1).map((c, i) => vis[i + 1] && <td key={i} className={cn('num whitespace-nowrap px-2.5 py-1.5', i < 2 + +withP ? 'text-left text-muted-foreground' : hasGd && i === fullHead.length - 2 ? 'text-left text-xs font-medium' : 'text-center')}>{c}</td>)}
                  <td className="px-1">{d.r.onDel && <Button variant="ghost" size="icon-sm" aria-label="Supprimer la sélection" onClick={d.r.onDel}><X /></Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{hasGd && 'Guide ISO 22476 : classe de la valeur (10e–90e centile des points, ou min–max s’il y en a peu) d’après la grille du terrain, choisie selon la couche. '}Dispersion = σ / moyenne. Usage courant au pressiomètre : E<sub>M</sub> en moyenne harmonique, p<sub>LM</sub>* en moyenne géométrique, valeur caractéristique prudente ≈ moyenne − σ/2.</p>
      {notes.map((n, k) => <p key={k} className="mt-1 text-xs text-muted-foreground" title="Reprise sous le tableau copié et dans le CSV">{n}</p>)}
    </Card>
  )
}

/** Symbole d'une série (cercle, carré, triangle, losange…) : les sondages se distinguent aussi sans la couleur */
function Mark({ k, x, y, col }: { k: number; x: number; y: number; col: string }) {
  const r = 3.6, f = { fill: col, stroke: 'hsl(var(--background))', strokeWidth: 0.8 }
  switch (k % 5) {
    case 1: return <rect x={x - r} y={y - r} width={2 * r} height={2 * r} {...f} />
    case 2: return <path d={`M${x} ${y - r - 0.6}L${x + r + 0.4} ${y + r}L${x - r - 0.4} ${y + r}Z`} {...f} />
    case 3: return <path d={`M${x} ${y - r - 0.8}L${x + r + 0.8} ${y}L${x} ${y + r + 0.8}L${x - r - 0.8} ${y}Z`} {...f} />
    case 4: return <path d={`M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`} stroke={col} strokeWidth={2} />
    default: return <circle cx={x} cy={y} r={r} {...f} />
  }
}

/** Menu de statut d'un essai, ouvert au clic sur un point ou sa valeur (annulable par Ctrl+Z) */
function StatutMenu({ menu, close }: { menu: { x: number; y: number; eid: string; pid: string; pl: string }; close: () => void }) {
  const project = useProject((st) => st.project)
  const ref = React.useRef<HTMLDivElement>(null)
  const fermer = React.useRef(close); fermer.current = close
  // second écran : choix du motif avant d'écarter / mettre à revoir (essai entier, ou ce paramètre seulement)
  const [choix, setChoix] = React.useState<null | { st: Statut | 'param' }>(null)
  const [txt, setTxt] = React.useState('')
  React.useEffect(() => {
    const down = (ev: PointerEvent) => { if (!ref.current?.contains(ev.target as Node)) fermer.current() }
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') fermer.current() }
    const id = setTimeout(() => window.addEventListener('pointerdown', down, true))
    window.addEventListener('keydown', key)
    return () => { clearTimeout(id); window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key) }
  }, [])
  const e = depOf(project).essais.find((q) => q.id === menu.eid)
  if (!e) return null
  const sd = project.sondages.find((s) => s.id === e.sd)
  const nom = `${sd?.name ?? 'Essai'} à ${fmtNum(e.z)} m`
  const OPTS: [Statut, string, string][] = [['retenu', 'Retenir', '#16a34a'], ['revoir', 'À revoir', '#ea580c'], ['ecarte', 'Écarter', '#9ca3af']]
  const exP: string[] = Array.isArray(e.exclP) ? e.exclP : [], pOff = exP.includes(menu.pid)
  const maintenant = () => new Date().toISOString()
  const retenir = () => {
    rawActions.patch(e.id, (d) => { d.statut = 'retenu'; delete d.motif; d.maj = maintenant() })
    toast.success(`${nom} : retenu`, { description: 'L’essai compte de nouveau dans les profils et les synthèses (Ctrl+Z pour annuler).' })
    close()
  }
  const rétablirP = () => {
    rawActions.patch(e.id, (d) => { d.exclP = (Array.isArray(d.exclP) ? d.exclP : []).filter((q: string) => q !== menu.pid); if (!d.exclP.length) delete d.exclP; if (d.motifP) { delete d.motifP[menu.pid]; if (!Object.keys(d.motifP).length) delete d.motifP } d.maj = maintenant() })
    toast.success(`${nom} : ${menu.pl} rétabli`, { description: `${menu.pl} compte de nouveau dans les profils et les synthèses (Ctrl+Z pour annuler).` })
    close()
  }
  const appliquer = (motif: string) => {
    const m = motif.trim()
    if (!choix) return
    if (choix.st === 'param') {
      rawActions.patch(e.id, (d) => { const L: string[] = Array.isArray(d.exclP) ? d.exclP : []; if (!L.includes(menu.pid)) d.exclP = [...L, menu.pid]; d.motifP = { ...(d.motifP ?? {}) }; if (m) d.motifP[menu.pid] = m; else delete d.motifP[menu.pid]; if (!Object.keys(d.motifP).length) delete d.motifP; d.maj = maintenant() })
      toast.success(`${nom} : ${menu.pl} écarté${m ? ` (${m})` : ''}`, { description: `Seul ${menu.pl} est retiré ; l’essai et ses autres paramètres restent retenus (Ctrl+Z pour annuler).` })
    } else {
      const st = choix.st
      rawActions.patch(e.id, (d) => { d.statut = st; if (m) d.motif = m; else delete d.motif; d.maj = maintenant() })
      toast.success(`${nom} : ${st === 'revoir' ? 'à revoir' : 'écarté'}${m ? ` (${m})` : ''}`, { description: 'L’essai ne compte plus dans les profils ni les synthèses ; il reste affiché en creux (Ctrl+Z pour annuler).' })
    }
    close()
  }
  const ouvrirChoix = (st: Statut | 'param') => { setTxt(st === 'param' ? e.motifP?.[menu.pid] ?? '' : e.statut === st ? e.motif ?? '' : ''); setChoix({ st }) }
  const item = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none'
  return (
    <div ref={ref} role="menu" aria-label="Statut de l’essai" className="fixed z-50 w-64 rounded-xl border bg-popover p-1.5 text-sm text-popover-foreground shadow-lg" style={{ left: Math.min(menu.x + 8, window.innerWidth - 264), top: Math.min(menu.y + 8, window.innerHeight - (choix ? 400 : 220)) }}>
      <div className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground"><span className="font-semibold text-foreground">{sd?.name}</span> · {CAT[e.key]?.short ?? CAT[e.key]?.label ?? e.key} à {fmtNum(e.z)} m</div>
      {choix ? (
        <div className="space-y-1.5 px-1 pb-1">
          <div className="px-1 text-xs font-medium">{choix.st === 'param' ? `Motif de l’écart de ${menu.pl}` : choix.st === 'revoir' ? 'Pourquoi le mettre à revoir ?' : 'Motif de l’écart'}</div>
          <div className="flex max-h-48 flex-col overflow-y-auto scroll-thin">
            {motifsPour(e.key).map((m) => <button key={m} type="button" role="menuitem" className={cn(item, 'py-1 text-[13px]', txt === m && 'bg-accent font-medium')} onClick={() => appliquer(m)}>{m}</button>)}
          </div>
          <form className="flex gap-1" onSubmit={(ev) => { ev.preventDefault(); appliquer(txt) }}>
            <input autoFocus value={txt} onChange={(ev) => setTxt(ev.target.value)} placeholder="Autre motif…" aria-label="Motif" className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-[13px] focus:outline-none focus:ring-1 focus:ring-ring" />
            <Button type="submit" size="sm" className="h-8">Valider</Button>
          </form>
          <div className="flex justify-between px-1 text-xs"><button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setChoix(null)}>← Retour</button><button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => appliquer('')}>Sans motif</button></div>
        </div>
      ) : <>
        {OPTS.map(([st, l, col]) => (
          <button key={st} type="button" role="menuitemradio" aria-checked={e.statut === st} className={cn(item, e.statut === st && 'font-semibold')} onClick={() => (st === 'retenu' ? (e.statut === 'retenu' ? close() : retenir()) : ouvrirChoix(st))}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: col }} />{l === 'Retenir' && e.statut === 'retenu' ? 'Retenu' : l === 'Écarter' && e.statut === 'ecarte' ? 'Écarté' : l}{e.statut === st && <Check className="ml-auto h-4 w-4" />}
          </button>
        ))}
        {e.statut !== 'retenu' && <button type="button" className="mx-2 mb-1 block text-left text-[11px] leading-snug text-muted-foreground hover:text-foreground" onClick={() => ouvrirChoix(e.statut)}>Motif : <span className="font-medium text-foreground">{e.motif || 'non renseigné'}</span> · modifier</button>}
        {e.statut === 'retenu' && <>
          <div className="my-1 border-t" />
          <button type="button" role="menuitemcheckbox" aria-checked={pOff} className={item} onClick={() => (pOff ? rétablirP() : ouvrirChoix('param'))}>
            <span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: '#7c3aed' }} />{pOff ? `Rétablir ${menu.pl}` : `Écarter ${menu.pl} seulement`}
          </button>
          {pOff && <button type="button" className="mx-2 mb-1 block text-left text-[11px] leading-snug text-muted-foreground hover:text-foreground" onClick={() => ouvrirChoix('param')}>Motif : <span className="font-medium text-foreground">{e.motifP?.[menu.pid] || 'non renseigné'}</span> · modifier</button>}
          {exP.length > 0 && <p className="px-2 pb-1 text-[11px] leading-snug text-muted-foreground">Paramètres écartés de cet essai : {exP.map((id) => { const l = paramsOf(e.key)?.find((q) => q.id === id)?.l ?? id; return e.motifP?.[id] ? `${l} (${e.motifP[id]})` : l }).join(', ')}</p>}
        </>}
      </>}
    </div>
  )
}
