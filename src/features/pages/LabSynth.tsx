import * as React from 'react'
import { Copy, Download, FlaskConical, Route } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fmtP, TEST } from '@/core/catalog'
import { globalSummary, outside } from '@/core/calc'
import { labInterp } from '@/core/labInterp'
import { AR_TXT, CLASSES, chaussee, corps, PF_TXT, STRUCT_TXT, TRAFICS, TRAFIC_TXT, VOIES, type MatCdf } from '@/core/chaussee'
import type { Layer, Voie } from '@/core/chausseeCatalogue'
import { CoupeChaussee, legendItems, MatSwatch, MiniCoupe } from '@/features/chaussee/Coupe'
import { exportSvg, svgPngUrl } from '@/features/iso/shared'
import { ETAT, GTR_NOM, gtrParCouche, pvOpt } from '@/features/raw/gtr'
import type { Project, Sondage } from '@/core/types'
import { cn } from '@/lib/utils'
import { useUI } from '@/store/ui'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'

/** Synthèse par couche des essais de laboratoire (hors agressivité) avec interprétation usuelle */
const RETENU: Record<string, string[]> = { w: ['w', 'rhod'], gamma: ['w', 'rhod'], atterberg: ['wL', 'IPc', 'IC'], vbs: ['VBS', 'ES'], granulo: ['p80', 'p2'], proctor: ['wopt'], cbr: ['IPI', 'CBR'], chimie: ['MO', 'CaCO3'], oedo: ['e0', 'Cc', 'Cs', 'sigp'], scisso: ['cu'], triax: ['cu', 'c', 'phi'], boite: ['c', 'phi'], phico: ['c', 'phi'], rc: ['Rc'], lamde: ['LA', 'MDE'], frdg: ['FR', 'DG'] }
const COLS: [string, string][] = [['Essai', 'Essai'], ['Paramètre', 'Paramètre'], ['Nb', 'Nombre de valeurs'], ['Min', 'Min'], ['Moyenne', 'Moyenne'], ['Max', 'Max'], ['Écart-type', 'Écart-type']]
export function LabSynth({ project, list }: { project: Project; list: Sondage[] }) {
  const ui = useUI()
  const off = ui.labOffTests, hid = ui.labHideCols
  const allTests = React.useMemo(() => {
    const m = new Map<string, string>()
    globalSummary(project, list).forEach((g) => g.groups.forEach((t) => { if (TEST[t.key]?.tab === 'labo' && t.key !== 'agsol' && t.key !== 'ageau') m.set(t.key, t.label) }))
    return [...m.entries()] as [string, string][]
  }, [project, list])
  const gtrC = React.useMemo(() => gtrParCouche(project, list), [project, list])
  const data = React.useMemo(() => {
    const order = project.layers.map((l) => l.name.trim().toLowerCase())
    return globalSummary(project, list)
      .map((g) => ({ name: g.name, color: g.color, groups: g.groups.filter((t) => TEST[t.key]?.tab === 'labo' && t.key !== 'agsol' && t.key !== 'ageau' && !off.includes(t.key)), interp: labInterp(g.groups.filter((t) => TEST[t.key]?.tab === 'labo' && !off.includes(t.key)), g.clsPvs, gtrC.get(g.name.trim().toLowerCase())) }))
      .filter((g) => g.groups.length)
      .sort((a, b) => order.indexOf(a.name.trim().toLowerCase()) - order.indexOf(b.name.trim().toLowerCase()))
  }, [project, list, off, gtrC])
  // à retenir par essai : paramètres utilisés dans l'interprétation (labInterp), moyenne par couche
  const retenu = React.useMemo(() => {
    const m = new Map<string, { label: string; rows: { id: string; l: string; vals: { name: string; color: string; txt: string }[] }[] }>()
    data.forEach((g) => g.groups.forEach((t) => {
      const ids = RETENU[t.key]
      const ps = t.params.filter((p) => p.s.n > 0 && (!ids || ids.includes(p.id))).slice(0, ids ? 9 : 2)
      if (!ps.length) return
      const e = m.get(t.key) ?? { label: t.label, rows: [] }
      ps.forEach((p) => {
        let r = e.rows.find((x) => x.id === p.id)
        if (!r) { r = { id: p.id, l: p.P.l + (p.P.u && p.P.u !== '–' ? ` (${p.P.u})` : ''), vals: [] }; e.rows.push(r) }
        r.vals.push({ name: g.name, color: g.color, txt: `${fmtP(p.s.mean, p.P)}${p.s.n > 1 ? ` [${fmtP(p.s.min, p.P)} – ${fmtP(p.s.max, p.P)}]` : ''}` })
      })
      m.set(t.key, e)
    }))
    return [...m.values()]
  }, [data])
  const nCourbes = [...gtrC.values()].reduce((a, c) => a + c.n, 0)
  // essais de laboratoire hors de toute strate (ex. échantillon à 1,0 m sous une dernière strate qui s'arrête à 0,9 m) : ils ne peuvent entrer dans aucune couche
  const hors = React.useMemo(() => list.flatMap((sd) => Object.entries(outside(sd)).filter(([k]) => TEST[k]?.tab === 'labo' && k !== 'agsol' && k !== 'ageau').map(([k, n]) => ({ sd, k, n, fond: Math.max(0, ...sd.strata.map((t) => t.base)) }))), [list])
  const horsNote = hors.length > 0 && (
    <Card className="flex items-start gap-3 border-warning/40 bg-warning/5 p-4 text-sm"><FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><div>
      <b>{hors.reduce((n, h) => n + h.n, 0)} mesure(s) de laboratoire hors des strates</b>, donc absentes de la synthèse par couche :
      <span className="text-muted-foreground"> {hors.map((h) => `${h.sd.name} : ${TEST[h.k]?.label ?? h.k} (strates jusqu’à ${h.fond.toFixed(2).replace('.', ',')} m)`).join(' · ')}.</span> Ajustez les strates du sondage (page Sondages & strates) ou la profondeur de l’échantillon.</div></Card>
  )
  const ch = ui.chaussee
  const [sel, setSel] = React.useState<{ pf: string; st: string; grp?: string } | null>(null) // structure dont la coupe est affichée
  const expRef = React.useRef<SVGSVGElement>(null) // coupe avec titre et légende, hors écran, pour l'export
  const setCh = (v: Partial<typeof ch>) => ui.set({ chaussee: { ...ch, ...v } })
  const setOver = (name: string, v: { cls?: string; etat?: string }) => setCh({ over: { ...ch.over, [name]: { ...ch.over[name], ...v } } })
  const voie = ch.voie as Voie, trs = TRAFICS[voie] ?? [], trafic = trs.includes(ch.trafic) ? ch.trafic : trs[0]
  const chs = React.useMemo(() => {
    const order = project.layers.map((l) => l.name.trim().toLowerCase())
    return globalSummary(project, list).map((g) => ({ name: g.name, color: g.color, pv: !!pvOpt(g.clsPv).cls, c: chaussee(g.groups, { ...pvOpt(g.clsPv), ...ch.over[g.name], mat: ch.mat as MatCdf, raw: gtrC.get(g.name.trim().toLowerCase()), vbs: g.vbsPv, pv: ch.over[g.name]?.cls ? [] : g.clsPvs }) })).filter((g) => g.c)
      .sort((a, b) => order.indexOf(a.name.trim().toLowerCase()) - order.indexOf(b.name.trim().toLowerCase()))
  }, [project, list, ch, gtrC])
  const copyCh = async () => {
    const rows = chs.flatMap((g) => g.c!.rows.map((r) => [g.name, `${g.c!.cls}${g.c!.etat ? ' / ' + g.c!.etat : ''}`, r.pst, r.ar, r.pf, r.cdf + r.cdfG, r.note]))
    const head = ['Couche', 'Classe GTR / état', 'PST', 'Arase', 'Plate-forme visée', 'Couche de forme', 'Remarque']
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999">${t}</th>`, td = (t: string) => `<td style="padding:4px 8px;border:1px solid #999">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${head.map(th).join('')}</tr>${rows.map((r, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${r.map(td).join('')}</tr>`).join('')}</table>`
    const txt = [head, ...rows].map((r) => r.join('\t')).join('\n')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Plate-forme copiée : collez-la dans Word') }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Plate-forme copiée (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  const ALL = ['Couche', 'Essai', 'Paramètre', 'Nb', 'Min', 'Moyenne', 'Max', 'Écart-type']
  const keep = ALL.map((h) => !hid.includes(h))
  const show = (h: string) => !hid.includes(h)
  const head = ALL.filter((_, i) => keep[i])
  const lines = data.flatMap((g) => g.groups.flatMap((t) => t.params.map((p) => [g.name, t.label, `${p.P.l}${p.P.u && p.P.u !== '–' ? ` (${p.P.u})` : ''}`, String(p.s.n), fmtP(p.s.min, p.P), fmtP(p.s.mean, p.P), fmtP(p.s.max, p.P), p.s.std === null ? '—' : fmtP(p.s.std, p.P)].filter((_, i) => keep[i]))))
  const copy = async () => {
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999">${t}</th>`, td = (t: string, i: number) => `<td style="padding:4px 8px;border:1px solid #999;text-align:${i < 3 ? 'left' : 'center'}">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${head.map(th).join('')}</tr>${lines.map((r, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${r.map(td).join('')}</tr>`).join('')}</table>` +
      data.filter((g) => g.interp.length).map((g) => `<p style="font-family:Arial;font-size:10pt"><b>${g.name}</b><br>${g.interp.map((t) => '• ' + t).join('<br>')}</p>`).join('')
    const txt = [head, ...lines].map((r) => r.join('\t')).join('\n') + '\n\n' + data.map((g) => [g.name, ...g.interp.map((t) => '• ' + t)].join('\n')).join('\n\n')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Synthèse labo copiée : collez-la dans Word') }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Synthèse copiée (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  if (!data.length) return horsNote || (
    <Card className="flex items-center gap-3 p-4 text-sm text-muted-foreground"><FlaskConical className="h-4 w-4 shrink-0" />Aucun autre essai de laboratoire (teneur en eau, granulométrie, Atterberg, VBS, œdomètre, cisaillement…) dans les sondages affichés : saisissez-les dans Mesures.</Card>
  )
  return (
    <>
    {horsNote}
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <div className="mr-auto"><div className="flex items-center gap-2 text-sm font-semibold"><FlaskConical className="h-4 w-4 text-muted-foreground" />Synthèse des autres essais de laboratoire<span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">format rapport</span></div>
          <div className="text-xs text-muted-foreground">Identification, état et mécanique par couche ; l’interprétation est reprise dans les commentaires du modèle géotechnique (page Synthèse).</div></div>
        <ColsTestsMenu cols={COLS} hiddenCols={hid} onCols={(v) => ui.set({ labHideCols: v })} tests={allTests} offTests={off} onTests={(v) => ui.set({ labOffTests: v })} />
        <Button size="sm" variant="outline" onClick={copy}><Copy /> Copier pour Word</Button>
      </div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[760px] border-t text-sm">
          <thead><tr className="bg-[#3398a8] text-white">{ALL.map((h, i) => show(h) && <th key={h} className={cn('px-3 py-2 text-xs font-semibold', i < 3 ? 'text-left' : 'text-center')}>{h}</th>)}</tr></thead>
          <tbody>
            {data.map((g) => {
              const rows = g.groups.flatMap((t) => t.params.map((p, j) => ({ t, p, first: j === 0 })))
              return (
                <React.Fragment key={g.name}>
                  {rows.map(({ t, p, first }, k) => (
                    <tr key={t.key + p.id} className={cn(k % 2 ? 'bg-card' : 'bg-muted/60', k === 0 && 'border-t-2 border-foreground/15')}>
                      {k === 0 && <td rowSpan={rows.length} className="border-r px-3 py-1.5 align-top"><span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 shrink-0 rounded-sm border" style={{ background: g.color }} />{g.name}</span></td>}
                      {show('Essai') && <td className="px-3 py-1.5 text-muted-foreground">{first ? t.label : ''}</td>}
                      {show('Paramètre') && <td className="px-3 py-1.5">{p.P.l}{p.P.u && p.P.u !== '–' ? <span className="text-muted-foreground"> ({p.P.u})</span> : null}</td>}
                      {show('Nb') && <td className="num px-3 py-1.5 text-center">{p.s.n}</td>}
                      {show('Min') && <td className="num px-3 py-1.5 text-center">{fmtP(p.s.min, p.P)}</td>}
                      {show('Moyenne') && <td className="num px-3 py-1.5 text-center font-medium">{fmtP(p.s.mean, p.P)}</td>}
                      {show('Max') && <td className="num px-3 py-1.5 text-center">{fmtP(p.s.max, p.P)}</td>}
                      {show('Écart-type') && <td className="num px-3 py-1.5 text-center">{p.s.std === null ? '—' : fmtP(p.s.std, p.P)}</td>}
                    </tr>
                  ))}
                  {g.interp.length > 0 && <tr className="bg-card"><td /><td colSpan={ALL.length} className="px-3 pb-2.5 pt-1 text-xs text-muted-foreground">{g.interp.map((t) => <div key={t}>• {t}</div>)}</td></tr>}
                </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      {retenu.length > 0 && (
        <div className="border-t px-4 py-3">
          <div className="mb-2 text-sm font-semibold">Interprétation (infos à retenir)</div>
          <div className="grid gap-x-6 gap-y-3 text-xs md:grid-cols-2">
            {retenu.map((e) => (
              <div key={e.label}>
                <div className="font-semibold text-foreground">{e.label}</div>
                {e.rows.map((r) => (
                  <div key={r.id} className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-muted-foreground">
                    <span className="text-foreground">{r.l}</span>
                    {r.vals.map((v) => <span key={v.name} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm border" style={{ background: v.color }} /><span className="num">{v.txt}</span>{r.vals.length > 1 && <span className="opacity-70">{v.name}</span>}</span>)}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-muted-foreground">Moyenne par couche [min – max]. Valeurs de chaque essai reprises dans l’interprétation par couche.</div>
        </div>
      )}
    </Card>
    {chs.length > 0 && (
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <div className="mr-auto"><div className="flex items-center gap-2 text-sm font-semibold"><Route className="h-4 w-4 text-muted-foreground" />Plate-forme et couche de forme<span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">GTR 2024 · guide chaussées</span></div>
            <div className="text-xs text-muted-foreground">Classe de sol et état hydrique (calculés, modifiables), PST, arase, plate-forme visée et épaisseur de couche de forme, par couche.</div></div>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Couche de forme<select className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={ch.mat} onChange={(e) => setCh({ mat: e.target.value })}><option value="GN">Grave naturelle / déconstruction</option><option value="MIDND">Grave de mâchefers (MIDND)</option></select></label>
          <Button size="sm" variant="outline" onClick={copyCh}><Copy /> Copier pour Word</Button>
        </div>
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[820px] border-t text-sm">
            <thead><tr className="bg-[#3398a8] text-white">{['Couche', 'Sol (GTR 2024)', 'PST', 'Arase', 'Plate-forme visée', 'Couche de forme'].map((h) => <th key={h} className="px-3 py-2 text-left text-xs font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {chs.map(({ name, color, c }) => {
                const rows = c!.rows.length ? c!.rows : [null]
                return (
                  <React.Fragment key={name}>
                    {rows.map((r, k) => (
                      <tr key={k} className={cn(k % 2 ? 'bg-card' : 'bg-muted/60', k === 0 && 'border-t-2 border-foreground/15')}>
                        {k === 0 && <td rowSpan={rows.length + 1} className="border-r px-3 py-1.5 align-top"><span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 shrink-0 rounded-sm border" style={{ background: color }} />{name}</span></td>}
                        {k === 0 && <td rowSpan={rows.length} className="px-3 py-1.5 align-top">
                          <div className="flex flex-wrap items-center gap-1"><select aria-label={`Classe GTR de ${name}`} className="h-7 rounded-md border bg-background px-1.5 text-xs font-medium" value={ch.over[name]?.cls ?? ''} onChange={(e) => setOver(name, { cls: e.target.value || undefined })}><option value="">{c!.pv ? `${c!.cls} (lue sur le PV)` : c!.auto ? `${c!.cls} (calculée)` : 'Calculée'}</option>{CLASSES.map((k) => <option key={k} value={k}>{k}</option>)}</select>
                            <select aria-label={`État hydrique de ${name}`} className="h-7 rounded-md border bg-background px-1.5 text-xs" value={ch.over[name]?.etat ?? ''} onChange={(e) => setOver(name, { etat: e.target.value || undefined })}><option value="">État : {ch.over[name]?.etat ? 'auto' : c!.etat ? `${c!.etat} (calculé)` : 'à préciser'}</option>{Object.entries(ETAT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
                          <div className="mt-1 text-xs text-muted-foreground">{GTR_NOM[c!.cls] ?? c!.nom}</div></td>}
                        {r ? (<>
                          <td className="px-3 py-1.5 font-medium">{r.pst}</td>
                          <td className="px-3 py-1.5">{r.ar}<div className="text-xs text-muted-foreground">{AR_TXT[r.ar.slice(0, 3)] ?? ''}</div></td>
                          <td className="px-3 py-1.5">{r.pf}<div className="text-xs text-muted-foreground">{PF_TXT[r.pf] ?? ''}</div></td>
                          <td className="px-3 py-1.5"><span className="num font-medium">{r.cdf}</span><span className="text-muted-foreground">{r.cdfG}</span>{r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}</td>
                        </>) : <td colSpan={4} className="px-3 py-1.5 text-muted-foreground">Hors du champ du guide : étude spécifique.</td>}
                      </tr>
                    ))}
                    <tr className="bg-card"><td colSpan={5} className="px-3 pb-2.5 pt-1 text-xs text-muted-foreground"><div>{c!.why}.{c!.autres.length ? ` Classe retenue : ${c!.cls} (hypothèse défavorable) ; autres PV de la couche : ${c!.autres.join(', ')}.` : ''}</div><div>{c!.gtxNote}.{c!.miss.length ? ` À préciser : ${c!.miss.join(', ')}.` : ''}</div></td></tr>
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">Source : guide de dimensionnement des chaussées métropolitaines (Grand Lyon, 2018), §4.2, tableaux 5 et 6 ; classes de sols du GTR 2024 ({[chs.some((g) => g.pv) && 'classe lue sur les PV du laboratoire', nCourbes > 0 && 'Dmax, Cu et passant à 2 mm lus sur les courbes granulométriques'].filter(Boolean).join(' ; ') || 'Cu et Dmax non disponibles : sous-classes S/G à préciser'}). Épaisseurs avec couche de fin réglage incluse. À vérifier par essai de plaque (NF P 94-117-1, K = EV2/EV1 &lt; 2). Le corps de chaussée dépend en plus de la vocation de la voie et du trafic.</p>
      </Card>
    )}

    {chs.length > 0 && (() => {
      const pfs = [...new Set(chs.flatMap((g) => g.c!.rows.map((r) => r.pf)).filter((p) => p in PF_TXT))]
      const STR = ['GC', 'EME', 'GB', 'GBGNT', 'GNT'] as const
      const miniOf = (o: { layers: Layer[] }) => o.layers.map((l) => ({ mat: l[0], cm: ch.zone && l[2] !== undefined ? l[2] : l[1] })).filter((l) => l.cm > 0)
      const cand = pfs.flatMap((pf) => corps(voie, pf, trafic).map((o) => ({ pf, o })))
      const pick = (sel && cand.find((c) => c.pf === sel.pf && c.o.struct === sel.st)) || cand.find((c) => !c.o.dec) || cand[0]
      const grps = pick ? chs.filter((g) => g.c!.rows.some((r) => r.pf === pick.pf)) : []
      const grp = grps.find((g) => g.name === sel?.grp) ?? grps[0]
      const row = grp?.c!.rows.find((r) => r.pf === pick?.pf)
      const cdfCm = (() => { const m = row?.cdf.match(/(\d+)\s*cm/g); return m ? parseInt(m[m.length - 1], 10) : null })()
      const cp = { layers: pick ? miniOf(pick.o) : [], forme: cdfCm, formeLabel: ch.mat === 'MIDND' ? 'MIDND' : 'grave naturelle', soilColor: grp?.color, soilLabel: grp ? `Sol support : ${grp.name}${row ? ` (${row.pst})` : ''}` : undefined, pf: pick?.pf }
      const tot = pick ? (ch.zone ? pick.o.totalZ : pick.o.total) : 0
      const titre = pick ? `Structure de chaussée : ${STRUCT_TXT[pick.o.struct].toLowerCase()} sur ${pick.pf}` : ''
      const sousTitre = `Voie ${VOIES[voie].toLowerCase()} · trafic ${trafic} (${TRAFIC_TXT[trafic]} PL/j/sens)${ch.zone ? ' · zone sensible' : ''} · chaussée ${tot} cm${cdfCm !== null ? ` + couche de forme ≈ ${cdfCm} cm` : ''}`
      const copyStruct = async () => {
        if (!pick || !expRef.current) return
        const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999">${t}</th>`, td = (t: string, c = false) => `<td style="padding:4px 8px;border:1px solid #999;text-align:${c ? 'center' : 'left'}">${t}</td>`
        const leg = legendItems(cp), desc = (k: string) => leg.find((x) => x.kind === 'mat' && x.mat === k)?.desc ?? k
        const rows: string[][] = [...cp.layers.map((l) => [`${l.cm} cm`, l.mat.replace('GNT2', 'GNT 2'), desc(l.mat)]), ...(cdfCm !== null ? [[`≈ ${cdfCm} cm`, 'Couche de forme', leg.find((x) => x.kind === 'forme')?.desc ?? '']] : []), ['—', 'Sol support', grp ? `${grp.name}${row ? ` (${row.pst}, arase ${row.ar})` : ''}` : '']]
        const tab = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${['Épaisseur', 'Couche', 'Désignation'].map(th).join('')}</tr>${rows.map((r, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${td(r[0], true)}${td('<b>' + r[1] + '</b>')}${td(r[2])}</tr>`).join('')}</table>`
        const txt = [titre, sousTitre, '', ...[['Épaisseur', 'Couche', 'Désignation'], ...rows].map((r) => r.join('\t'))].join('\n')
        try {
          const im = await svgPngUrl(expRef.current), wd = 600
          const html = `<div style="font-family:Arial;font-size:10pt"><p><img src="${im.url}" width="${wd}" height="${Math.round((wd * im.h) / im.w)}" alt="Coupe de la structure de chaussée"></p>${tab}<p style="font-size:8pt">Source : guide de dimensionnement des chaussées métropolitaines (Grand Lyon, 2018). Structure du catalogue, à valider par le dimensionnement.</p></div>`
          await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Structure copiée (coupe, légende et tableau) : collez-la dans Word')
        } catch { try { await navigator.clipboard.writeText(txt); toast.success('Structure copiée (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
      }
      return (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <div className="mr-auto"><div className="flex items-center gap-2 text-sm font-semibold"><Route className="h-4 w-4 text-muted-foreground" />Corps de chaussée<span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">catalogue Grand Lyon</span></div>
              <div className="text-xs text-muted-foreground">Structures du catalogue selon la vocation de la voie, le trafic poids lourds et la plate-forme visée ci-dessus.</div></div>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Voie<select className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={voie} onChange={(e) => setCh({ voie: e.target.value, trafic: TRAFICS[e.target.value as Voie].includes(ch.trafic) ? ch.trafic : TRAFICS[e.target.value as Voie][0] })}>{Object.entries(VOIES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Trafic<select className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={trafic} onChange={(e) => setCh({ trafic: e.target.value })}>{trs.map((t) => <option key={t} value={t}>{t} · {TRAFIC_TXT[t]}</option>)}</select></label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={ch.zone} onChange={(e) => setCh({ zone: e.target.checked })} />Zone sensible</label>
          </div>
          {pick && (
            <div className="grid gap-4 border-t px-4 py-3 lg:grid-cols-[minmax(0,720px)_1fr]">
              <CoupeChaussee {...cp} />
              <div className="space-y-2 text-sm">
                <div className="font-semibold">{STRUCT_TXT[pick.o.struct]} · {pick.pf}</div>
                <div className="num text-muted-foreground">Chaussée {ch.zone ? pick.o.totalZ : pick.o.total} cm{cdfCm !== null ? ` + couche de forme ≈ ${cdfCm} cm` : row ? ` · couche de forme : ${row.cdf}` : ''}</div>
                {grps.length > 1 && <label className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">Sol support<select className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" value={grp?.name} onChange={(e) => setSel({ pf: pick.pf, st: pick.o.struct, grp: e.target.value })}>{grps.map((g) => <option key={g.name} value={g.name}>{g.name}</option>)}</select></label>}
                <p className="text-xs text-muted-foreground">Cliquez sur une structure ci-dessous pour afficher sa coupe. Les épaisseurs de la chaussée sont celles du catalogue ; la couche de forme vient de la plate-forme visée pour la couche de sol choisie.</p>
                <div className="rounded-lg border p-3">
                  <div className="mb-1.5 text-xs font-semibold">Légende</div>
                  <ul className="space-y-1.5">{legendItems(cp).map((it) => <li key={it.name} className="flex items-center gap-2 text-xs"><MatSwatch item={it} /><span><b className="font-semibold">{it.name}</b><span className="text-muted-foreground"> : {it.desc}</span></span></li>)}</ul>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => exportSvg(expRef.current, 'structure-chaussee', 'svg', project)}><Download /> SVG</Button>
                  <Button size="sm" variant="outline" onClick={() => exportSvg(expRef.current, 'structure-chaussee', 'png', project)}><Download /> PNG</Button>
                  <Button size="sm" variant="outline" onClick={copyStruct}><Copy /> Copier pour Word</Button>
                </div>
              </div>
              <div aria-hidden className="pointer-events-none fixed -left-[10000px] top-0 w-[700px]"><CoupeChaussee ref={expRef} {...cp} legend title={titre} subtitle={sousTitre} /></div>
            </div>)}
          {pfs.map((pf) => {
            const opts = corps(voie, pf, trafic)
            const who = chs.filter((g) => g.c!.rows.some((r) => r.pf === pf)).map((g) => g.name).join(', ')
            return (
              <div key={pf} className="border-t">
                <div className="px-4 py-2 text-xs"><span className="font-semibold text-foreground">{pf}</span> <span className="text-muted-foreground">({PF_TXT[pf]}) · couches : {who}</span></div>
                {opts.length === 0 ? <p className="px-4 pb-3 text-xs text-muted-foreground">Aucune structure au catalogue pour cette combinaison voie / trafic / plate-forme.</p> : (
                  <div className="grid gap-px bg-border px-0 sm:grid-cols-2 lg:grid-cols-5">
                    {STR.map((st) => { const o = opts.find((x) => x.struct === st); return (
                      <div key={st} role={o ? 'button' : undefined} tabIndex={o ? 0 : undefined} onClick={() => o && setSel({ pf, st, grp: grp?.name })} onKeyDown={(e) => { if (o && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSel({ pf, st, grp: grp?.name }) } }} className={cn('bg-card px-3 py-2 text-sm', o && 'cursor-pointer hover:bg-muted/40', o?.dec && 'bg-muted/60 text-muted-foreground', pick?.pf === pf && pick.o.struct === st && 'ring-2 ring-inset ring-primary')}>
                        <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold">{STRUCT_TXT[st]}{o?.dec && <span className="rounded bg-muted px-1 font-normal">déconseillée</span>}</div>
                        {o ? (<div className="flex items-start gap-3"><div className="min-w-0 flex-1">{o.layers.map((l, i) => { const e = ch.zone && l[2] !== undefined ? l[2] : l[1]; return e === 0 ? null : <div key={i} className="num flex justify-between gap-2"><span>{e} cm</span><span className="text-muted-foreground">{l[0]}</span></div> })}
                          <div className="num mt-1 border-t pt-1 text-xs text-muted-foreground">Total {ch.zone ? o.totalZ : o.total} cm</div></div><MiniCoupe layers={miniOf(o)} /></div>) : <div className="text-xs text-muted-foreground">Non proposée</div>}
                      </div>) })}
                  </div>)}
              </div>)
          })}
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">Source : guide de dimensionnement des chaussées métropolitaines (Grand Lyon, 2018), §5.2 et 5.3. Couche de roulement en BBSG ; les épaisseurs de GNT s’ajoutent à la couche de forme ; « zone sensible » : carrefours, giratoires, arrêts de bus. Structures calculées avec des hypothèses prédéfinies : à optimiser et valider par l’ingénieur. Aucune structure en EME sur PF1+ et PF2.</p>
        </Card>
      )
    })()}
    </>
  )
}
