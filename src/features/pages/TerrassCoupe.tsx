import * as React from 'react'
import { useFigs } from '@/lib/figures'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Card } from '@/components/ui/card'
import { depthMax, groupColor } from '@/core/calc'
import { ok } from '@/core/geocore'
import { ecarter } from '@/core/profil'
import { TALUS, type LigneTerrass } from '@/core/terrass'
import { angleTalus } from '@/core/talus'
import { elevationDe, hToit, libelleElev } from '@/core/elevation'
import type { Project } from '@/core/types'
import { exportSvg } from '@/features/iso/shared'
import { PhaseBar, etatElev, usePhase, usePhasage, usePhases } from '@/features/terrass/phasage'
import { cn, fmtNum } from '@/lib/utils'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { useProjetAffiche } from '@/lib/useAffiche'

const DEB = '#ea580c', REM = '#16a34a', FIN = '#111827', FDN = '#334155', FORCE = '#1d4ed8'
/** ligne d'assise des fondations : violet en pointillés ronds, pour ne pas la confondre avec le fond de forme (tireté noir) */
const ASS = '#7c3aed'
const PAR = '#b4b0a8', PARL = '#57534e', PAROI = 0.0005 // soutènement vertical : couleur, pente H/V quasi nulle
const BAT = '#e2e8f0', BATL = '#475569', TOIT = '#b45309' // bâtiment (élévation) : murs, planchers, toiture
const f2 = (v: number) => fmtNum(v, 2)

/** Coupe des terrassements : sondages côte à côte, terrain naturel, niveaux finis, fonds de forme, déblais et remblais hachurés */
export function TerrassCoupe({ project: projetBrut, lignes, hMax, hSem = 1, absc, absProfil, onAssise, onFini }: { project: Project; lignes: LigneTerrass[]; hMax: number; hSem?: number; absc: Record<string, number> | null; absProfil: boolean; onAssise: (sdId: string, z: number | null) => void; onFini: (platId: string, z: number) => void }) {
  const project = useProjetAffiche(projetBrut) // nom et couleur de la formation en mode Stratigraphie
  const ref = React.useRef<SVGSVGElement>(null)
  // phasage des travaux : partagé avec la vue de dessus et la 3D ; réglages d'affichage partagés avec la pilule flottante
  // (entier : sondages entiers ; reel : distances réelles si coordonnées connues ; correl : couches reliées d'un sondage à l'autre)
  const { vides, vs, setVs, entier, setEntier, reel, setReel, correl, setCorrel } = usePhasage()
  React.useEffect(() => { usePhasage.setState({ coupe: true }); return () => usePhasage.setState({ coupe: false }) }, [])
  const phase = usePhase(), EL = etatElev(phase, usePhases()) // niveaux du bâtiment montés à cette phase
  /** l'élément de la phase p est-il visible ? (vue complète : tout) */
  const vis = (p: number) => phase === 0 || phase >= p
  /** volumes retirés masqués : en phasage, on ne garde que le vide (sans hachure de déblai) */
  const sansVides = phase >= 2 && !vides
  // largeur disponible : les colonnes s'élargissent pour occuper toute la carte
  const boite = React.useRef<HTMLDivElement>(null)
  const [dispo, setDispo] = React.useState(0)
  React.useLayoutEffect(() => {
    const el = boite.current; if (!el) return
    const ro = new ResizeObserver(([e]) => setDispo(Math.floor(e.contentRect.width)))
    ro.observe(el); return () => ro.disconnect()
  }, [lignes.some((l) => l.tn !== null)])
  const [drag, setDrag] = React.useState<{ id: string; z: number; y0: number; bouge: boolean } | null>(null)
  const [dragF, setDragF] = React.useState<{ id: string; z: number; y0: number; bouge: boolean } | null>(null) // niveau fini d'une plateforme
  const ouvrir = (id: string) => { useProject.getState().setActive(id); useUI.getState().setPage('sondages') }
  const L = lignes.filter((l) => l.tn !== null)
  const fg = useFigs(project.layers.map((q) => q.id))
  if (!L.length) return <Card className="p-4 text-sm text-muted-foreground">Coupe indisponible : aucun sondage n’a de cote de terrain naturel (NGF).</Card>
  // élévation (phase 8) : étages au-dessus du RDC de chaque plateforme
  const elev = L.map((l) => (vis(8) ? elevationDe(l.pl) : null))
  // échelle fixe d'une phase à l'autre : le toit des bâtiments compte dès la 1re phase, même s'il n'est pas encore monté
  const elevAll = L.map((l) => elevationDe(l.pl))
  const zs = L.flatMap((l, k) => [l.tn as number, ...(l.zFini !== null ? [l.zFini] : []), ...(elevAll[k] ? [elevAll[k]!.zHaut + hToit(elevAll[k]!)] : [])])
  const fonds = L.flatMap((l) => [Math.min(l.tn as number, l.zFF ?? Infinity) - (l.purge ?? 0), ...(l.zAssise !== null ? [l.zAssise] : [])])
  // par défaut : zoom sur la zone terrassée (2 m sous le fond de forme le plus bas) ; sinon sondages entiers
  const bas = entier ? L.flatMap((l) => [(l.tn as number) - depthMax(l.sd), ...fonds]) : fonds.map((z) => z - 2)
  // haut de l'échelle : au-dessus de la plus haute élévation, avec la place du nom du bâtiment posé sur le toit ; graduation du haut ≥ cette cote
  const zBot = Math.floor(Math.min(...bas) - 0.2), haut = Math.max(...zs) + (elevAll.some(Boolean) ? 1.2 : 0.3)
  let zTop = Math.ceil(haut - 1e-6); if (zTop - zBot > 12 && (zTop - zBot) % 2) zTop++
  const pxm = Math.max(14, Math.min(80, 420 / ((zTop - zBot) || 1)))
  // talus (pente du projet, H/V), tracés à l'angle vrai : place réservée aux deux bouts pour qu'ils ne chevauchent pas l'axe des cotes
  const pen = ok(project.terrass?.talus) ? (project.terrass!.talus as number) : TALUS
  /** pente du bord de fouille d'une plateforme : talus du projet, ou quasi verticale pour un soutènement */
  const penOf = (l: LigneTerrass | null | undefined) => (l?.paroi ? PAROI : pen)
  const ext = (l: LigneTerrass) => (l.zFF === null ? 0 : l.paroi ? 10 : Math.abs((l.tn as number) - l.zFF) * pen * pxm) // soutènement : place de la paroi
  const extL = ext(L[0]), extR = ext(L[L.length - 1])
  const CW = 24, ML = 64, n = L.length, MR = (L.some((l) => l.plFaible) ? 140 : 92) + (extR > 0 ? extR + 6 : 0) // marge droite : place pour la dernière étiquette d’assise (avec Pl*) et le talus
  const X0 = ML + (extL > 0 ? extL + 8 : 0) // début de la coupe, décalé de l'axe des cotes de l'emprise du talus de gauche
  const COL = Math.max(120, dispo > 0 ? (dispo - X0 - MR) / n : 120)
  // positions : espacement régulier, ou distances réelles le long de la coupe (échelle ajustée à la largeur)
  const a0 = absc ? L.map((l) => absc[l.sd.id]) : []
  const reelOk = !!absc && a0.every((a, i) => a !== undefined && (i === 0 || a >= a0[i - 1] - 1e-6)) && n > 1 && a0[n - 1] - a0[0] > 0.01
  const useReel = reel && reelOk, PAD = 70, D = useReel ? a0[n - 1] - a0[0] : 0
  const sc = useReel ? Math.max(3, ((dispo > 0 ? dispo : 1000) - X0 - MR - 2 * PAD) / D) : 0 // px par mètre horizontal
  // position vraie sur l'axe des distances ; les colonnes trop proches sont écartées au minimum (CW + 20 px, largeur du bloc de fondation) pour rester lisibles
  const XV = useReel ? a0.map((a) => X0 + PAD + (a - a0[0]) * sc) : []
  // limite gauche : l'écartement centre les groupes serrés et repousserait le premier sondage sur l'axe des cotes
  const XS = useReel ? ecarter(XV, CW + 20, X0 + PAD) : L.map((_, k) => X0 + k * COL + COL / 2)
  const W = useReel ? Math.max(X0 + 2 * PAD + D * sc, XS[n - 1] + PAD) + MR : X0 + n * COL + MR
  const MB = useReel ? 48 : 30
  // en-têtes complets (nom, TN, déblai/remblai, purge, blindage) répartis sur 3 rangées au plus quand les sondages sont proches ; au-delà, nom seul
  const LANE = 68, lane: (number | null)[] = []
  const demi = (l: LigneTerrass) => { // demi-largeur du bloc d'en-tête (estimée d'après ses lignes)
    const ls = [l.sd.name, `TN ${f2(l.tn as number)}`, (l.deblai ?? 0) > 0 ? `Déblai ${f2(l.deblai as number)} m` : (l.remblai ?? 0) > 0 ? `Remblai ${f2(l.remblai as number)} m` : l.manque ?? 'au niveau', (l.purge ?? 0) > 0 ? `+ purge ${f2(l.purge as number)} m` : '', l.blindage.length ? `⚠ blindage${l.blindage.includes('tranchee') && !l.blindage.includes('fouille') ? ' (tranchée)' : ''}` : '']
    return Math.max(...ls.map((t) => t.length)) * 6.3 / 2
  }
  { const last: { x: number; d: number }[] = []; XS.forEach((x, k) => { const d = demi(L[k]); let i = 0; while (i < 3 && last[i] && x - last[i].x < last[i].d + d + 6) i++; if (i < 3) last[i] = { x, d }; lane[k] = i < 3 ? i : null }) }
  const MT = 88 + (Math.max(0, ...lane.map((v) => v ?? 0))) * LANE
  const gL = (k: number) => (k === 0 ? XS[0] - (useReel ? PAD : COL / 2) : (XS[k - 1] + XS[k]) / 2)
  const gR = (k: number) => (k === n - 1 ? XS[n - 1] + (useReel ? PAD : COL / 2) : (XS[k] + XS[k + 1]) / 2)
  // en-têtes : version courte (nom seul, en quinconce) quand les sondages sont proches
  const ecart = (k: number) => Math.min(k > 0 ? XS[k] - XS[k - 1] : Infinity, k < n - 1 ? XS[k + 1] - XS[k] : Infinity)
  const H = MT + (zTop - zBot) * pxm + MB
  const Y = (z: number) => MT + (zTop - z) * pxm
  const xc = (k: number) => XS[k]
  // terrain naturel : ligne brisée entre sondages, à plat aux extrémités
  const tnAt = (x: number) => {
    if (x <= XS[0]) return L[0].tn as number
    if (x >= XS[n - 1]) return L[n - 1].tn as number
    let k = 0; while (k < n - 2 && x > XS[k + 1]) k++
    const u = (x - XS[k]) / ((XS[k + 1] - XS[k]) || 1)
    return (L[k].tn as number) * (1 - u) + (L[k + 1].tn as number) * u
  }
  // talus (pente du projet, H/V) et échelle horizontale de leur emprise
  // tracé à l'angle vrai : même échelle que la verticale, quelle que soit l'exagération des distances entre sondages
  const hx = pxm
  /** plateforme voisine (côté -1 ou +1) d'une autre plateforme, avec un fond de forme défini */
  const autre = (k: number, side: -1 | 1) => { const nb = L[k + side]; return nb && nb.zFF !== null && L[k].zFF !== null && nb.pl?.id !== L[k].pl?.id ? nb : null }
  /** fond de terrassement au droit de x dans la bande du sondage k : fond de forme de sa plateforme,
   *  relevé près d'une plateforme voisine plus haute par le talus qui descend de son bord (la purge, dessinée à part, suit ce fond) */
  const fondAt = (k: number, x: number) => {
    const l = L[k]; let f = l.zFF as number
    const g = autre(k, -1), d = autre(k, 1)
    if (g && (g.zFF as number) > f + 0.05) f = Math.max(f, (g.zFF as number) - (x - gL(k)) / (penOf(g) * hx))
    if (d && (d.zFF as number) > f + 0.05) f = Math.max(f, (d.zFF as number) - (gR(k) - x) / (penOf(d) * hx))
    return f
  }
  const zones: { ph: number; n: React.ReactNode }[] = [] // ph : 2 déblai, 4 remblai
  L.forEach((l, k) => {
    if (l.zFF === null) return
    const x0 = gL(k), x1 = gR(k), N = 24
    for (let i = 0; i < N; i++) {
      const a = x0 + ((x1 - x0) * i) / N, b = x0 + ((x1 - x0) * (i + 1)) / N, ta = tnAt(a), tb = tnAt(b), fa = fondAt(k, a), fb = fondAt(k, b)
      const quad = (xa: number, za: number, ga: number, xb: number, zb: number, gb: number, c: string) => zones.push({ ph: c === 'd' ? 2 : 4, n: <polygon key={`${k}-${i}-${xa.toFixed(1)}`} points={`${xa},${Y(za)} ${xb},${Y(zb)} ${xb},${Y(gb)} ${xa},${Y(ga)}`} fill={`url(#tr-${c})`} stroke="none" /> })
      const da = ta - fa, db = tb - fb
      if (da * db >= 0) { if (Math.abs(da) + Math.abs(db) > 1e-6) quad(a, ta, fa, b, tb, fb, da + db > 0 ? 'd' : 'r') }
      else { const u = da / (da - db), xm = a + (b - a) * u, zm = ta + (tb - ta) * u; quad(a, ta, fa, xm, zm, zm, da > 0 ? 'd' : 'r'); quad(xm, zm, zm, b, tb, fb, db > 0 ? 'd' : 'r') }
    }
  })
  /** début et fin du fond de forme horizontal dans la bande k (il commence au pied d'un talus venant d'une plateforme plus haute) */
  const fondX = (k: number): [number, number] => {
    const l = L[k], f = l.zFF as number, g = autre(k, -1), d = autre(k, 1)
    const a = g && (g.zFF as number) > f + 0.05 ? Math.min(gR(k), gL(k) + ((g.zFF as number) - f) * penOf(g) * hx) : gL(k)
    const b = d && (d.zFF as number) > f + 0.05 ? Math.max(a, gR(k) - ((d.zFF as number) - f) * penOf(d) * hx) : gR(k)
    return [a, b]
  }
  // sol en place à la phase affichée : le terrain naturel, abaissé au fond de terrassement (fond de forme et talus) là où l'on a déblayé
  const plancher = (x: number) => {
    let z = Infinity
    L.forEach((l, k) => {
      if (l.zFF === null) return
      if (x >= gL(k) - 1e-6 && x <= gR(k) + 1e-6) z = Math.min(z, fondAt(k, x))
      for (const side of [-1, 1] as const) { // talus de déblai en bout de plateforme (vers l'extérieur)
        const nb = L[k + side]; if (nb && nb.zFF !== null) continue
        const xe = side < 0 ? gL(k) : gR(k)
        if ((x - xe) * side > 0) z = Math.min(z, (l.zFF as number) + Math.abs(x - xe) / (penOf(l) * hx))
      }
    })
    return z
  }
  const excav: string[] = [] // zones où le sol a été retiré (masque des couches)
  if (phase >= 2) {
    const N = Math.max(60, Math.round(W / 4)), pts: string[] = []
    for (let i = 0; i <= N; i++) { const x = (W * i) / N; pts.push(`${x},${Y(Math.min(tnAt(x), plancher(x)))}`) }
    excav.push(`M0,0 L${pts.join(' L')} L${W},0 Z`)
  }
  // purge et substitution : une couche continue de matériau d'apport sous le fond de forme (déblai) ou sous le terrain naturel (remblai),
  // d'épaisseur interpolée entre les sondages (nulle au droit d'un sondage sans purge), pour ne pas laisser de poches isolées sous les remblais
  const ep = L.map((l) => (l.zFF !== null ? l.purge ?? 0 : 0))
  const purgeAt = (x: number) => {
    if (x < gL(0) || x > gR(n - 1)) return 0
    if (x <= XS[0]) return ep[0]
    if (x >= XS[n - 1]) return ep[n - 1]
    let k = 0; while (k < n - 2 && x > XS[k + 1]) k++
    const u = (x - XS[k]) / ((XS[k + 1] - XS[k]) || 1)
    return ep[k] * (1 - u) + ep[k + 1] * u
  }
  const purgeD: string[] = []
  if (ep.some((e) => e > 0)) {
    const xa = gL(0), xb = gR(n - 1), N = Math.max(80, Math.round((xb - xa) / 4))
    let run: [number, number, number][] = []
    const ferme = () => { if (run.length > 1) purgeD.push(`M${run.map(([x, t]) => `${x},${Y(t)}`).join(' L')} L${[...run].reverse().map(([x, t, e]) => `${x},${Y(t - e)}`).join(' L')} Z`); run = [] }
    for (let i = 0; i <= N; i++) {
      const x = xa + ((xb - xa) * i) / N, e = purgeAt(x)
      if (e > 1e-3) run.push([x, Math.min(tnAt(x), plancher(x)), e]); else { if (run.length) run.push([x, Math.min(tnAt(x), plancher(x)), 0]); ferme() }
    }
    ferme()
  }
  const purgeTitre = `Purge et substitution par un matériau d’apport, épaisseur interpolée entre sondages : ${L.flatMap((l, k) => (ep[k] > 0 ? [`${l.sd.name} ${f2(ep[k])} m`] : [])).join(', ')}. Sous le fond de forme en déblai, sous le terrain naturel en remblai.`
  const tnPath = [`M${gL(0)},${Y(L[0].tn as number)}`, ...L.map((l, k) => `L${xc(k)},${Y(l.tn as number)}`), `L${gR(n - 1)},${Y(L[n - 1].tn as number)}`].join(' ')
  const ticks: number[] = []; const pas = zTop - zBot > 12 ? 2 : 1
  for (let z = zBot; z <= zTop; z += pas) ticks.push(z)
  // légende : une entrée par nom affiché (en mode Formation, les faciès d'une même formation n'en font qu'une), dans l'ordre du référentiel
  const usedIds = new Set(L.flatMap((l) => l.sd.strata.map((s) => s.layerId))), vus = new Set<string>()
  const used = project.layers.filter((q) => usedIds.has(q.id)).filter((q) => { const k = q.name.trim().toLowerCase(); if (vus.has(k)) return false; vus.add(k); return true })
  // une étiquette par suite de sondages sur la même plateforme
  // fondations : assise affichée (en cours de glissement, sinon calculée ou forcée)
  const zA = (l: LigneTerrass) => (drag?.id === l.sd.id && drag.bouge ? drag.z : l.zAssise)
  const zDe = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return zTop - ((e.clientY - r.top) * (H / r.height) - MT) / pxm }
  const borne = (l: LigneTerrass, z: number) => Math.round(Math.max(zBot, Math.min(Math.min(l.zFF ?? Infinity, l.tn as number), z)) * 20) / 20
  const segAssise: string[] = []
  // fouilles des fondations ouvertes (à partir de la phase 5 du phasage) : rien ne reste dedans (sol, remblai, matériau d'apport)
  const fouilles = phase >= 5 ? L.flatMap((l, k) => { const z = zA(l); return l.zFF !== null && z !== null && l.zFF > z ? [{ x: xc(k) - CW / 2 - 8, y: Y(l.zFF), width: CW + 16, height: (l.zFF - z) * pxm }] : [] }) : []
  L.forEach((l, k) => { const z = zA(l); if (z === null) return; const prev = k > 0 ? zA(L[k - 1]) : null; segAssise.push(`${prev !== null ? 'L' : 'M'}${xc(k)},${Y(z)}`) })
  // nappe continue : de projet (horizontale), sinon reliée entre les sondages où elle est mesurée, prolongée à plat en tirets
  const NAP = '#2563eb'
  const nProj = L.find((l) => l.nappeSrc === 'projet')?.zNappe ?? null
  const nPts = L.map((l, k) => (l.zNappe !== null ? ([xc(k), l.zNappe] as [number, number]) : null)).filter((q): q is [number, number] => !!q)
  const xG = gL(0), xD = gR(n - 1)
  // talus aux bords de chaque suite de sondages sur la même plateforme (pente du projet, H/V), à partir du fond de forme (la purge n'en crée pas) :
  //  · entre deux plateformes de niveaux différents : un seul talus, porté par la plateforme haute, qui descend de son bord jusqu'au fond de la plateforme basse
  //    (déblai sous le terrain naturel, remblai au-dessus) ; le hachurage et le fond de forme de la plateforme basse le suivent ;
  //  · en bout de coupe (ou contre un sondage sans plateforme) : déblai du fond de forme jusqu'au TN, ou remblai du fond de forme jusqu'au TN
  const talus: { ph: number; n: React.ReactNode }[] = [] // ph : 2 déblai, 4 remblai
  const tV = project.terrass?.talusV ?? 1
  const nb2 = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')
  const penteTxt = `${nb2(pen * tV)} H/${nb2(tV)} V (${fmtNum(angleTalus(pen), 1)}°)`
  L.forEach((l, k) => {
    if (l.zFF === null) return
    const f = l.zFF
    for (const side of [-1, 1] as const) {
      const nb = L[k + side]
      if (nb && nb.pl?.id === l.pl?.id && nb.zFF !== null) continue // même plateforme : pas de bord
      const xe = side < 0 ? gL(k) : gR(k)
      if (nb && nb.zFF !== null) continue // entre deux plateformes : tracé plus bas, dans la bande de la plateforme basse
      const tn = tnAt(xe)
      if (tn - f >= 0.05 && l.paroi) { // déblai tenu par un soutènement vertical
        const hh = tn - f
        talus.push({ ph: 2, n: <g key={`sp${k}${side}`}>
          <rect x={side < 0 ? xe - 6 : xe} y={Y(tn + 0.2)} width={6} height={(hh + 0.2) * pxm} fill={PAR} stroke={PARL} strokeWidth={1} />
          <title>{`${l.sd.name} : soutènement vertical sur ${f2(hh)} m (de ${f2(tn)} au fond de forme ${f2(f)}) ; type et fiche à dimensionner`}</title>
        </g> })
      } else if (tn - f >= 0.05) { // déblai
        const hh = tn - f, xb = xe + side * hh * pen * hx
        talus.push({ ph: 2, n: <g key={`td${k}${side}`}>
          {!sansVides && <polygon points={`${xe},${Y(f)} ${xb},${Y(tn)} ${xe},${Y(tn)}`} fill="url(#tr-d)" opacity={0.6} />}
          <line x1={xe} y1={Y(f)} x2={xb} y2={Y(tn)} stroke={DEB} strokeWidth={1.6} />
          <title>{`${l.sd.name} : talus de déblai ${penteTxt} sur ${f2(hh)} m, emprise ${f2(hh * pen)} m`}</title>
        </g> })
      } else if (f - tn >= 0.05) { // remblai
        const hr = f - tn, xb = xe + side * hr * pen * hx
        talus.push({ ph: 4, n: <g key={`tr${k}${side}`}>
          <polygon points={`${xe},${Y(f)} ${xb},${Y(tn)} ${xe},${Y(tn)}`} fill="url(#tr-r)" />
          <line x1={xe} y1={Y(f)} x2={xb} y2={Y(tn)} stroke={REM} strokeWidth={1.6} />
          <title>{`${l.sd.name} : talus de remblai ${penteTxt} sur ${f2(hr)} m, emprise ${f2(hr * pen)} m`}</title>
        </g> })
      }
    }
  })
  L.forEach((l, k) => {
    if (l.zFF === null) return
    const f = l.zFF
    for (const side of [-1, 1] as const) {
      const nb = autre(k, side)
      if (!nb || (nb.zFF as number) <= f + 0.05) continue
      const dz = (nb.zFF as number) - f, xe = side < 0 ? gL(k) : gR(k), M = 24, segD: React.ReactNode[] = [], segR: React.ReactNode[] = []
      const pente = (x: number) => (nb.zFF as number) - Math.abs(x - xe) / (penOf(nb) * hx)
      for (let i = 0; i < M; i++) {
        const xa = xe - side * ((gR(k) - gL(k)) * i) / M, xb = xe - side * ((gR(k) - gL(k)) * (i + 1)) / M
        const za = fondAt(k, xa), zb = fondAt(k, xb)
        // seulement là où ce talus forme le fond (au-dessus du fond de forme, et pas masqué par celui d'en face)
        if (Math.abs(za - pente(xa)) > 1e-3 || Math.abs(zb - pente(xb)) > 1e-3 || za <= f + 1e-3) continue
        const enRemblai = (za + zb) / 2 > tnAt((xa + xb) / 2)
        ;(enRemblai ? segR : segD).push(<line key={i} x1={xa} y1={Y(za)} x2={xb} y2={Y(Math.max(f, zb))} stroke={enRemblai ? REM : DEB} strokeWidth={1.6} strokeLinecap="round" />)
      }
      const tt = `${nb.sd.name} → ${l.sd.name} : talus ${penteTxt} entre plateformes sur ${f2(dz)} m (de ${f2(nb.zFF as number)} à ${f2(f)}), emprise ${f2(dz * pen)} m`
      if (nb.paroi && Math.min(dz, tnAt(xe) - f) > 0.05) { talus.push({ ph: 2, n: <g key={`spp${k}${side}`}><rect x={side < 0 ? xe - 6 : xe} y={Y(Math.min(nb.zFF as number, tnAt(xe)))} width={6} height={(Math.min(nb.zFF as number, tnAt(xe)) - f) * pxm} fill={PAR} stroke={PARL} strokeWidth={1} /><title>{`${nb.sd.name} → ${l.sd.name} : soutènement vertical entre plateformes sur ${f2(dz)} m`}</title></g> }); continue }
      if (segD.length) talus.push({ ph: 2, n: <g key={`tpd${k}${side}`}>{segD}<title>{tt}</title></g> })
      if (segR.length) talus.push({ ph: 4, n: <g key={`tpr${k}${side}`}>{segR}<title>{tt}</title></g> })
    }
  })
  // couches corrélées : même couche reliée d'un sondage au suivant (dans l'ordre), sinon biseau jusqu'au milieu
  const correlNodes: React.ReactNode[] = []
  if (correl) for (let k = 0; k < n - 1; k++) {
    const A = [...L[k].sd.strata].filter((x) => x.base > x.top).sort((a, b) => a.top - b.top)
    const B = [...L[k + 1].sd.strata].filter((x) => x.base > x.top).sort((a, b) => a.top - b.top)
    const ta = L[k].tn as number, tb = L[k + 1].tn as number
    const xa = xc(k) + CW / 2, xb = xc(k + 1) - CW / 2, xm = (xa + xb) / 2
    if (xb - xa < 2) continue
    const col = (id: string) => project.layers.find((q) => q.id === id)?.color ?? '#ccc'
    const biseau = (x: number, t: number, top: number, base: number, id: string, key: string) => { const p = `${x},${Y(t - top)} ${xm},${Y(t - (top + base) / 2)} ${x},${Y(t - base)}`; correlNodes.push(<g key={key}><polygon points={p} fill={col(id)} fillOpacity={0.3} />{fg.has(id) && <polygon points={p} fill={fg.fill(id)} opacity={0.45} />}</g>) }
    let j = 0
    A.forEach((a, i) => {
      const m = B.findIndex((b, q) => q >= j && b.layerId === a.layerId)
      if (m < 0) { biseau(xa, ta, a.top, a.base, a.layerId, `ca${k}-${i}`); return }
      for (let q = j; q < m; q++) biseau(xb, tb, B[q].top, B[q].base, B[q].layerId, `cb${k}-${q}`)
      const b = B[m]; j = m + 1
      const pc = `${xa},${Y(ta - a.top)} ${xb},${Y(tb - b.top)} ${xb},${Y(tb - b.base)} ${xa},${Y(ta - a.base)}`
      correlNodes.push(<g key={`cc${k}-${i}`}><polygon points={pc} fill={col(a.layerId)} fillOpacity={0.3} stroke={col(a.layerId)} strokeOpacity={0.5} strokeWidth={0.6} />{fg.has(a.layerId) && <polygon points={pc} fill={fg.fill(a.layerId)} opacity={0.45} />}</g>)
    })
    for (let q = j; q < B.length; q++) biseau(xb, tb, B[q].top, B[q].base, B[q].layerId, `cb${k}-${q}`)
  }
  // axe des distances (m) sous la coupe
  const pasD = useReel ? (() => { const r = D / Math.max(2, (W - ML - MR) / 110), m = Math.pow(10, Math.floor(Math.log10(r))), f = r / m; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * m })() : 0
  const ticksD: number[] = []; if (useReel) for (let d = 0; d <= D + 1e-6; d += pasD) ticksD.push(d)
  /** nom du plancher le plus bas : dernier sous-sol, sinon la plateforme */
  const nomBas = (l: LigneTerrass) => (l.pl?.ss ? `R-${l.pl.ss}` : l.pl?.nom ?? '')
  const etiq = L.map((l, k) => (l.zFini !== null && (k === 0 || L[k - 1].pl?.id !== l.pl?.id || L[k - 1].zFini === null) ? k : -1)).filter((k) => k >= 0)
  // étiquettes d'assise : à droite de la fondation, sinon à gauche, sinon sous la cote (2 lignes) ; jamais sur une colonne voisine ni sur l'étiquette d'une plateforme
  type Box = { x0: number; x1: number; y0: number; y1: number }
  const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
  const obst: Box[] = etiq.map((k) => { const l = L[k], t = `${nomBas(l)} ${f2(l.zFini as number)}`; return { x0: gL(k) + 3, x1: gL(k) + 3 + t.length * 6.2, y0: Y(l.zFini as number) - 13, y1: Y(l.zFini as number) - 1 } })
  const posAss: ('d' | 'g' | 'b')[] = L.map((l, k) => {
    const z = zA(l); if (l.zFF === null || z === null) return 'd'
    const hF = l.zFF - z, txt = `${f2(z)}${hF !== null ? ` · h ${f2(hF)}` : ''}${l.plFaible && l.plAss !== null ? ` · Pl* ${f2(l.plAss)}` : ''}`, tw = txt.length * 5.4
    const x0 = xc(k) - CW / 2 - 8, w = CW + 16, yy = Y(z)
    const cols: Box[] = L.map((_, j) => ({ x0: xc(j) - CW / 2 - 2, x1: xc(j) + CW / 2 + 2, y0: -1e9, y1: 1e9 })).filter((_, j) => j !== k)
    const opts: [('d' | 'g' | 'b'), Box][] = [['d', { x0: x0 + w + 6, x1: x0 + w + 6 + tw, y0: yy - 8, y1: yy + 5 }], ['g', { x0: x0 - 6 - tw, x1: x0 - 6, y0: yy - 8, y1: yy + 5 }]]
    const lw = Math.max(f2(z).length, txt.length - f2(z).length - 3) * 5.4
    const bas: Box = { x0: xc(k) - lw / 2, x1: xc(k) + lw / 2, y0: yy + 4, y1: yy + 27 }
    const libre = opts.find(([, b]) => b.x0 > ML && b.x1 < W - 2 && ![...obst, ...cols].some((o) => hit(o, b)))
    const pick = libre ?? ['b', bas] as ['b', Box]
    obst.push(pick[1]); return pick[0]
  })

  // bâtiments : un par suite de sondages sur la même plateforme, étages empilés sur le niveau fini, toiture
  const batiments: { n: React.ReactNode }[] = []
  for (let k = 0; k < n; k++) {
    const e = elev[k]
    if (!e || (k > 0 && L[k - 1].pl?.id === L[k].pl?.id && elev[k - 1])) continue
    let k1 = k; while (k1 + 1 < n && L[k1 + 1].pl?.id === L[k].pl?.id) k1++
    const x0 = gL(k) + 4, x1 = gR(k1) - 4, iMax = Math.min(e.niveaux.length - 1, EL.nivMax + e.nSS)
    if (iMax < 0) continue // aucun niveau de ce bâtiment n'est encore monté
    const fini = iMax === e.niveaux.length - 1 && EL.toit, h0 = fini ? hToit(e) : 0
    const zt = iMax + 1 < e.niveaux.length ? e.niveaux[iMax + 1].z : e.zHaut // dessus du dernier niveau monté
    const nv0 = e.niveaux.slice(0, iMax + 1)
    const nom = L[k].pl?.grp || L[k].sd.grp || ''
    batiments.push({ n: <g key={'bat' + k} pointerEvents="none">
      {nv0.map((nv, i) => { const z1 = i + 1 < nv0.length ? nv0[i + 1].z : zt; return <rect key={i} x={x0} y={Y(z1)} width={x1 - x0} height={(z1 - nv.z) * pxm} fill={BAT} fillOpacity={0.55} stroke={BATL} strokeWidth={1} /> })}
      {nv0.slice(1).map((nv) => <line key={'pl' + nv.nom} x1={x0} x2={x1} y1={Y(nv.z)} y2={Y(nv.z)} stroke={BATL} strokeWidth={2.4} />)}
      <line x1={x0} x2={x1} y1={Y(zt)} y2={Y(zt)} stroke={BATL} strokeWidth={2.4} />
      {!fini ? null : e.toit === 'pans'
        ? <polygon points={`${x0 - 6},${Y(zt)} ${(x0 + x1) / 2},${Y(zt + h0)} ${x1 + 6},${Y(zt)}`} fill={TOIT} fillOpacity={0.75} stroke={BATL} strokeWidth={1.2} strokeLinejoin="round" />
        : <><rect x={x0} y={Y(zt + h0)} width={6} height={h0 * pxm} fill={BATL} /><rect x={x1 - 6} y={Y(zt + h0)} width={6} height={h0 * pxm} fill={BATL} /></>}
      {nv0.slice(1).map((nv) => <text key={'t' + nv.nom} x={x0 + 6} y={Y(nv.z) - 5} fontSize={10} fontWeight={600} fill={BATL} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{`${nv.nom} ${f2(nv.z)}`}</text>)}
      <text x={x0 + 6} y={Y(zt) - 5} fontSize={10} fill={BATL} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{iMax + 1 < e.niveaux.length ? `${e.niveaux[iMax + 1].nom} ${f2(zt)}` : `${e.toit === 'pans' ? 'Égout' : 'Toiture'} ${f2(zt)}${!fini ? '' : e.toit === 'pans' ? ` · faîtage ${f2(zt + h0)}` : ` · acrotère ${f2(zt + h0)}`}`}</text>
      {(() => { // nom du bâtiment : une seule fois, au-dessus du toit ; abrégé puis resserré si le bâtiment est étroit
        const long = `${nom ? nom + ' · ' : ''}${libelleElev(e)} · ${e.niveaux.length} niveau${e.niveaux.length > 1 ? 'x' : ''} de ${f2(e.hEt)} m`, court = nom || libelleElev(e)
        const larg = x1 - x0, t = long.length * 6.2 <= larg ? long : court, tl = t.length * 6.2 > larg ? larg : undefined
        return <text x={(x0 + x1) / 2} y={Y(zt + h0) - 7} textAnchor="middle" fontSize={11} fontWeight={600} fill={nom ? groupColor(project, nom) : BATL} paintOrder="stroke" stroke="#fff" strokeWidth={3} textLength={tl} lengthAdjust={tl ? 'spacingAndGlyphs' : undefined}><title>{long}</title>{t}</text>
      })()}
    </g> })
  }
  /** légende recopiée dans les exports : en-tête (symboles), couches et note, comme à l'écran */
  const legExport = () => {
    const carte = ref.current?.closest('[data-tcoupe]')
    return { titre: `Coupe des terrassements · ${project.name}`, legendes: [carte?.querySelector('[data-tentete]') ?? null, carte?.querySelector('[data-tlegende]') ?? null], note: carte?.querySelector('[data-tlegende] > span.ml-auto')?.textContent ?? undefined }
  }
  return (
    <Card className="overflow-hidden" data-tcoupe>
      <div data-tentete className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 text-xs">
        <h2 className="mr-auto text-sm font-semibold">Coupe des terrassements</h2>
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><rect width="18" height="10" fill={DEB} fillOpacity={0.35} stroke={DEB} /></svg>Déblai</span>
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><rect width="18" height="10" fill={REM} fillOpacity={0.35} stroke={REM} /></svg>Remblai</span>
        <span className="inline-flex items-center gap-1.5"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke={FIN} strokeWidth={2.2} /></svg>Niveau fini</span>
        <span className="inline-flex items-center gap-1.5"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke={FIN} strokeDasharray="4 3" /></svg>Fond de forme</span>
        <span className="inline-flex items-center gap-1.5"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke="#78716c" strokeWidth={1.5} /></svg>Terrain naturel</span>
        <span className="inline-flex items-center gap-1.5" title="Glisser le bas de la fondation au droit d’un sondage pour forcer sa cote d’assise ; double-clic pour revenir au calcul"><svg width="18" height="12"><rect x="1" y="0" width="16" height="9" fill="#94a3b8" fillOpacity={0.5} stroke={FDN} /><line x1="0" x2="18" y1="10" y2="10" stroke={FDN} strokeWidth={2.5} /></svg>Fondation <span data-sansexport className="text-muted-foreground">(glisser l’assise)</span></span>
        {segAssise.length > 1 && <span className="inline-flex items-center gap-1.5" title="Relie les cotes d’assise (calculées ou forcées) d’un sondage au suivant, en ligne droite. Entre deux sondages, la vraie cote dépend du toit de la couche d’ancrage, inconnu à cet endroit : simple repère, à confirmer. Interrompue au droit d’un sondage sans assise."><svg width="22" height="6"><line x1="1" x2="21" y1="3" y2="3" stroke={ASS} strokeWidth={2} strokeDasharray="0.1 4.5" strokeLinecap="round" /></svg>Assise des fondations <span className="text-muted-foreground">(interpolée entre sondages)</span></span>}
        {vis(7) && L.some((l) => l.zFini !== null && l.zFF !== null) && <span className="inline-flex items-center gap-1.5"><svg width="18" height="12"><rect x="0" y="0" width="18" height="3.5" fill="#e2e8f0" stroke={FDN} strokeWidth={0.8} />{vs ? <rect x="0" y="3.5" width="18" height="8" fill="#fff" stroke="#94a3b8" strokeDasharray="2 2" /> : <rect x="0" y="3.5" width="18" height="8" fill="url(#tr-cf)" stroke="#94a3b8" strokeWidth={0.6} />}</svg>{vs ? 'Plancher porté · vide sanitaire' : 'Dallage · couche de forme'}</span>}
        {L.some((l) => l.zFF !== null && l.ancNom !== null && l.zAssise === null) && <span className="inline-flex items-center gap-1.5" title="Couche d’ancrage absente ou non atteinte au droit du sondage : survolez le bloc pour le motif"><svg width="18" height="12"><rect x="1" y="1" width="16" height="10" fill="#fff7ed" stroke={DEB} strokeDasharray="3 2" /><path d="M9,2.5 l4,7 h-8 z" fill={DEB} /></svg>Assise non définie</span>}
        {nPts.length > 0 && <span className="inline-flex items-center gap-1.5" title={nProj !== null ? 'Nappe de projet saisie dans les réglages' : 'Nappe mesurée, reliée entre les sondages (tirets : prolongée à plat)'}><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke={NAP} strokeWidth={1.6} /></svg>Nappe {nProj !== null ? 'de projet' : 'mesurée'}</span>}
        {L.some((l) => (l.sousNappe ?? 0) > 0) && <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><rect width="18" height="10" fill={NAP} fillOpacity={0.18} stroke={NAP} strokeDasharray="3 2" /></svg>Sous la nappe (rabattement)</span>}
        {vis(3) && purgeD.length > 0 && <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><rect width="18" height="10" fill="url(#tr-s)" stroke={DEB} strokeDasharray="3 2" /></svg>Purge · matériau d’apport</span>}
        {L.some((l) => l.paroi && (l.fouille ?? 0) > 0) && vis(2) && <span className="inline-flex items-center gap-1.5"><svg width="10" height="14"><rect x="3" y="0" width="5" height="14" fill={PAR} stroke={PARL} strokeWidth={1} /></svg>Soutènement</span>}
        {batiments.length > 0 && <span className="inline-flex items-center gap-1.5"><svg width="18" height="12"><rect x="1" y="2" width="16" height="10" fill={BAT} stroke={BATL} /><line x1="1" x2="17" y1="7" y2="7" stroke={BATL} strokeWidth={1.6} /></svg>Élévation (étages)</span>}
        {talus.length > 0 && <span className="inline-flex items-center gap-1.5"><svg width="18" height="10"><line x1="1" y1="9" x2="17" y2="1" stroke={DEB} strokeWidth={1.6} /></svg>Talus {penteTxt}</span>}
        <label className={cn('flex items-center gap-1.5', reelOk ? 'cursor-pointer' : 'opacity-50')} title={reelOk ? (absProfil ? 'Abscisses le long du profil tracé sur le plan' : 'Distances cumulées d’un sondage au suivant, d’après leurs coordonnées') : 'Coordonnées X/Y manquantes pour au moins un sondage'}><Switch checked={useReel} disabled={!reelOk} onCheckedChange={setReel} />Distances réelles</label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Relie les couches de même nature d’un sondage au suivant ; une couche absente d’un côté se termine en biseau"><Switch checked={correl} onCheckedChange={setCorrel} />Faciès corrélés</label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Plancher porté sur vide sanitaire : pas de couche de forme, un vide sous le plancher (hauteur = épaisseur de structure de la plateforme)"><Switch checked={vs} onCheckedChange={setVs} />Vide sanitaire</label>
        <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={entier} onCheckedChange={setEntier} />Sondages entiers</label>
        <Button variant="outline" size="sm" className="h-8" onClick={() => exportSvg(ref.current, 'terrassements', 'svg', project, legExport())}><Download /> SVG</Button>
        <Button variant="outline" size="sm" className="h-8" onClick={() => exportSvg(ref.current, 'terrassements', 'png', project, legExport())}><Download /> PNG</Button>
      </div>
      <PhaseBar />
      <SyncReel ok={reelOk} />
      <div ref={boite} className="overflow-x-auto bg-card scroll-thin">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Coupe des terrassements" className="max-w-none">
          {fg.defs}
          <defs>
            {([['d', DEB], ['r', REM]] as const).map(([k, c]) => (
              <pattern key={k} id={`tr-${k}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform={`rotate(${k === 'd' ? 45 : -45})`}>
                <rect width="7" height="7" fill={c} fillOpacity={0.22} /><line x1="0" y1="0" x2="0" y2="7" stroke={c} strokeWidth={1.4} strokeOpacity={0.8} />
              </pattern>
            ))}
            <pattern id="tr-cf" width="7" height="6" patternUnits="userSpaceOnUse"><rect width="7" height="6" fill="#f1f5f9" /><circle cx="1.8" cy="1.8" r="1.1" fill="none" stroke="#94a3b8" strokeWidth={0.7} /><circle cx="5.2" cy="4.4" r="0.9" fill="#94a3b8" /></pattern>
            <pattern id="tr-gb" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#cbd5e1" /><circle cx="2" cy="2" r="1" fill="#64748b" /><circle cx="6" cy="5.5" r="1.4" fill="none" stroke="#64748b" strokeWidth={0.7} /><circle cx="5" cy="1.5" r="0.5" fill="#64748b" /></pattern>
            <pattern id="tr-s" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#e7e5e4" /><circle cx="3" cy="3" r="0.9" fill="#78716c" /></pattern>
            {phase >= 2 && <mask id="tr-exc" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
              <rect x={0} y={0} width={W} height={H} fill="#fff" />
              {excav.map((d, i) => <path key={i} d={d} fill="#000" />)}
              {phase >= 3 && purgeD.map((d, i) => <path key={'mp' + i} d={d} fill="#000" />)}
              {fouilles.map((f, i) => <rect key={'mf' + i} {...f} fill="#000" />)}
            </mask>}
            {fouilles.length > 0 && <mask id="tr-fou" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
              <rect x={0} y={0} width={W} height={H} fill="#fff" />
              {fouilles.map((f, i) => <rect key={i} {...f} fill="#000" />)}
            </mask>}
            <clipPath id="tr-clip"><rect x={0} y={0} width={W} height={Y(zBot)} /></clipPath>
          </defs>
          <text x={ML - 8} y={MT - 10} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">NGF</text>
          {ticks.map((z) => <g key={z}><line x1={ML - 4} x2={W - MR} y1={Y(z)} y2={Y(z)} stroke="hsl(var(--border))" /><text x={ML - 8} y={Y(z) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{fmtNum(z, 0)}</text></g>)}
          <g mask={phase >= 2 ? 'url(#tr-exc)' : undefined}><g clipPath="url(#tr-clip)" pointerEvents="none">{correlNodes}</g></g>
          <g mask={fouilles.length > 0 ? 'url(#tr-fou)' : undefined}>{zones.filter((z) => vis(z.ph) && !(sansVides && z.ph === 2)).map((z) => z.n)}</g>
          {vis(3) && purgeD.length > 0 && <g clipPath="url(#tr-clip)" mask={fouilles.length > 0 ? 'url(#tr-fou)' : undefined}>{purgeD.map((d, i) => <path key={'pg' + i} d={d} fill="url(#tr-s)" stroke={DEB} strokeWidth={1.2} strokeDasharray="3 2" strokeLinejoin="round"><title>{purgeTitre}</title></path>)}</g>}
          {useReel && <g>
            <line x1={XV[0]} x2={XV[n - 1]} y1={Y(zBot) + 10} y2={Y(zBot) + 10} stroke="hsl(var(--border))" />
            {ticksD.map((d) => <g key={'d' + d}><line x1={XV[0] + d * sc} x2={XV[0] + d * sc} y1={Y(zBot) + 7} y2={Y(zBot) + 13} stroke="hsl(var(--muted-foreground))" /><text x={XV[0] + d * sc} y={Y(zBot) + 25} textAnchor="middle" fontSize={9.5} fill="hsl(var(--muted-foreground))">{fmtNum(d, pasD < 1 ? 1 : 0)}</text></g>)}
            <text x={XV[n - 1] + 8} y={Y(zBot) + 25} fontSize={9.5} fill="hsl(var(--muted-foreground))">m</text>
            {XV.map((x, k) => <g key={'v' + k}>{Math.abs(XS[k] - x) > 1 && <line x1={x} y1={Y(zBot) + 10} x2={XS[k]} y2={Y(zBot) + 3} stroke="hsl(var(--muted-foreground))" strokeWidth={0.8} />}<circle cx={x} cy={Y(zBot) + 10} r={2.2} fill={FDN}><title>{`${L[k].sd.name} : ${fmtNum(a0[k] - a0[0], 1)} m`}</title></circle></g>)}
          </g>}
          {L.map((l, k) => (
            <g key={l.sd.id}>
              <g mask={phase >= 2 ? 'url(#tr-exc)' : undefined}><g clipPath="url(#tr-clip)">{[...l.sd.strata].filter((s) => s.base > s.top).map((s) => { const c = project.layers.find((q) => q.id === s.layerId)?.color ?? '#ccc'; return <rect key={s.id} x={xc(k) - CW / 2} y={Y((l.tn as number) - s.top)} width={CW} height={(s.base - s.top) * pxm} fill={c} stroke="#475569" strokeWidth={0.6}><title>{`${project.layers.find((q) => q.id === s.layerId)?.name ?? ''} · ${f2(s.top)} à ${f2(s.base)} m`}</title></rect> })}{[...l.sd.strata].filter((s) => s.base > s.top && fg.has(s.layerId)).map((s) => <rect key={'f' + s.id} x={xc(k) - CW / 2} y={Y((l.tn as number) - s.top)} width={CW} height={(s.base - s.top) * pxm} fill={fg.fill(s.layerId)} pointerEvents="none" />)}</g></g>
              {!entier && (l.tn as number) - depthMax(l.sd) < zBot && <path d={`M${xc(k) - CW / 2 - 3},${Y(zBot) - 3} l${CW / 2 + 3},6 l${CW / 2 + 3},-6`} fill="none" stroke="#475569" strokeWidth={1} />}
              {l.nappeSrc !== 'mesuree' || l.zNappe === null || l.zNappe < zBot ? null : <path d={`M${xc(k) + CW / 2 + 2},${Y(l.zNappe) - 7} l10,0 l-5,7 z`} fill="#2563eb"><title>{`Nappe ${f2(l.zNappe)} NGF`}</title></path>}
              {lane[k] === null ? <text x={xc(k)} y={ecart(k) < 44 && k % 2 ? 40 : 22} textAnchor="middle" fontSize={11} fontWeight={600} fill="hsl(var(--foreground))" style={{ cursor: 'pointer' }} onClick={() => ouvrir(l.sd.id)}>{l.sd.name}<title>{[`TN ${f2(l.tn as number)}`, l.deblai ? `déblai ${f2(l.deblai)} m` : l.remblai ? `remblai ${f2(l.remblai)} m` : '', l.purge ? `purge ${f2(l.purge)} m` : '', l.blindage.length ? 'blindage' : '', l.manque ?? ''].filter(Boolean).join(' · ') + ' · clic : ouvrir le sondage'}</title></text> : <g transform={`translate(0,${(lane[k] ?? 0) * LANE})`}>
              <text x={xc(k)} y={22} textAnchor="middle" fontSize={12} fontWeight={600} fill="hsl(var(--foreground))" textDecoration="underline" style={{ cursor: 'pointer' }} onClick={() => ouvrir(l.sd.id)}>{l.sd.name}<title>Ouvrir le sondage</title></text>
              <text x={xc(k)} y={35} textAnchor="middle" fontSize={9.5} fill="hsl(var(--muted-foreground))">TN {f2(l.tn as number)}</text>
              {l.deblai !== null && (l.deblai > 0
                ? <text x={xc(k)} y={50} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={DEB}>Déblai {f2(l.deblai)} m</text>
                : (l.remblai ?? 0) > 0 ? <text x={xc(k)} y={50} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={REM}>Remblai {f2(l.remblai as number)} m</text>
                  : <text x={xc(k)} y={50} textAnchor="middle" fontSize={10.5} fill="hsl(var(--muted-foreground))">au niveau</text>)}
              {(l.purge ?? 0) > 0 && <text x={xc(k)} y={62} textAnchor="middle" fontSize={9.5} fill={DEB}>+ purge {f2(l.purge as number)} m</text>}
              {l.blindage.length > 0 && <text x={xc(k)} y={76} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={DEB}>{`⚠ blindage${l.blindage.includes('tranchee') && !l.blindage.includes('fouille') ? ' (tranchée)' : ''}`}<title>{l.blindage.map((b) => (b === 'fouille' ? `fouille de ${f2(l.fouille as number)} m` : `tranchée de fondation de ${f2(l.hFond as number)} m`)).join(' et ') + ' : au-delà du seuil, talus, blindage ou étaiement à prévoir'}</title></text>}
              {l.manque && l.zFF === null && <text x={xc(k)} y={50} textAnchor="middle" fontSize={9.5} fill="hsl(var(--muted-foreground))">{l.manque}</text>}
              </g>}
            </g>
          ))}
          {phase >= 2 && <path d={tnPath} fill="none" stroke="#78716c" strokeWidth={1.2} strokeOpacity={0.55} strokeDasharray="3 3"><title>Terrain naturel initial</title></path>}
          <path d={tnPath} fill="none" stroke="#78716c" strokeWidth={1.5} mask={phase >= 2 ? 'url(#tr-exc)' : undefined} />
          <g mask={fouilles.length > 0 ? 'url(#tr-fou)' : undefined}><g clipPath="url(#tr-clip)">{talus.filter((t) => vis(t.ph)).map((t) => t.n)}</g></g>
          {L.map((l, k) => { // travaux sous la nappe
            if (!vis(2) || !(l.sousNappe && l.sousNappe > 0) || l.zNappe === null || l.zFF === null) return null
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
            {nPts.length > 0 && (nProj ?? nPts[nPts.length - 1][1]) >= zBot && <text x={xD - 4} y={Y(nProj ?? nPts[nPts.length - 1][1]) - 4} textAnchor="end" fontSize={9.5} fontWeight={600} fill={NAP} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{`Nappe ${nProj !== null ? 'de projet ' : ''}${f2(nProj ?? nPts[nPts.length - 1][1])}`}</text>}
          </g>
          {(() => { const zn = nProj ?? (nPts.length ? Math.max(...nPts.map((q) => q[1])) : null); return zn !== null && zn < zBot && <text x={xD - 4} y={Y(zBot) - 5} textAnchor="end" fontSize={9.5} fontWeight={600} fill={NAP} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{`Nappe ${nProj !== null ? 'de projet ' : ''}${f2(zn)} NGF ↓ (sous la coupe)`}</text> })()}
          {vis(7) && L.map((l, k) => { // dallage (ou plancher porté) et couche de forme (ou vide sanitaire), poteaux reliant les fondations au dallage
            if (l.zFini === null || l.zFF === null || l.zFini - l.zFF < 0.02) return null
            const st = l.zFini - l.zFF, ed = Math.max(3 / pxm, Math.min(0.15, 0.35 * st)), sous = l.zFini - ed
            const xa = gL(k), xb = gR(k), N = 16, haut: string[] = [], bas: string[] = []
            for (let i = 0; i <= N; i++) { const x = xa + ((xb - xa) * i) / N; haut.push(`${x},${Y(sous)}`); bas.unshift(`${x},${Y(Math.min(sous, fondAt(k, x)))}`) }
            const z = zA(l), poteau = z !== null && l.zFF > z
            return <g key={'dl' + l.sd.id}>
              <polygon points={[...haut, ...bas].join(' ')} fill={vs ? '#fff' : 'url(#tr-cf)'} />
              {vs && xb - xa > 60 && st * pxm > 14 && !(k > 0 && L[k - 1].pl?.id === l.pl?.id) && <text x={(xa + xb) / 2} y={(Y(sous) + Y(l.zFF)) / 2 + 3.5} textAnchor="middle" fontSize={9} fill="#64748b">vide sanitaire</text>}
              <rect x={xa} y={Y(l.zFini)} width={xb - xa} height={ed * pxm} fill="#e2e8f0" />
              <line x1={xa} x2={xb} y1={Y(sous)} y2={Y(sous)} stroke={FDN} strokeWidth={0.8} />{/* sans joints verticaux : dallage continu d'une bande à l'autre */}
              {poteau && <rect x={xc(k) - 4} y={Y(sous)} width={8} height={(sous - l.zFF) * pxm} fill="#94a3b8" fillOpacity={0.8} stroke={FDN} strokeWidth={0.8} />}
              <title>{`${l.sd.name} : ${vs ? 'plancher porté sur vide sanitaire' : 'dallage sur couche de forme'} de ${f2(st)} m (fond de forme ${f2(l.zFF)} → niveau fini ${f2(l.zFini)})${poteau ? ', relié à la fondation' : ''}`}</title>
            </g>
          })}
          {L.map((l, k) => l.zFini !== null && l.zFF !== null && (
            <g key={'n' + l.sd.id}>
              {vis(7) ? <line x1={gL(k)} x2={gR(k)} y1={Y(l.zFini)} y2={Y(l.zFini)} stroke={FIN} strokeWidth={2.2} strokeOpacity={dragF?.bouge && dragF.id === l.pl?.id ? 0.25 : 1} />
                : <line x1={gL(k)} x2={gR(k)} y1={Y(l.zFini)} y2={Y(l.zFini)} stroke={FIN} strokeWidth={1.4} strokeOpacity={0.22} strokeDasharray="2 4"><title>{`Niveau fini projeté ${f2(l.zFini)} (réalisé en phase 7)`}</title></line>}
              {dragF?.bouge && dragF.id === l.pl?.id && <line x1={gL(k)} x2={gR(k)} y1={Y(dragF.z)} y2={Y(dragF.z)} stroke={FORCE} strokeWidth={2.2} strokeDasharray="6 3" />}
              {l.pl && vis(7) && <rect x={gL(k)} y={Y(l.zFini) - 5} width={gR(k) - gL(k)} height={10} fill="transparent" style={{ cursor: 'ns-resize', touchAction: 'none' }}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDragF({ id: l.pl!.id, z: l.zFini as number, y0: e.clientY, bouge: false }) }}
                onPointerMove={(e) => { if (dragF && dragF.id === l.pl?.id && (dragF.bouge || Math.abs(e.clientY - dragF.y0) > 3)) setDragF({ ...dragF, z: Math.round(Math.max(zBot, Math.min(zTop, zDe(e))) * 20) / 20, bouge: true }) }}
                onPointerUp={() => { if (dragF?.bouge && dragF.id === l.pl?.id) onFini(dragF.id, dragF.z); setDragF(null) }}
                onPointerCancel={() => setDragF(null)}>
                <title>{`${l.pl.nom} : glisser pour changer le niveau fini (${f2(l.zFini)})`}</title>
              </rect>}
              {vis(2) && (() => {
                // fond de forme : en déblai dès la phase 2 ; au-dessus du terrain naturel, seulement une fois remblayé (phase 4)
                const [xa, xb] = fondX(k), f = l.zFF as number
                if (!(xb > xa + 0.5)) return null
                if (vis(4)) return <line x1={xa} x2={xb} y1={Y(f)} y2={Y(f)} stroke={FIN} strokeWidth={1} strokeDasharray="4 3" />
                const N = 40, out: React.ReactNode[] = []; let d0: number | null = null
                for (let i = 0; i <= N; i++) {
                  const x = xa + ((xb - xa) * i) / N, sous = i < N && tnAt(x + (xb - xa) / N / 2) >= f - 1e-6
                  if (sous && d0 === null) d0 = x
                  if (!sous && d0 !== null) { out.push(<line key={i} x1={d0} x2={x} y1={Y(f)} y2={Y(f)} stroke={FIN} strokeWidth={1} strokeDasharray="4 3" />); d0 = null }
                }
                return <>{out}</>
              })()}
            </g>
          ))}
          {vis(5) && segAssise.length > 1 && <g>
            <path d={segAssise.join(' ')} fill="none" stroke={ASS} strokeWidth={2} strokeDasharray="0.1 4.5" strokeLinecap="round" strokeOpacity={0.85} pointerEvents="none" />
            {/* zone de survol plus large que le trait, pour l'infobulle */}
            <path d={segAssise.join(' ')} fill="none" stroke="transparent" strokeWidth={10}><title>Assise des fondations, interpolée en ligne droite entre les cotes d’assise des sondages (calculées ou forcées). Entre deux sondages, la vraie cote dépend du toit de la couche d’ancrage, inconnu à cet endroit : simple repère, à confirmer. Interrompue au droit d’un sondage sans assise.</title></path>
          </g>}
          {L.map((l, k) => {
            if (!vis(5) || l.zFF === null || (l.ancNom === null && l.zAssise === null)) return null
            const z = zA(l), forcee = l.assiseForcee || (drag?.id === l.sd.id && drag.bouge), c = forcee ? FORCE : FDN
            const zh = z ?? l.zFF, hF = z !== null ? l.zFF - z : null, trop = hF !== null && hF > hMax
            const x0 = xc(k) - CW / 2 - 8, w = CW + 16
            return (
              <g key={'f' + l.sd.id}>
                {z !== null && hF !== null && hF > 0 && <rect x={x0} y={Y(l.zFF)} width={w} height={hF * pxm} fill={vis(6) ? '#94a3b8' : sansVides ? 'none' : 'url(#tr-d)'} fillOpacity={vis(6) ? 0.5 : 1} stroke={vis(6) ? c : DEB} strokeWidth={1} strokeDasharray={vis(6) ? undefined : '4 2'}><title>{vis(6) ? `Fondation ${f2(hF)} m sous le fond de forme` : `Fouille de fondation ${f2(hF)} m sous le fond de forme`}</title></rect>}
                {vis(6) && z !== null && hF !== null && hF > hSem + 0.01 && <g>{/* au-delà de l'épaisseur max. de semelle : semelle en haut, gros béton dessous jusqu'à l'assise */}
                  <rect x={x0} y={Y(l.zFF - hSem)} width={w} height={(hF - hSem) * pxm} fill="url(#tr-gb)" stroke={c} strokeWidth={1}><title>{`Gros béton ${f2(hF - hSem)} m sous la semelle de ${f2(hSem)} m, jusqu’à l’assise ${f2(z)}`}</title></rect>
                  <line x1={x0} x2={x0 + w} y1={Y(l.zFF - hSem)} y2={Y(l.zFF - hSem)} stroke={c} strokeWidth={1.6} />
                  {w >= 30 && hSem * pxm >= 12 && <text x={xc(k)} y={(Y(l.zFF) + Y(l.zFF - hSem)) / 2 + 3} textAnchor="middle" fontSize={8} fill={FDN} pointerEvents="none">semelle</text>}
                  {w >= 30 && (hF - hSem) * pxm >= 22 && <text x={xc(k)} y={(Y(l.zFF - hSem) + Y(z)) / 2 + 3} textAnchor="middle" fontSize={8} fill={FDN} pointerEvents="none" paintOrder="stroke" stroke="#fff" strokeWidth={2.5}>gros béton</text>}
                </g>}
                {z !== null && <line x1={x0 - 4} x2={x0 + w + 4} y1={Y(z)} y2={Y(z)} stroke={c} strokeWidth={3} />}
                {z !== null && posAss[k] === 'b'
                  ? <text x={xc(k)} y={Y(z) + 14} textAnchor="middle" fontSize={9.5} fontWeight={600} fill={c} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{f2(z)}<tspan x={xc(k)} dy={11} fill={trop ? DEB : c} fontWeight={trop ? 700 : 400}>{hF !== null ? `h ${f2(hF)}` : ''}</tspan>{l.plFaible && l.plAss !== null && <tspan fill={DEB} fontWeight={700}>{` · Pl* ${f2(l.plAss)}`}<title>{`Pl* minimal ${f2(l.plAss)} MPa sous l’assise : sol de faible résistance`}</title></tspan>}</text>
                  : z !== null
                  ? <text x={posAss[k] === 'g' ? x0 - 6 : x0 + w + 6} y={Y(z) + 3.5} textAnchor={posAss[k] === 'g' ? 'end' : 'start'} fontSize={9.5} fontWeight={600} fill={c} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{f2(z)}{hF !== null && <tspan fill={trop ? DEB : c} fontWeight={trop ? 700 : 400}>{` · h ${f2(hF)}`}</tspan>}{l.plFaible && l.plAss !== null && <tspan fill={DEB} fontWeight={700}>{` · Pl* ${f2(l.plAss)}`}<title>{`Pl* minimal ${f2(l.plAss)} MPa sous l’assise : sol de faible résistance`}</title></tspan>}</text>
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
          {dragF?.bouge && (() => { const k = L.findIndex((l) => l.pl?.id === dragF.id); return k < 0 ? null : <text x={gL(k) + 3} y={Y(dragF.z) - 16} fontSize={10.5} fontWeight={700} fill={FORCE} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{`${L[k].pl?.nom ?? ''} → ${f2(dragF.z)}`}</text> })()}
          {batiments.map((b) => b.n)}
          {vis(7) && etiq.map((k) => { const l = L[k]; return <text key={'e' + k} x={gL(k) + 3} y={Y(l.zFini as number) - 4} fontSize={10} fontWeight={600} fill={FIN} paintOrder="stroke" stroke="#fff" strokeWidth={3}>{`${nomBas(l)} ${f2(l.zFini as number)}`}</text> })}
        </svg>
      </div>
      <div data-tlegende className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground">
        {used.map((l) => <span key={l.id} className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border" style={{ background: l.color }} />{l.name}</span>)}
        <span className="ml-auto">{useReel ? `Distances réelles (${absProfil ? 'le long du profil tracé' : 'cumulées entre sondages'}) · échelles horizontale et verticale différentes${XS.some((x, k) => Math.abs(x - XV[k]) > 1) ? ' · sondages trop proches écartés, position vraie marquée sur l’axe' : ''}` : 'Espacement régulier, sondages dans l’ordre de la coupe'} · TN et faciès interpolés entre sondages, à contrôler avec le levé topographique</span>
      </div>
    </Card>
  )
}

/** transmet à la pilule flottante si les distances réelles sont possibles (coordonnées connues) */
function SyncReel({ ok }: { ok: boolean }) {
  React.useEffect(() => { usePhasage.setState({ reelOk: ok }) }, [ok])
  return null
}
