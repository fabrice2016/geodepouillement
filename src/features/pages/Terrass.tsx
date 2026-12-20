import * as React from 'react'
import { ChevronDown, Copy, Download, FileSpreadsheet, Mountain, Plus, Printer, Trash2, Wand2, X } from 'lucide-react'
import { imprimerTerrass } from './terrassPrint'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, NumInput, PageHeader, Swatch } from '@/components/common'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'
import { globalSummary, groupsOf } from '@/core/calc'
import { ok, uid } from '@/core/geocore'
import { ANC_FORM, BLIND, FOISON, H_MAX, PL_MIN, TALUS, ZONE_PL, bilanPlateforme, reemploiIds, ligneTerrass, purgeIds, terrassOf, volumes, type LigneTerrass } from '@/core/terrass'
import { F_TALUS, angleTalus, penteTalus } from '@/core/talus'
import { H_ETAGE, H_SS, elevationDe, hToit, libelleElev, sousSols, zPlancherBas, type Elevation } from '@/core/elevation'
import type { Terrass } from '@/core/types'
import { OuvrageSelect, TypeSelect, useFiltreType } from '@/features/coupe/filtres'
import { useOrdreProfil } from '@/features/coupe/useOrdreProfil'
import { ProfilBouton, ProfilEncart } from '@/features/coupe/ProfilControls'
import { abscisse, centre } from '@/core/profil'
import { posOf } from '@/features/pages/Plan'
import { download, slug, stamp } from '@/lib/io'
import { useVisible } from '@/lib/useVisible'
import { cn, fmtNum } from '@/lib/utils'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { TerrassCoupe } from './TerrassCoupe'
import { AbaqueTaylorDialog } from '@/features/terrass/AbaqueTaylor'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { construireModele } from '@/features/terrass/modele'
import { TerrassPlan } from '@/features/terrass/TerrassPlan'
import { PhaseBar, PhaseFlottante } from '@/features/terrass/phasage'
import { useProjetAffiche } from '@/lib/useAffiche'
const TerrassScene3D = React.lazy(() => import('@/features/terrass/TerrassScene3D'))

const f2 = (v: number | null | undefined, d = 2) => (ok(v) ? fmtNum(v as number, d) : '—')
/** Colonnes du tableau « Au droit des sondages » : clé, en-tête à l'écran, en-tête dans Word, valeur copiée */
const pos = (v: number | null | undefined) => ((v ?? 0) > 0 ? f2(v) : '—')
const SCOL: [string, string, string, (l: LigneTerrass) => string][] = [
  ['sd', 'Sondage', 'Sondage', (l) => l.sd.name],
  ['pf', 'Plateforme', 'Plateforme', (l) => l.pl?.nom ?? '—'],
  ['tn', 'TN (NGF)', 'TN (NGF)', (l) => f2(l.tn)],
  ['fini', 'Niveau fini (NGF)', 'Niveau fini (NGF)', (l) => f2(l.zFini)],
  ['pfini', 'Prof. /TN', 'Prof. niveau fini /TN (m)', (l) => f2(l.profFini)],
  ['ff', 'Fond de forme (NGF)', 'Fond de forme (NGF)', (l) => f2(l.zFF)],
  ['pff', 'Prof. /TN', 'Prof. fond de forme /TN (m)', (l) => f2(l.profFF)],
  ['deb', 'Déblai (m)', 'Déblai (m)', (l) => pos(l.deblai)],
  ['rem', 'Remblai (m)', 'Remblai (m)', (l) => pos(l.remblai)],
  ['couche', 'Faciès au fond de forme', 'Faciès au fond de forme', (l) => l.couche ?? '—'],
  ['purge', 'Purge (m)', 'Purge (m)', (l) => pos(l.purge)],
  ['nappe', 'Nappe (NGF)', 'Nappe (NGF)', (l) => f2(l.zNappe)],
  ['mnappe', 'Marge / nappe', 'Marge fond de forme / nappe (m)', (l) => f2(l.margeNappe)],
  ['anc', 'Couche d’ancrage', 'Couche d’ancrage', (l) => (l.ancNom ? `${l.ancNom} + ${f2(l.ancH)} m` : '—')],
  ['toit', 'Toit (m/TN)', 'Toit couche d’ancrage (m/TN)', (l) => f2(l.toitAnc)],
  ['ass', 'Assise (NGF)', 'Assise (NGF)', (l) => f2(l.zAssise) + (l.assiseForcee ? ' (forcée)' : '')],
  ['pass', 'Prof. assise /TN', 'Prof. d’assise /TN (m)', (l) => f2(l.profAssise)],
  ['hfond', 'Fondation /FF', 'Fondation sous fond de forme (m)', (l) => f2(l.hFond)],
  ['mass', 'Assise / nappe', 'Marge assise / nappe (m)', (l) => f2(l.margeNappeAssise)],
  ['fouille', 'Fouille /TN', 'Fouille /TN (m)', (l) => pos(l.fouille)],
  ['talus', 'Talus (m)', 'Emprise du talus (m)', (l) => pos(l.emprise)],
  ['F', 'F talus', 'F talus', (l) => (l.paroi && (l.fouille ?? 0) > 0 ? 'soutènement' : ok(l.stab?.F) && (l.fouille ?? 0) > 0 ? `${f2(l.stab!.F)} ${l.stab!.cond ?? ''}`.trim() : '—')],
  ['sousn', 'Sous nappe', 'Sous la nappe (m)', (l) => pos(l.sousNappe)],
  ['pl', 'Pl* sous assise', 'Pl* sous assise (MPa)', (l) => f2(l.plAss)],
  ['blind', 'Blindage', 'Blindage', (l) => l.blindage.map((b) => (b === 'fouille' ? 'fouille' : 'tranchée')).join(' · ') || '—'],
]
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const SANS = '__sans'
const AUTO = '__auto'
const AUCUNE = '__aucune'
const GLOB = '__glob'

/** Modifie les terrassements du projet (annulable, Ctrl+Z) */
const editT = (fn: (t: Terrass) => void, merge?: string) =>
  useProject.getState().edit((d) => { if (!d.terrass) d.terrass = { plats: [], forc: {} }; fn(d.terrass as Terrass) }, merge ? { merge } : undefined)

/** Élévation en clair : « R+2 · 2,80 m · toit-terrasse · acrotère 32,00 NGF » */
const resumeElev = (e: Elevation | null) => (e ? `${libelleElev(e)} · ${fmtNum(e.hEt, 2)} m · ${e.toit === 'pans' ? 'deux pans · faîtage' : 'toit-terrasse · acrotère'} ${fmtNum(e.zHaut + hToit(e), 2)} NGF` : '')
const COLS: [string, (l: LigneTerrass) => string | number][] = [
  ['Sondage', (l) => l.sd.name],
  ['Ouvrage', (l) => l.sd.grp ?? ''],
  ['Plateforme', (l) => l.pl?.nom ?? ''],
  ['Cote TN (NGF)', (l) => l.tn ?? ''],
  ['Cote finie (NGF)', (l) => l.zFini ?? ''],
  ['Prof. niveau fini /TN (m)', (l) => l.profFini ?? ''],
  ['Cote fond de forme (NGF)', (l) => l.zFF ?? ''],
  ['Prof. fond de forme /TN (m)', (l) => l.profFF ?? ''],
  ['Déblai (m)', (l) => l.deblai ?? ''],
  ['Remblai (m)', (l) => l.remblai ?? ''],
  ['Faciès au fond de forme', (l) => l.couche ?? ''],
  ['Purge sous fond de forme (m)', (l) => l.purge ?? ''],
  ['Nappe (NGF)', (l) => l.zNappe ?? ''],
  ['Marge fond de forme / nappe (m)', (l) => l.margeNappe ?? ''],
  ['Couche d’ancrage', (l) => l.ancNom ?? ''],
  ['Ancrage (m)', (l) => l.ancH ?? ''],
  ['Toit couche d’ancrage (m/TN)', (l) => l.toitAnc ?? ''],
  ['Cote d’assise (NGF)', (l) => l.zAssise ?? ''],
  ['Prof. d’assise /TN (m)', (l) => l.profAssise ?? ''],
  ['Hauteur de fondation sous fond de forme (m)', (l) => l.hFond ?? ''],
  ['Marge assise / nappe (m)', (l) => l.margeNappeAssise ?? ''],
  ['Assise forcée', (l) => (l.assiseForcee ? 'oui' : '')],
  ['Nappe retenue', (l) => (l.nappeSrc === 'projet' ? 'de projet' : l.nappeSrc === 'mesuree' ? 'mesurée' : '')],
  ['Profondeur de fouille /TN (m)', (l) => l.fouille ?? ''],
  ['Emprise du talus (m)', (l) => l.emprise ?? ''],
  ['Bord de fouille', (l) => (l.zFF === null ? '' : l.paroi ? 'soutènement' : 'talus')],
  ['F talus (Taylor)', (l) => (l.stab?.F !== null && l.stab?.F !== undefined ? Math.round(l.stab.F * 100) / 100 : '')],
  ['Condition déterminante', (l) => (l.stab?.cond === 'CT' ? 'court terme' : l.stab?.cond === 'LT' ? 'long terme' : '')],
  ['Faciès déterminant', (l) => (l.stab?.cond === 'CT' ? l.stab.ct?.couche : l.stab?.cond === 'LT' ? l.stab.lt?.couche : '') ?? ''],
  ['Travaux sous la nappe (m)', (l) => l.sousNappe ?? ''],
  ['Pl* min. sous l’assise (MPa)', (l) => l.plAss ?? ''],
  ['Blindage', (l) => l.blindage.map((b) => (b === 'fouille' ? 'fouille' : 'tranchée de fondation')).join(', ')],
  ['Élévation du bâtiment', (l) => resumeElev(elevationDe(l.pl))],
  ['Remarque', (l) => [l.manque, l.noteAssise].filter(Boolean).join(' · ')],
]

/** Coefficient de sécurité du talus de fouille (Taylor) : couche et condition déterminantes en infobulle */
function StabCell({ l, fMin }: { l: LigneTerrass; fMin: number }) {
  const st = l.stab
  if (l.paroi && (l.fouille ?? 0) > 0) return <td className="whitespace-nowrap px-3 py-1.5 text-xs text-muted-foreground" title="Fouille à bord vertical : la stabilité relève du dimensionnement du soutènement, pas de Taylor">soutènement</td>
  if (!st || !((l.fouille ?? 0) > 0)) return <td className="num px-3 py-1.5 text-muted-foreground">—</td>
  const det = (c: { F: number; couche: string; N: number } | null, nom: string) => (c ? `${nom} : F = ${fmtNum(c.F, 2)} (${c.couche}, N = ${fmtNum(c.N, 3)})` : `${nom} : non vérifié`)
  const titre = [det(st.ct, 'Court terme (cu)'), det(st.lt, 'Long terme (c′, φ′)'), st.sansParam.length ? `Sans c′, φ′ ni cu : ${st.sansParam.join(', ')}` : '', (l.sousNappe ?? 0) > 0 ? 'Fouille sous la nappe : Taylor ne tient pas compte de l’eau' : ''].filter(Boolean).join('\n')
  if (st.F === null) return <td className="whitespace-nowrap px-3 py-1.5 text-xs text-[#c2410c] dark:text-orange-400" title={titre}>c′, φ′, cu à saisir</td>
  const bad = st.F < fMin - 1e-9
  return (
    <td className={cn('num whitespace-nowrap px-3 py-1.5', bad ? 'font-semibold text-[#c2410c] dark:text-orange-400' : 'text-[#15803d] dark:text-green-400')} title={titre}>
      {st.F >= 10 ? '> 10' : fmtNum(st.F, 2)} <span className="text-[11px] font-normal text-muted-foreground">{st.cond}{st.sansParam.length ? ' *' : ''}</span>
    </td>
  )
}

/** Titre de bloc pliable : chevron + titre ; l'état replié est mémorisé dans les préférences */
function usePli(id: string) {
  const plie = useUI((s) => (s.terrPlie ?? []).includes(id))
  const basculer = () => { const cur = new Set(useUI.getState().terrPlie ?? []); if (cur.has(id)) cur.delete(id); else cur.add(id); useUI.getState().set({ terrPlie: [...cur] }) }
  return { plie, basculer }
}
function TitrePli({ titre, plie, basculer }: { titre: string; plie: boolean; basculer: () => void }) {
  return (
    <button type="button" onClick={basculer} aria-expanded={!plie} title={plie ? 'Déplier le bloc' : 'Replier le bloc'} className="-ml-1 mr-auto inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-sm font-semibold hover:bg-accent">
      <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', plie && '-rotate-90')} />
      <h2>{titre}</h2>
    </button>
  )
}

export function TerrassPage() {
  const { project, list: visibles } = useVisible()
  const typVoulu = useUI((s) => s.terrTyp)
  const { types, typ, filtree } = useFiltreType(visibles, typVoulu)
  const { ordered: list, on: profOn, az } = useOrdreProfil(project, filtree)
  // distance de chaque sondage le long de la coupe (m) : abscisse sur le profil tracé, sinon cumul des distances entre sondages ; null si des coordonnées manquent
  const absc = React.useMemo(() => {
    const pts = list.map((s) => ({ id: s.id, ...posOf(project, s) }))
    if (pts.length < 2 || pts.some((q) => q.auto)) return null
    const r: Record<string, number> = {}
    if (profOn) { const c = centre(pts); pts.forEach((q) => { r[q.id] = abscisse(q, c, az) }) }
    else { let d = 0; pts.forEach((q, i) => { if (i) d += Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y); r[q.id] = d }) }
    return r
  }, [project, list, profOn, az])
  const t = terrassOf(project)
  const groupes = groupsOf(project)
  const sansOuvrage = project.sondages.some((s) => !s.grp)
  const ouvrages: [string, string][] = [...groupes.map((g) => [g, g] as [string, string]), ...(sansOuvrage || !groupes.length ? [[SANS, groupes.length ? '(sans ouvrage)' : 'Tous les sondages'] as [string, string]] : [])]
  const lignes = React.useMemo(() => list.map((s) => ligneTerrass(project, s)), [project, list])
  const [abaque, setAbaque] = React.useState(false)
  // tableau « Au droit des sondages » : colonnes masquées et sondages écartés (menu Colonnes & sondages), repris par la copie Word et l'impression
  const hideCols = useUI((st) => st.terrHideCols) ?? [], offSd = useUI((st) => st.terrOffSd) ?? []
  const v = (k: string) => !hideCols.includes(k)
  const span = (a: string, b: string) => { const i = SCOL.findIndex((c) => c[0] === a), j = SCOL.findIndex((c) => c[0] === b); return Math.max(1, SCOL.slice(i, j + 1).filter(([k]) => v(k)).length) }
  const lignesV = lignes.filter((l) => !offSd.includes(l.sd.id))
  const copyWord = async () => {
    const cols = SCOL.filter(([k]) => v(k))
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999;font-weight:bold">${esc(t)}</th>`
    const td = (t: string, i: number) => `<td style="padding:4px 8px;border:1px solid #999;text-align:${i === 0 || /couche|anc|pf|blind/.test(cols[i][0]) ? 'left' : 'center'}">${esc(t)}</td>`
    const head = cols.map((c) => c[2]), lines = lignesV.map((l) => cols.map((c) => c[3](l)))
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${head.map(th).join('')}</tr>${lines.map((r, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${r.map(td).join('')}</tr>`).join('')}</table>`
    const txt = [head, ...lines].map((r) => r.join('\t')).join('\n')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Tableau copié : collez-le dans Word', { description: `${lines.length} sondage(s), ${cols.length} colonne(s)` }) }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Tableau copié (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  const toutes = React.useMemo(() => project.sondages.map((s) => ligneTerrass(project, s)), [project])
  const purge = new Set(purgeIds(project))
  const gtrCls = React.useMemo(() => new Map(globalSummary(project, list).map((g) => [g.name.trim().toLowerCase(), g.clsPv])), [project, list])
  const reu = reemploiIds(project)
  const couches = project.layers.filter((l) => project.sondages.some((sd) => sd.strata.some((x) => x.layerId === l.id)))
  const PA = useProjetAffiche(project) // couleurs : formation en mode Stratigraphie
  // formations (colonne Formation, page Couches) : ancrage dans une formation entière ; en mode Stratigraphie, purge et
  // réemploi se cochent par formation (toutes ses couches à la fois)
  const strat = useUI((s) => (s.nomCouche ?? 'strat') === 'strat')
  const formations = React.useMemo(() => {
    const m = new Map<string, { key: string; nom: string; color: string; ids: string[] }>()
    couches.forEach((l) => { const nom = l.form?.trim() || l.name, key = nom.trim().toLowerCase(), g = m.get(key) ?? { key, nom, color: PA.layers.find((q) => q.id === l.id)?.color ?? l.color, ids: [] }; g.ids.push(l.id); m.set(key, g) })
    return [...m.values()]
  }, [couches, PA])
  const aFormations = couches.some((l) => l.form?.trim())
  const nomCouche = (id?: string) => (id?.startsWith(ANC_FORM) ? formations.find((f) => f.key === id.slice(ANC_FORM.length))?.nom ?? id.slice(ANC_FORM.length) : project.layers.find((l) => l.id === id)?.name ?? '')
  /** choix d'ancrage : formations (si saisies) puis couches */
  const choixAncrage = <>{aFormations && <SelectGroup><SelectLabel className="text-xs">Formations</SelectLabel>{formations.map((f) => <SelectItem key={f.key} value={ANC_FORM + f.key}><span className="flex items-center gap-2"><Swatch color={f.color} />{f.nom}</span></SelectItem>)}</SelectGroup>}
    <SelectGroup>{aFormations && <SelectLabel className="text-xs">Couches</SelectLabel>}{couches.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectGroup></>
  /** cases à cocher par couche, ou par formation en mode Stratigraphie (cochée si toutes ses couches le sont) */
  const casesCouches = strat && aFormations ? formations : couches.map((l) => ({ key: l.id, nom: l.name, color: l.color, ids: [l.id] }))
  const hMax = t.hMax ?? H_MAX
  // impression : la page est recopiée telle qu'affichée, on déplie donc les blocs le temps de l'impression
  // tableau des niveaux (élévation) ajouté à l'impression
  const niveauxImp = () => [{ titre: 'Élévation des bâtiments', lignes: [['Ouvrage', 'Plateforme', 'Élévation', 'Niveaux (cote des planchers, NGF)', 'Toiture (NGF)'], ...t.plats.flatMap((p) => { const e = elevationDe(p); return e ? [[p.grp || '(sans ouvrage)', p.nom, `${libelleElev(e)} · ${fmtNum(e.hEt, 2)} m`, e.niveaux.map((nv) => `${nv.nom} ${fmtNum(nv.z, 2)}`).join(' · '), `${e.toit === 'pans' ? 'égout' : 'dalle'} ${fmtNum(e.zHaut, 2)} · ${e.toit === 'pans' ? 'faîtage' : 'acrotère'} ${fmtNum(e.zHaut + hToit(e), 2)}`]] : [] })] }]
  const imprimer = () => {
    const avant = useUI.getState().terrPlie ?? []
    if (!avant.length) { imprimerTerrass(project.name, niveauxImp()); return }
    useUI.getState().set({ terrPlie: [] })
    setTimeout(() => { imprimerTerrass(project.name, niveauxImp()); setTimeout(() => useUI.getState().set({ terrPlie: avant }), 1000) }, 300)
  }
  const pPlats = usePli('plats'), pSd = usePli('sondages'), pVol = usePli('volumes'), pVues = usePli('vues')
  const hSem = t.hSem ?? 1 // épaisseur maximale de semelle (m), au-delà : gros béton
  // talus « tH pour tV » : pente stockée en H pour 1 V, hauteur de référence pour l'affichage
  const tal = t.talus ?? TALUS, tV = t.talusV ?? 1, tH = Math.round(tal * tV * 1000) / 1000, fMin = t.fTalus ?? F_TALUS
  // onglets Coupe / Vue de dessus / 3D (mémorisé) et modèle de terrain pour les deux derniers
  const [onglet, setOnglet0] = React.useState(() => localStorage.getItem('gd.terrass.onglet') ?? 'coupe')
  const setOnglet = (v: string) => { setOnglet0(v); try { localStorage.setItem('gd.terrass.onglet', v) } catch { /* stockage indisponible */ } }
  const modele = React.useMemo(() => (onglet === 'coupe' ? null : construireModele(project, toutes, (sd) => posOf(project, sd), new Set(list.map((sd) => sd.grp ?? '')))), [onglet, project, toutes, list]) // ouvrages du filtre ; terrain interpolé avec tous les sondages
  const sansXY = list.some((sd) => posOf(project, sd).auto)

  const ajouter = (grp = groupes[0] ?? '') => editT((x) => { x.plats.push({ id: uid('pf'), nom: x.plats.some((q) => q.grp === grp) ? 'Sous-sol' : 'RDC', grp, zFini: null, ep: 0.5 }) })
  const parOuvrage = () => {
    const manquants = ouvrages.map(([g]) => (g === SANS ? '' : g)).filter((g) => !t.plats.some((q) => q.grp === g))
    if (!manquants.length) { toast.info('Chaque ouvrage a déjà sa plateforme'); return }
    editT((x) => manquants.forEach((g) => x.plats.push({ id: uid('pf'), nom: 'RDC', grp: g, zFini: null, ep: 0.5 })))
    toast.success(`${manquants.length} plateforme(s) ajoutée(s) : saisissez les cotes finies`)
  }

  const rows = () => [COLS.map((c) => c[0]), ...lignes.map((l) => COLS.map((c) => c[1](l)))]
  const csv = () => {
    const q = (v: string | number) => (typeof v === 'number' ? String(v).replace('.', ',') : /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
    download('﻿' + rows().map((r) => r.map(q).join(';')).join('\r\n'), `${slug(project.name)}_terrassements_${stamp()}.csv`, 'text/csv;charset=utf-8')
    toast.success(`Tableau exporté (${lignes.length} sondages)`)
  }
  const xlsx = async () => {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows()), 'Terrassements')
    const pf = [['Ouvrage', 'Plateforme', 'Cote finie (NGF)', 'Épaisseur structure (m)', 'Fond de forme (NGF)', 'Surface (m²)', 'Sondages', 'Déblai moyen (m)', 'Remblai moyen (m)', 'Volume déblai (m³)', 'Volume remblai (m³)', 'Sous-sols', 'Hauteur de sous-sol (m)', 'Plancher le plus bas (NGF)', 'Bord de fouille', 'Élévation', 'Hauteur d’étage (m)', 'Toiture', 'Haut du dernier niveau (NGF)', 'Acrotère / faîtage (NGF)'],
      ...t.plats.map((p) => { const v = volumes(toutes, p); return [p.grp || '(sans ouvrage)', p.nom, p.zFini ?? '', p.ep, ok(p.zFini) ? Math.round(((zPlancherBas(p) as number) - p.ep) * 1000) / 1000 : '', p.surf ?? '', v.n, v.hD ?? '', v.hR ?? '', v.vD ?? '', v.vR ?? '', p.ss ?? 0, p.ss ? sousSols(p).h : '', zPlancherBas(p) ?? '', p.bord === 'paroi' ? 'soutènement' : 'talus', ...((e) => (e ? [libelleElev(e), e.hEt, e.toit === 'pans' ? 'deux pans' : 'toit-terrasse', e.zHaut, Math.round((e.zHaut + hToit(e)) * 1000) / 1000] : ['', '', '', '', '']))(elevationDe(p))] })]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pf), 'Plateformes')
    const niv = t.plats.flatMap((p) => { const e = elevationDe(p); return e ? [...e.niveaux.map((nv) => [p.grp || '(sans ouvrage)', p.nom, nv.nom, nv.z]), [p.grp || '(sans ouvrage)', p.nom, e.toit === 'pans' ? 'Égout de toiture' : 'Toiture', e.zHaut], [p.grp || '(sans ouvrage)', p.nom, e.toit === 'pans' ? 'Faîtage' : 'Acrotère', Math.round((e.zHaut + hToit(e)) * 1000) / 1000]] : [] })
    if (niv.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Ouvrage', 'Plateforme', 'Niveau', 'Cote (NGF)'], ...niv]), 'Niveaux')
    download(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), `${slug(project.name)}_terrassements_${stamp()}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    toast.success('Classeur Excel exporté')
  }

  if (!project.sondages.length) return <div className="p-3"><EmptyState icon={<Mountain />} title="Aucun sondage" description="Saisissez d’abord les sondages et leur cote de terrain naturel (NGF)." /></div>

  return (
    <div className="space-y-4 p-3">
      <PageHeader title="Terrassements" sub="rattrapage des niveaux projetés" className="sticky top-0 z-30 -mx-3 -mt-3 border-b bg-background px-3 py-2 print:static print:border-0"
        description="Pour chaque ouvrage, saisissez les plateformes projetées (RDC, sous-sol…) : cote du niveau fini et épaisseur de structure (dallage + couche de forme). Le tableau donne, au droit de chaque sondage, la hauteur de déblai ou de remblai jusqu’au fond de forme, la couche rencontrée, la purge éventuelle et la marge sur la nappe. Les volumes sont indicatifs (surface × hauteur moyenne aux sondages)."
        actions={<>
          <OuvrageSelect project={project} />
          <TypeSelect types={types} total={visibles.length} typ={typ} onChange={(v) => useUI.getState().set({ terrTyp: v })} />
          <ProfilBouton />
          <Button variant="outline" size="sm" onClick={() => void xlsx()} disabled={!t.plats.length}><FileSpreadsheet /> Excel</Button>
          <Button variant="outline" size="sm" onClick={csv} disabled={!t.plats.length}><Download /> CSV</Button>
          <Button variant="outline" size="sm" onClick={imprimer} disabled={!t.plats.length} title="Coupe, tableau des sondages et volumes, en A4 paysage (enregistrer en PDF depuis la boîte d’impression)"><Printer /> Imprimer / PDF</Button>
        </>} />
      <style>{'@media print { @page { size: A4 landscape; margin: 10mm } }'}</style>
      <PhaseFlottante />
      <ProfilEncart project={project} list={filtree} className="fixed bottom-12 right-4 print:hidden" />

      {t.plats.length > 0 && <Tabs value={onglet} onValueChange={(v) => { setOnglet(v); if (pVues.plie) pVues.basculer() }}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={pVues.basculer} aria-expanded={!pVues.plie} aria-label={pVues.plie ? 'Déplier les vues' : 'Replier les vues'} title={pVues.plie ? 'Déplier les vues' : 'Replier les vues'} className="rounded-md p-1 text-muted-foreground hover:bg-accent"><ChevronDown className={cn('h-4 w-4 transition-transform', pVues.plie && '-rotate-90')} /></button>
          <TabsList data-tonglets>
            <TabsTrigger value="coupe">Coupe</TabsTrigger>
            <TabsTrigger value="dessus">Vue de dessus</TabsTrigger>
            <TabsTrigger value="3d">3D</TabsTrigger>
          </TabsList>
        </div>
        {!pVues.plie && <>
        <TabsContent value="coupe">
          <TerrassCoupe project={project} lignes={lignes} hMax={hMax} hSem={hSem} absc={absc} absProfil={profOn} onFini={(id, z) => editT((x) => { const q = x.plats.find((pl) => pl.id === id); if (q) q.zFini = z === null ? z : Math.round((z + sousSols(q).n * sousSols(q).h) * 1000) / 1000 })} onAssise={(id, z) => editT((x) => { if (z === null) { if (x.assise) delete x.assise[id] } else (x.assise ??= {})[id] = z })} />
        </TabsContent>
        <TabsContent value="dessus">
          {modele ? <>{sansXY && <Avert />}<TerrassPlan project={project} m={modele} hSem={hSem} /></> : <SansModele />}
        </TabsContent>
        <TabsContent value="3d">
          {modele ? <>{sansXY && <Avert />}<Card className="overflow-hidden">
            <div className="border-b px-4 py-3"><h2 className="text-sm font-semibold">Bloc 3D des terrassements</h2></div>
            <PhaseBar />
            <React.Suspense fallback={<div className="grid h-[560px] place-items-center text-sm text-muted-foreground">Chargement de la 3D…</div>}>
              <TerrassScene3D project={project} m={modele} hSem={hSem} />
            </React.Suspense>
          </Card></> : <SansModele />}
        </TabsContent>
        </>}
      </Tabs>}

      <Card className="overflow-hidden">
        <div className={cn('flex flex-wrap items-center gap-2 px-4 py-3', !pPlats.plie && 'border-b')}>
          <TitrePli titre="Plateformes projetées" {...pPlats} />
          {ouvrages.length > 1 && <Button variant="outline" size="sm" onClick={parOuvrage}><Wand2 /> Une plateforme par ouvrage</Button>}
          <Button size="sm" onClick={() => ajouter()}><Plus /> Ajouter une plateforme</Button>
        </div>
        {!pPlats.plie && <>
        {!t.plats.length ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Aucune plateforme. Ajoutez-en une par ouvrage (RDC, sous-sol…) : chaque sondage prend la première plateforme de son ouvrage, sauf exception choisie dans le tableau ci-dessous.</p>
        ) : (
          <div className="overflow-x-auto" data-tprint="Plateformes projetées">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>{['Ouvrage', 'Plateforme', 'Cote finie (NGF)', 'Structure (m)', 'Sous-sols · bord de fouille', 'Fond de forme', 'Élévation', 'Surface (m²)', 'Couche d’ancrage', 'Ancrage (m)', 'Déblai · remblai moyens', 'Volumes indicatifs', ''].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {t.plats.map((p, i) => {
                  const v = volumes(toutes, p)
                  return (
                    <tr key={p.id} className="border-t">
                      <td className="px-3 py-1.5">
                        <Select value={p.grp || SANS} onValueChange={(g) => editT((x) => { x.plats[i].grp = g === SANS ? '' : g })}>
                          <SelectTrigger className="h-8 w-40 text-xs" aria-label="Ouvrage"><SelectValue /></SelectTrigger>
                          <SelectContent>{ouvrages.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-1.5"><Input className="h-8 w-32" value={p.nom} aria-label="Nom de la plateforme" onChange={(e) => editT((x) => { x.plats[i].nom = e.target.value }, 'pf-nom-' + p.id)} /></td>
                      <td className="px-3 py-1.5"><NumInput className="h-8 w-24" value={p.zFini} decimals={2} placeholder="ex. 23,60" ariaLabel="Cote finie (NGF)" onCommit={(z) => editT((x) => { x.plats[i].zFini = z })} /></td>
                      <td className="px-3 py-1.5"><NumInput className="h-8 w-20" value={p.ep} decimals={2} min={0} ariaLabel="Épaisseur de structure (m)" title="Dallage + couche de forme, sous le niveau fini" onCommit={(z) => editT((x) => { x.plats[i].ep = Math.max(0, z ?? 0) })} /></td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-xs">
                        <span className="hidden print:inline">{p.ss ? `R-${p.ss} × ${f2(sousSols(p).h)} m` : 'aucun'} · {p.bord === 'paroi' ? 'soutènement' : 'talus'}</span>
                        <div className="flex items-center gap-1 print:hidden" title="Sous-sols sous le RDC : nombre (vide = aucun) et hauteur plancher à plancher. Les terrassements (fond de forme, fouille, nappe, fondations) partent alors du plancher du dernier sous-sol. Bord de fouille : talus à la pente du projet (vérifié par Taylor) ou soutènement vertical.">
                          <span className="text-muted-foreground">R−</span>
                          <NumInput className="h-8 w-11" value={p.ss ?? null} decimals={0} min={0} max={10} placeholder="—" ariaLabel="Nombre de sous-sols" onCommit={(z) => editT((x) => { if (z === null || z <= 0) delete x.plats[i].ss; else x.plats[i].ss = Math.round(z) })} />
                          <span className="ml-1 text-muted-foreground">×</span>
                          <NumInput className="h-8 w-14" value={p.hSS ?? null} decimals={2} min={2} max={10} placeholder={f2(H_SS)} disabled={!p.ss} ariaLabel="Hauteur d’un sous-sol (m)" onCommit={(z) => editT((x) => { if (z === null || z === H_SS) delete x.plats[i].hSS; else x.plats[i].hSS = z })} />
                          <span className="text-muted-foreground">m</span>
                          <Select value={p.bord ?? 'talus'} onValueChange={(v) => editT((x) => { if (v === 'talus') delete x.plats[i].bord; else x.plats[i].bord = 'paroi' })}>
                            <SelectTrigger className="ml-1 h-8 w-32 text-xs" aria-label="Bord de la fouille"><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="talus">Talus</SelectItem><SelectItem value="paroi">Soutènement</SelectItem></SelectContent>
                          </Select>
                        </div>
                      </td>
                      <td className="num whitespace-nowrap px-3 py-1.5" title={p.ss ? `Sous le plancher du R-${p.ss} (${f2(zPlancherBas(p))} NGF)` : undefined}>{ok(p.zFini) ? `${f2((zPlancherBas(p) as number) - p.ep)} NGF` : '—'}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-xs">
                        <span className="hidden print:inline">{resumeElev(elevationDe(p)) || '—'}</span>
                        <div className="flex items-center gap-1 print:hidden" title="Bâtiment au-dessus du RDC : nombre d’étages (vide = non représenté, 0 = plain-pied), hauteur d’étage plancher à plancher et toiture. Visible en phase 8 sur la coupe, la vue de dessus et la 3D.">
                          <span className="text-muted-foreground">R+</span>
                          <NumInput className="h-8 w-11" value={p.etages ?? null} decimals={0} min={0} max={60} placeholder="—" ariaLabel="Nombre d’étages au-dessus du RDC" onCommit={(z) => editT((x) => { if (z === null) delete x.plats[i].etages; else x.plats[i].etages = Math.max(0, Math.round(z)) })} />
                          <span className="ml-1 text-muted-foreground">×</span>
                          <NumInput className="h-8 w-14" value={p.hEt ?? null} decimals={2} min={2} max={10} placeholder={f2(H_ETAGE)} disabled={p.etages === undefined} ariaLabel="Hauteur d’étage (m)" onCommit={(z) => editT((x) => { if (z === null || z === H_ETAGE) delete x.plats[i].hEt; else x.plats[i].hEt = z })} />
                          <span className="text-muted-foreground">m</span>
                          <Select value={p.toit ?? 'terrasse'} disabled={p.etages === undefined} onValueChange={(v) => editT((x) => { if (v === 'terrasse') delete x.plats[i].toit; else x.plats[i].toit = 'pans' })}>
                            <SelectTrigger className="ml-1 h-8 w-28 text-xs" aria-label="Toiture"><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="terrasse">Toit-terrasse</SelectItem><SelectItem value="pans">Deux pans</SelectItem></SelectContent>
                          </Select>
                        </div>
                      </td>
                      <td className="px-3 py-1.5"><NumInput className="h-8 w-24" value={p.surf ?? null} decimals={0} min={0} placeholder="facultatif" ariaLabel="Surface (m²)" onCommit={(z) => editT((x) => { if (z === null) delete x.plats[i].surf; else x.plats[i].surf = z })} /></td>
                      <td className="px-3 py-1.5">
                        <Select value={p.ancLayer || GLOB} onValueChange={(v) => editT((x) => { if (v === GLOB) delete x.plats[i].ancLayer; else x.plats[i].ancLayer = v })}>
                          <SelectTrigger className={cn('h-8 w-48 text-xs', p.ancLayer && 'border-primary')} aria-label="Couche d’ancrage de la plateforme"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={GLOB}>{t.anc ? `Globale (${nomCouche(t.anc.layerId)})` : 'Globale (non définie)'}</SelectItem>
                            {choixAncrage}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-1.5"><NumInput className="h-8 w-20" value={p.ancH ?? null} decimals={2} min={0} placeholder={t.anc ? f2(t.anc.h) : '0,30'} ariaLabel="Hauteur d’ancrage de la plateforme (m)" title="Vide = hauteur d’ancrage globale" onCommit={(z) => editT((x) => { if (z === null) delete x.plats[i].ancH; else x.plats[i].ancH = z })} /></td>
                      <td className="num whitespace-nowrap px-3 py-1.5 text-xs">{v.n ? <>D {f2(v.hD)} · R {f2(v.hR)} m <span className="text-muted-foreground">({v.n} sond.)</span></> : <span className="text-muted-foreground">—</span>}</td>
                      <td className="num whitespace-nowrap px-3 py-1.5 text-xs">{v.vD !== null ? <>D ≈ {f2(v.vD, 0)} · R ≈ {f2(v.vR, 0)} m³</> : <span className="text-muted-foreground">{v.n ? 'surface à saisir' : '—'}</span>}</td>
                      <td className="px-2 py-1.5 text-right"><Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Supprimer la plateforme ${p.nom}`} onClick={() => editT((x) => { x.plats.splice(i, 1); Object.keys(x.forc).forEach((k) => { if (x.forc[k] === p.id) delete x.forc[k] }) })}><Trash2 /></Button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-4 py-3 text-xs">
          <span className="font-medium">Ancrage des fondations (par défaut) :</span>
          <Select value={t.anc?.layerId || AUCUNE} onValueChange={(v) => editT((x) => { if (v === AUCUNE) delete x.anc; else x.anc = { layerId: v, h: x.anc?.h ?? 0.3 } })}>
            <SelectTrigger className="h-8 w-56 text-xs" aria-label="Couche d’ancrage globale"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={AUCUNE}>Aucune couche d’ancrage</SelectItem>
              {choixAncrage}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground">ancrage dans la couche</span>
          <NumInput className="h-8 w-16 border-input" value={t.anc?.h ?? 0.3} decimals={2} min={0} disabled={!t.anc} ariaLabel="Hauteur d’ancrage globale (m)" onCommit={(z) => editT((x) => { if (x.anc) x.anc.h = Math.max(0, z ?? 0) })} /><span>m</span>
          <span className="ml-3 text-muted-foreground">alerte si fondation sous le fond de forme &gt;</span>
          <NumInput className="h-8 w-16 border-input" value={hMax} decimals={2} min={0} ariaLabel="Seuil de hauteur de fondation (m)" onCommit={(z) => editT((x) => { if (z === null) delete x.hMax; else x.hMax = z })} /><span>m</span>
          <span className="ml-3 text-muted-foreground" title="Au-delà de cette épaisseur, la fondation est dessinée en deux parties : la semelle en haut, le gros béton dessous jusqu’à l’assise">épaisseur max. de semelle</span>
          <NumInput className="h-8 w-16 border-input" value={hSem} decimals={2} min={0.1} ariaLabel="Épaisseur maximale de semelle (m)" onCommit={(z) => editT((x) => { if (z === null || z <= 0) delete x.hSem; else x.hSem = z })} /><span>m</span>
          {Object.keys(t.assise ?? {}).length > 0 && <Button variant="ghost" size="sm" className="ml-auto h-8" onClick={() => editT((x) => { delete x.assise })}><X /> Effacer les {Object.keys(t.assise ?? {}).length} assise(s) forcée(s)</Button>}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t px-4 py-3 text-xs">
          <span className="font-medium">Nappe et fouilles</span>
          <span className="ml-2 text-muted-foreground">nappe de projet</span>
          <NumInput className="h-8 w-24 border-input" value={t.nappeProj ?? null} decimals={2} placeholder="mesurée" ariaLabel="Cote de nappe de projet (NGF)" title="Ex. niveau des plus hautes eaux : remplace la nappe mesurée dans les sondages. Vide = nappe mesurée." onCommit={(z) => editT((x) => { if (z === null) delete x.nappeProj; else x.nappeProj = z })} /><span>NGF</span>
          <span className="ml-3 text-muted-foreground">talus de fouille</span>
          <NumInput className="h-8 w-14 border-input" value={tH} decimals={2} min={0.05} ariaLabel="Talus : longueur horizontale" title="Longueur horizontale du talus pour la hauteur verticale saisie à côté : 3 H pour 2 V = talus à 3/2" onCommit={(z) => editT((x) => { if (z === null || z <= 0) { delete x.talus; return } x.talus = z / tV })} /><span>H pour</span>
          <NumInput className="h-8 w-14 border-input" value={tV} decimals={2} min={0.05} ariaLabel="Talus : hauteur verticale" title="Hauteur verticale de référence : la longueur horizontale est conservée, la pente change" onCommit={(z) => editT((x) => { if (z === null || z <= 0) return; x.talus = tH / z; if (z === 1) delete x.talusV; else x.talusV = z })} /><span>V</span>
          <span className="num rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground" title="Angle du talus sur l’horizontale et pente">β = {fmtNum(angleTalus(tal), 1)}° · {fmtNum(penteTalus(tal), 0)} %</span>
          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setAbaque(true)} title="Abaque de Taylor-Biarez : pente admissible, coefficient de sécurité et hauteur maximale d’un talus homogène"><Mountain /> Abaque Taylor-Biarez</Button>
          <AbaqueTaylorDialog open={abaque} onOpenChange={setAbaque} beta={angleTalus(tal)} fs={fMin} hDefaut={Math.max(0, ...lignesV.map((l) => l.fouille ?? 0))} onApply={(h) => editT((x) => { x.talus = h })} />
          <span className="ml-3 text-muted-foreground" title="Coefficient de sécurité minimal des talus, vérifiés par la méthode de Taylor (court terme en cu, long terme en c′, φ′)">F mini des talus</span>
          <NumInput className="h-8 w-14 border-input" value={fMin} decimals={2} min={1} ariaLabel="Coefficient de sécurité minimal des talus" onCommit={(z) => editT((x) => { if (z === null || z === F_TALUS) delete x.fTalus; else x.fTalus = z })} />
          <span className="ml-3 text-muted-foreground">alerte blindage au-delà de</span>
          <NumInput className="h-8 w-16 border-input" value={t.blind ?? BLIND} decimals={2} min={0} ariaLabel="Seuil d’alerte de blindage (m)" title="Profondeur de fouille ou de tranchée de fondation au-delà de laquelle on signale : talus, blindage ou étaiement à prévoir" onCommit={(z) => editT((x) => { if (z === null || z === BLIND) delete x.blind; else x.blind = z })} /><span>m</span>
          <span className="ml-3 text-muted-foreground">alerte si Pl* sous l’assise &lt;</span>
          <NumInput className="h-8 w-16 border-input" value={t.plMin ?? PL_MIN} decimals={2} min={0} ariaLabel="Seuil d’alerte sur le Pl* (MPa)" title={`Plus petit Pl* mesuré entre l’assise et ${fmtNum(ZONE_PL, 2)} m dessous (essais pressiométriques du sondage)`} onCommit={(z) => editT((x) => { if (z === null || z === PL_MIN) delete x.plMin; else x.plMin = z })} /><span>MPa</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-3 text-xs">
          <span className="text-muted-foreground">{strat && aFormations ? 'Formations' : 'Faciès'} à purger sous le fond de forme :</span>
          {casesCouches.map((g) => { const n = g.ids.filter((id) => purge.has(id)).length
            return (
            <label key={g.key} className="flex cursor-pointer items-center gap-1.5" title={g.ids.length > 1 ? g.ids.map((id) => project.layers.find((l) => l.id === id)?.name).join(', ') : undefined}>
              <Checkbox checked={n === g.ids.length ? true : n ? 'indeterminate' : false} onCheckedChange={(b) => editT((x) => { const s = new Set(purgeIds(project)); g.ids.forEach((id) => (b ? s.add(id) : s.delete(id))); x.purge = [...s] })} />
              <Swatch color={g.color} />{g.nom}
            </label>
          ) })}
        </div>
        </>}
      </Card>

      {t.plats.length > 0 && <>
        <Card className="overflow-hidden">
          <div className={cn('flex items-center gap-2 px-4 py-3', !pSd.plie && 'border-b')}>
            <TitrePli titre="Au droit des sondages" {...pSd} />
            <span className="text-xs text-muted-foreground">Déblai et remblai jusqu’au fond de forme · profondeurs comptées depuis le TN</span>
            {!pSd.plie && <>
              <ColsTestsMenu label="Colonnes & sondages" testsTitle="Sondages pris en compte" cols={SCOL.map(([k, h, w]) => [k, h === w ? h : `${h} · ${w}`])} hiddenCols={hideCols} onCols={(x) => useUI.getState().set({ terrHideCols: x })}
                tests={lignes.map((l) => [l.sd.id, l.sd.grp ? `${l.sd.name} · ${l.sd.grp}` : l.sd.name])} offTests={offSd} onTests={(x) => useUI.getState().set({ terrOffSd: x })} />
              <Button size="sm" variant="outline" onClick={() => void copyWord()} disabled={!lignesV.length}><Copy /> Copier pour Word</Button>
            </>}
          </div>
          {!pSd.plie && <>
          <div className="overflow-x-auto" data-tprint="Au droit des sondages">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>{SCOL.filter(([k]) => v(k)).map(([, h], i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {lignesV.map((l) => {
                  const forc = t.forc[l.sd.id]
                  return (
                    <tr key={l.sd.id} className="border-t">
                      {v('sd') && <td className="whitespace-nowrap px-3 py-1.5 font-medium">{l.sd.name}{l.sd.grp && <span className="ml-1 text-xs font-normal text-muted-foreground">{l.sd.grp}</span>}</td>}
                      {v('pf') && <td className="px-3 py-1.5">
                        <Select value={forc === undefined ? AUTO : forc || AUCUNE} onValueChange={(v) => editT((x) => { if (v === AUTO) delete x.forc[l.sd.id]; else x.forc[l.sd.id] = v === AUCUNE ? '' : v })}>
                          <SelectTrigger className={cn('h-8 w-40 text-xs', forc !== undefined && 'border-primary')} aria-label={`Plateforme de ${l.sd.name}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={AUTO}>{(() => { const a = t.plats.find((q) => q.grp === (l.sd.grp ?? '')); return a ? `${a.nom} (ouvrage)` : 'Aucune (ouvrage)' })()}</SelectItem>
                            {t.plats.map((p) => <SelectItem key={p.id} value={p.id}>{p.nom}{p.grp ? ` · ${p.grp}` : ''}</SelectItem>)}
                            <SelectItem value={AUCUNE}>Aucune</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>}
                      {l.manque && l.zFF === null && l.tn === null ? <td colSpan={span('tn', 'blind')} className="px-3 py-1.5 text-xs text-muted-foreground">{l.manque}</td> : <>
                        {v('tn') && <td className="num px-3 py-1.5">{f2(l.tn)}</td>}
                        {v('fini') && <td className="num px-3 py-1.5">{f2(l.zFini)}</td>}
                        {v('pfini') && <td className="num px-3 py-1.5">{f2(l.profFini)}</td>}
                        {v('ff') && <td className="num px-3 py-1.5">{f2(l.zFF)}</td>}
                        {v('pff') && <td className="num px-3 py-1.5">{f2(l.profFF)}</td>}
                        {l.manque ? <td colSpan={span('deb', 'blind')} className="px-3 py-1.5 text-xs text-muted-foreground">{l.manque}</td> : <>
                          {v('deb') && <td className={cn('num px-3 py-1.5', (l.deblai ?? 0) > 0 && 'font-semibold text-[#c2410c] dark:text-orange-400')}>{(l.deblai ?? 0) > 0 ? f2(l.deblai) : '—'}</td>}
                          {v('rem') && <td className={cn('num px-3 py-1.5', (l.remblai ?? 0) > 0 && 'font-semibold text-[#15803d] dark:text-green-400')}>{(l.remblai ?? 0) > 0 ? f2(l.remblai) : '—'}</td>}
                          {v('couche') && <td className="px-3 py-1.5 text-xs">{l.coucheId ? <span className="inline-flex items-center gap-1.5"><Swatch color={PA.layers.find((q) => q.id === l.coucheId)?.color ?? '#999'} />{l.couche}{(l.remblai ?? 0) > 0 && <span className="text-muted-foreground">(sous remblai)</span>}</span> : l.couche ?? '—'}</td>}
                          {v('purge') && <td className={cn('num px-3 py-1.5', (l.purge ?? 0) > 0 && 'font-semibold text-[#c2410c] dark:text-orange-400')}>{(l.purge ?? 0) > 0 ? f2(l.purge) : '—'}</td>}
                          {v('nappe') && <td className="num px-3 py-1.5">{f2(l.zNappe)}</td>}
                          {v('mnappe') && <td className={cn('num px-3 py-1.5', l.margeNappe !== null && l.margeNappe < 0.5 && 'font-semibold text-[#c2410c] dark:text-orange-400')} title={l.margeNappe !== null && l.margeNappe < 0.5 ? 'Fond de forme à moins de 0,50 m de la nappe, ou sous la nappe' : undefined}>{l.margeNappe !== null ? `${l.margeNappe >= 0 ? '+' : ''}${f2(l.margeNappe)}` : '—'}</td>}
                          {l.ancNom === null && !l.assiseForcee ? <td colSpan={span('anc', 'mass')} className="px-3 py-1.5 text-xs text-muted-foreground">{t.plats.length ? 'couche d’ancrage à choisir' : ''}</td> : <>
                            {v('anc') && <td className="whitespace-nowrap px-3 py-1.5 text-xs">{l.ancNom ? <>{l.ancNom} <span className="text-muted-foreground">+ {f2(l.ancH)} m</span></> : '—'}</td>}
                            {v('toit') && <td className="num px-3 py-1.5">{f2(l.toitAnc)}</td>}
                            {v('ass') && <td className="num whitespace-nowrap px-3 py-1.5">
                              {l.zAssise !== null ? <span className={cn(l.assiseForcee && 'font-semibold text-primary')} title={l.assiseForcee ? 'Cote d’assise forcée sur la coupe' : undefined}>{f2(l.zAssise)}</span> : <span className="text-xs text-[#c2410c] dark:text-orange-400">{l.noteAssise ?? '—'}</span>}
                              {l.assiseForcee && <button type="button" className="ml-1 rounded p-0.5 text-muted-foreground hover:bg-accent" aria-label={`Revenir à l’assise calculée pour ${l.sd.name}`} title="Revenir à l’assise calculée" onClick={() => editT((x) => { if (x.assise) delete x.assise[l.sd.id] })}><X className="h-3 w-3" /></button>}
                              {l.zAssise !== null && l.noteAssise && <div className="text-[11px] text-[#c2410c] dark:text-orange-400">{l.noteAssise}</div>}
                            </td>}
                            {v('pass') && <td className="num px-3 py-1.5">{f2(l.profAssise)}</td>}
                            {v('hfond') && <td className={cn('num px-3 py-1.5', l.hFond !== null && l.hFond > hMax && 'font-semibold text-[#c2410c] dark:text-orange-400')} title={l.hFond !== null && l.hFond > hMax ? `Plus de ${f2(hMax)} m sous le fond de forme : puits, gros béton ou fondations profondes ?` : undefined}>{f2(l.hFond)}</td>}
                            {v('mass') && <td className={cn('num px-3 py-1.5', l.margeNappeAssise !== null && l.margeNappeAssise < 0.5 && 'font-semibold text-[#c2410c] dark:text-orange-400')} title={l.margeNappeAssise !== null && l.margeNappeAssise < 0.5 ? 'Assise à moins de 0,50 m de la nappe, ou sous la nappe' : undefined}>{l.margeNappeAssise !== null ? `${l.margeNappeAssise >= 0 ? '+' : ''}${f2(l.margeNappeAssise)}` : '—'}</td>}
                          </>}
                          {v('fouille') && <td className="num px-3 py-1.5">{(l.fouille ?? 0) > 0 ? f2(l.fouille) : '—'}</td>}
                          {v('talus') && <td className="num px-3 py-1.5" title={(l.emprise ?? 0) > 0 ? 'Emprise horizontale du talus depuis le pied de fouille' : undefined}>{(l.emprise ?? 0) > 0 ? f2(l.emprise) : '—'}</td>}
                          {v('F') && <StabCell l={l} fMin={fMin} />}
                          {v('sousn') && <td className={cn('num px-3 py-1.5', (l.sousNappe ?? 0) > 0 && 'font-semibold text-[#1d4ed8] dark:text-blue-400')} title={(l.sousNappe ?? 0) > 0 ? `Travaux ${f2(l.sousNappe)} m sous la nappe${l.nappeSrc === 'projet' ? ' de projet' : ''} : rabattement ou épuisement à prévoir` : undefined}>{l.sousNappe === null ? '—' : l.sousNappe > 0 ? f2(l.sousNappe) : 'hors d’eau'}</td>}
                          {v('pl') && <td className={cn('num px-3 py-1.5', l.plFaible && 'font-semibold text-[#c2410c] dark:text-orange-400')} title={l.plAss !== null ? `${l.plN} mesure(s) entre l’assise et ${fmtNum(ZONE_PL, 2)} m dessous${l.plFaible ? ' : sol de faible résistance sous l’assise' : ''}` : l.zAssise !== null ? 'Pas d’essai pressiométrique sous l’assise dans ce sondage' : undefined}>{f2(l.plAss)}</td>}
                          {v('blind') && <td className="whitespace-nowrap px-3 py-1.5 text-xs font-semibold text-[#c2410c] dark:text-orange-400">{l.blindage.map((b) => (b === 'fouille' ? 'fouille' : 'tranchée')).join(' · ') || <span className="font-normal text-muted-foreground">—</span>}</td>}
                        </>}
                      </>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>}
        </Card>

        <Card className="overflow-hidden">
          <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-xs', !pVol.plie && 'border-b')}>
            <TitrePli titre="Volumes par nature de sol et bilan" {...pVol} />
            <span className="text-muted-foreground">foisonnement</span>
            <NumInput className="h-8 w-16 border-input" value={t.foison ?? FOISON} decimals={2} min={1} ariaLabel="Coefficient de foisonnement" title="Volume transporté = volume en place × coefficient (1,25 par défaut)" onCommit={(z) => editT((x) => { if (z === null || z === FOISON) delete x.foison; else x.foison = z })} />
          </div>
          {!pVol.plie && <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 text-xs">
            <span className="text-muted-foreground">Réutilisables en remblai :</span>
            {casesCouches.map((g) => { const n = g.ids.filter((id) => reu.has(id)).length, cls = [...new Set(g.ids.map((id) => gtrCls.get((project.layers.find((l) => l.id === id)?.name ?? '').trim().toLowerCase())).filter(Boolean))].join(', ')
              return (
              <label key={g.key} className="flex cursor-pointer items-center gap-1.5" title={g.ids.length > 1 ? g.ids.map((id) => project.layers.find((l) => l.id === id)?.name).join(', ') : undefined}>
                <Checkbox checked={n === g.ids.length ? true : n ? 'indeterminate' : false} onCheckedChange={(b) => editT((x) => { const s = reemploiIds(project); g.ids.forEach((id) => (b ? s.add(id) : s.delete(id))); x.reemploi = [...s] })} />
                <Swatch color={g.color} />{g.nom}{cls && <span className="text-muted-foreground">({cls})</span>}
              </label>
            ) })}
            {t.reemploi && <Button variant="ghost" size="sm" className="h-7" onClick={() => editT((x) => { delete x.reemploi })}>Par défaut</Button>}
          </div>
          <div className="overflow-x-auto" data-tprint="Volumes par nature de sol et bilan">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>{['Plateforme', 'Faciès', 'GTR (PV)', 'Réemploi', 'Déblai moyen (m)', 'Volume en place (m³)', 'Purge moyenne (m)', 'Volume purgé (m³)'].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {t.plats.map((pl) => {
                  const b = bilanPlateforme(project, lignes, pl)
                  if (!b.n) return <tr key={pl.id} className="border-t"><td className="px-3 py-1.5 font-medium">{pl.nom}</td><td colSpan={7} className="px-3 py-1.5 text-xs text-muted-foreground">aucun sondage calculé sur cette plateforme</td></tr>
                  return (
                    <React.Fragment key={pl.id}>
                      {b.couches.map((c, i) => { const L0 = PA.layers.find((q) => q.id === c.layerId)
                        return <tr key={c.layerId} className={cn(i === 0 && 'border-t')}>
                          <td className="px-3 py-1.5 font-medium">{i === 0 ? <>{pl.nom}<span className="ml-1 text-xs font-normal text-muted-foreground">{b.n} sondage(s){ok(pl.surf) ? ` · ${f2(pl.surf, 0)} m²` : ''}</span></> : ''}</td>
                          <td className="px-3 py-1.5 text-xs"><span className="inline-flex items-center gap-1.5"><Swatch color={L0?.color ?? '#999'} />{L0?.name ?? '?'}</span></td>
                          <td className="px-3 py-1.5 text-xs">{gtrCls.get((L0?.name ?? '').trim().toLowerCase()) ?? '—'}</td>
                          <td className={cn('px-3 py-1.5 text-xs', c.reemploi ? 'text-[#15803d] dark:text-green-400' : 'text-[#c2410c] dark:text-orange-400')}>{c.reemploi ? 'réutilisable' : 'à évacuer'}</td>
                          <td className="num px-3 py-1.5">{c.h > 0 ? f2(c.h) : '—'}</td>
                          <td className="num px-3 py-1.5">{c.vol !== null && c.h > 0 ? f2(c.vol, 0) : '—'}</td>
                          <td className="num px-3 py-1.5">{c.hp > 0 ? f2(c.hp) : '—'}</td>
                          <td className="num px-3 py-1.5">{c.volP !== null && c.hp > 0 ? f2(c.volP, 0) : '—'}</td>
                        </tr> })}
                      <tr className="bg-muted/30 text-xs">
                        <td className="px-3 py-1.5" />
                        <td colSpan={7} className="px-3 py-1.5">{b.reutil === null ? <span className="text-muted-foreground">Saisissez la surface de la plateforme pour obtenir les volumes et le bilan.</span> : <span className="flex flex-wrap gap-x-5 gap-y-1">
                          <span>Réutilisable : <b className="num">{f2(b.reutil, 0)} m³</b></span>
                          <span>Besoin en remblai (remblai + comblement des purges) : <b className="num">{f2(b.besoin, 0)} m³</b></span>
                          <span className={cn((b.solde as number) < 0 ? 'text-[#c2410c] dark:text-orange-400' : 'text-[#15803d] dark:text-green-400')}>{(b.solde as number) >= 0 ? 'Excédent' : 'Déficit (apport)'} : <b className="num">{f2(Math.abs(b.solde as number), 0)} m³</b></span>
                          <span>À évacuer : <b className="num">{f2(b.evac, 0)} m³</b> en place</span>
                          <span>Transport (foisonné) : <b className="num">{f2(b.transport, 0)} m³</b></span>
                        </span>}</td>
                      </tr>
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">Épaisseurs moyennes aux sondages de chaque plateforme × surface saisie : ordre de grandeur, à affiner avec un modèle de terrain. Les couches à purger sont évacuées ; transport = (à évacuer + excédent réutilisable) × foisonnement. Classe GTR : la plus fréquente sur les PV de granulométrie de la couche.</p>
          </>}
        </Card>
      </>}
    </div>
  )
}

function Avert() {
  return <p className="mb-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">Certains sondages n’ont pas de coordonnées : ils sont placés automatiquement, la vue est indicative. Renseignez leurs X / Y ou placez-les sur le plan d’implantation.</p>
}
function SansModele() {
  return <Card className="px-4 py-10 text-center text-sm text-muted-foreground">Il faut au moins un sondage avec une cote de terrain naturel et une plateforme projetée (niveau fini) pour construire la vue.</Card>
}
