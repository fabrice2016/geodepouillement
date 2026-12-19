import * as React from 'react'
import { createPortal } from 'react-dom'
import { FileText, Loader2, MapPin, Printer, Search, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { fromLonLat } from '@/lib/geo'
import { legendeAutour } from '@/features/geol/charm'
import { avecCarteInond, bbox, sourcesComplementaires, CARTES, collect, geocode, hydroAuto, noteGeol, phraseGeol, distGeol, planIgn, sections, type CarteDef, type Lieu, type Rapport } from './georisques'

/** Bouton « Rapport risques naturels » : à partir du nom d'un lieu, réunit géologie, risques naturels et cavités dans un rapport imprimable. */
export function GeorisquesButton() {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><ShieldAlert /> Rapport risques naturels</Button>
      {open && <GeorisquesDialog open={open} onOpenChange={setOpen} />}
    </>
  )
}

/** Charte graphique du rapport de référence (Technosol) : Arial, bleu-vert, texte gris anthracite, accent vert */
export const CHARTE = { teal: '#169DAD', bar: '#00A0B0', green: '#93C73E', texte: '#3C3C3B', font: 'Arial, Helvetica, sans-serif' }

function Carte({ lieu, def, note }: { lieu: Lieu; def: CarteDef; note?: string | null }) {
  const nl = note ?? def.noteLeg
  const { r, base, layers, credit, legende } = def
  const b = bbox(lieu.lon, lieu.lat, r)
  const km = ((2 * r * Math.cos((lieu.lat * Math.PI) / 180)) / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
  return (
    <figure className="break-inside-avoid" style={{ margin: '10px 0' }}>
      <div className="relative mx-auto aspect-square w-full max-w-[420px] overflow-hidden bg-white" style={{ border: `1px solid ${CHARTE.teal}` }}>
        {base && <img src={planIgn(b)} alt="" className="absolute inset-0 h-full w-full" />}
        {layers.map((l, i) => <img key={i} src={l(b)} alt="" className="absolute inset-0 h-full w-full" />)}
        {def.leg && <div className="absolute bottom-1 left-1 flex max-w-[95%] flex-wrap items-end gap-1.5 border border-neutral-400 bg-white/90 p-1">{def.leg.map((l, i) => { const k = def.echelleLeg ?? 0.75, y0 = l.y0 ?? 0, y1 = l.y1 ?? l.h; return <div key={i} style={{ width: l.w * k, height: (y1 - y0) * k, overflow: 'hidden' }}><img src={l.url} alt="Légende" style={{ width: l.w * k, height: l.h * k, marginTop: -y0 * k, maxWidth: 'none' }} /></div> })}</div>}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full"><line x1="24" y1="27" x2="48.5" y2="48.5" stroke="#000" strokeWidth="0.6" vectorEffect="non-scaling-stroke" /></svg>
        <span className="absolute left-1/2 top-1/2 h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 border-2 border-black" />
        <span className="absolute border-2 border-black bg-white px-1.5 py-0.5 text-[11px] font-bold text-black" style={{ left: '6%', top: '20%' }}>Site d’étude</span>
        <span className="absolute bottom-1 right-1 rounded bg-white/85 px-1 text-[9px] text-neutral-700">{credit}</span>
      </div>
      <figcaption className="mt-1 text-center text-[11px]" style={{ color: CHARTE.teal }}>{legende} · emprise ≈ {km} km{nl && <span className="mt-0.5 block italic" style={{ color: '#777' }}>{nl}</span>}</figcaption>
    </figure>
  )
}

interface Edit { geol: string; hydro: string }

/** Une ligne « – texte » devient une puce à tiret bleu-vert, comme dans le rapport de référence */
const Texte = ({ t }: { t: string }) => (
  <>{t.split('\n').map((l, i) => /^\s*[-–—]\s+/.test(l)
    ? <p key={i} style={{ margin: '2px 0 2px 14px' }}><span style={{ color: CHARTE.teal, fontWeight: 700 }}>—</span>&nbsp; {l.replace(/^\s*[-–—]\s+/, '')}</p>
    : <p key={i} style={{ margin: '4px 0' }}>{l}</p>)}</>
)

/** Contenu du rapport (aperçu à l'écran et pages imprimées), selon la charte du rapport de référence */
function RapportView({ r, ed, projet, logo }: { r: Rapport; ed: Edit; projet: string; logo: string }) {
  const { lieu } = r
  const secs = sections(r)
  const cp = /\b\d{5}\b/.exec(lieu.label)?.[0]
  const carteDe: Record<string, React.ReactNode> = {
    rga: <Carte lieu={lieu} def={CARTES.rga} />,
    nappe: <Carte lieu={lieu} def={CARTES.nappe} />,
    cavites: <Carte lieu={lieu} def={CARTES.cavites} />,
  }
  const H2 = ({ children }: { children: React.ReactNode }) => <h2 style={{ color: CHARTE.teal, fontSize: 17, fontWeight: 700, margin: '16px 0 6px' }}>{children}</h2>
  return (
    <div style={{ fontFamily: CHARTE.font, color: CHARTE.texte, fontSize: 13.5, lineHeight: 1.5, textAlign: 'justify', position: 'relative', paddingLeft: 22, borderLeft: `4px solid ${CHARTE.bar}` }}>
      <span aria-hidden style={{ position: 'absolute', left: -4, top: 0, width: 4, height: 28, background: CHARTE.green }} />
      <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, borderBottom: `2px solid ${CHARTE.teal}`, paddingBottom: 8, marginBottom: 18, textAlign: 'right' }}>
        <div style={{ minHeight: 44 }}>{logo && <img src={logo} alt="" style={{ maxHeight: 54, maxWidth: 150 }} />}</div>
        <div style={{ color: CHARTE.teal, fontSize: 11, lineHeight: 1.45 }}>
          <div>{projet} – {(lieu.commune || lieu.label).toUpperCase()}{cp ? ` (${cp})` : ''}</div>
          <div>{lieu.label.toUpperCase()}</div>
          <div>{lieu.context}</div>
        </div>
      </header>
      <h1 style={{ color: CHARTE.teal, fontSize: 22, fontWeight: 700, lineHeight: 1.2, margin: '4px 0 14px' }}>6.&nbsp;&nbsp; CONTEXTE GÉOLOGIQUE ET RISQUES NATURELS</h1>
      <section className="break-inside-avoid">
        <H2>6.1&nbsp;&nbsp; Géologie</H2>
        <Texte t={ed.geol} />
        {phraseGeol(r) && <p style={{ margin: '4px 0' }}>{phraseGeol(r)}</p>}
        <Carte lieu={lieu} def={CARTES.geol} note={noteGeol(r)} />
        {r.geolLeg && r.geolLeg.length > 0 && <div className="break-inside-avoid" style={{ margin: '0 auto 10px', maxWidth: 520, fontSize: 11 }}>
          <div style={{ color: CHARTE.teal, fontWeight: 700, margin: '2px 0 4px' }}>Légende des formations à moins de {r.geolLegR! < 1000 ? `${r.geolLegR} m` : `${r.geolLegR! / 1000} km`} du site (BD Charm-50, BRGM)</div>
          {r.geolLeg.map((f) => <div key={f.notation} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', margin: '2px 0' }}><span style={{ width: 22, height: 12, flexShrink: 0, marginTop: 1, background: f.rgb, border: '1px solid #888' }} /><span><b>{f.notation}</b> · {f.descr} <span style={{ color: f.d === 0 ? CHARTE.teal : '#777', fontWeight: f.d === 0 ? 700 : 400 }}>({distGeol(f.d)})</span></span></div>)}
        </div>}
      </section>
      <section className="break-inside-avoid"><H2>6.2&nbsp;&nbsp; Contexte hydrogéologique</H2><Texte t={ed.hydro} />{hydroAuto(r).map((t, k) => <p key={k} style={{ margin: '4px 0' }}>{t}</p>)}{avecCarteInond(r) && <Carte lieu={lieu} def={CARTES.inond} />}</section>
      <H2>6.3&nbsp;&nbsp; Risques naturels</H2>
      {secs.map((s, i) => (
        <section key={s.id} className="break-inside-avoid">
          <h3 style={{ color: '#000', fontSize: 13.5, fontWeight: 700, textTransform: 'uppercase', margin: '12px 0 4px 30px' }}>6.3.{i + 1}.&nbsp;&nbsp; {s.titre}</h3>
          {s.texte.map((t, k) => <p key={k} style={{ margin: '4px 0' }}>{t}</p>)}
          {carteDe[s.id]}
          <p style={{ fontSize: 10.5, color: '#777', margin: '2px 0' }}>Source : {s.source}</p>
        </section>
      ))}
      {r.echecs.length > 0 && <p className="rounded border border-amber-400 bg-amber-50 p-2 text-xs text-amber-900">Sources non joignables lors de la consultation : {r.echecs.join(', ')}.</p>}
      {sourcesComplementaires(r).length > 0 && (
        <section className="break-inside-avoid">
          <h3 style={{ color: '#000', fontSize: 13.5, fontWeight: 700, textTransform: 'uppercase', margin: '14px 0 4px' }}>Sources complémentaires à consulter</h3>
          {sourcesComplementaires(r).map((l) => <p key={l.url} style={{ margin: '3px 0 3px 14px', fontSize: 12 }}><span style={{ color: CHARTE.teal, fontWeight: 700 }}>—</span>&nbsp; <b style={{ fontWeight: 600 }}>{l.theme}</b> : <a href={l.url} target="_blank" rel="noreferrer" style={{ color: CHARTE.teal, textDecoration: 'underline', wordBreak: 'break-word' }}>{l.label}</a></p>)}
        </section>
      )}
      <p style={{ marginTop: 14, borderTop: `1px solid ${CHARTE.teal}`, paddingTop: 6, fontSize: 10.5, color: '#777' }}>Informations issues de bases publiques (Géorisques, BRGM, IGN), localisées au point géocodé « {lieu.label} » : elles sont indicatives et doivent être confrontées à la parcelle réelle, aux documents d’urbanisme (PPR, PLU) et à la visite de site.</p>
    </div>
  )
}

const GEOL0 = 'La carte géologique du BRGM au 1/50 000 est reproduite ci-dessous. La succession géologique au droit du site est à préciser d’après la légende et la notice de la feuille concernée, puis confrontée aux sondages réalisés.'
const HYDRO0 = 'Le niveau de la nappe est à renseigner d’après les relevés piézométriques du site et le contexte local. Des circulations d’eau en dehors de la nappe générale ne sont pas à exclure, en particulier à la faveur des passées plus perméables.'

function GeorisquesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const projet = useProject((s) => s.project.name)
  const logo = useUI((s) => s.printLogo)
  const [q, setQ] = React.useState(() => useProject.getState().project.adresse ?? '')
  const [found, setFound] = React.useState<Lieu[]>([])
  const [lieu, setLieu] = React.useState<Lieu | null>(null)
  const [rap, setRap] = React.useState<Rapport | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState('')
  const [ed, setEd] = React.useState<Edit>({ geol: GEOL0, hydro: HYDRO0 })
  const [printing, setPrinting] = React.useState(false)
  const [word, setWord] = React.useState(false)
  const ac = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => ac.current?.abort(), [])
  /** Adresse du projet déjà géocodée : le rapport se lance directement à l'ouverture */
  React.useEffect(() => { const g = useProject.getState().project.adresseGeo; if (g) { setFound([g]); void lancer(g) } }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const chercher = async () => {
    if (!q.trim()) return
    ac.current?.abort(); const c = (ac.current = new AbortController())
    setBusy(true); setErr(''); setRap(null); setLieu(null)
    try {
      const l = await geocode(q.trim(), c.signal)
      setFound(l)
      if (!l.length) setErr('Aucun lieu trouvé : essayez le nom de la commune, ou une adresse.')
      else if (l.length === 1) await lancer(l[0], c)
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr('Le service de géocodage ne répond pas (connexion ?).') } finally { setBusy(false) }
  }
  const lancer = async (l: Lieu, c = (ac.current = new AbortController())) => {
    setLieu(l); setBusy(true); setErr(''); setRap(null)
    try {
      const rp = await collect(l, c.signal), ch = useProject.getState().project.geolCharm, q = fromLonLat('lambert93', l.lon, l.lat), R = useUI.getState().geolR ?? 1000
      if (ch && q) { rp.geolLeg = legendeAutour(ch, q[0], q[1], R).map(({ form: f, d }) => ({ notation: f.notation, descr: f.descr, rgb: f.rgb, d })); rp.geolLegR = R }
      setRap(rp)
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr('Impossible de joindre les services de risques naturels.') } finally { setBusy(false) }
  }
  const enWord = async () => {
    if (!rap) return
    setWord(true)
    try { const { exportWord } = await import('./word'); await exportWord(rap, ed, projet, logo); toast.success('Rapport Word enregistré') } catch { toast.error('Export Word impossible') } finally { setWord(false) }
  }
  const imprimer = () => { setPrinting(true); onOpenChange(false); setTimeout(() => { window.print(); setPrinting(false) }, 700) }

  return (
    <>
      <style>{`@media print { @page { size: A4 portrait; margin: 16mm 14mm 18mm; @bottom-left { content: ${JSON.stringify(`Rapport ${projet} du ${new Date().toLocaleDateString('fr-FR')}`)}; font: 8pt Arial; color: #3C3C3B } @bottom-right { content: "Page " counter(page) " sur " counter(pages); font: 8pt Arial; color: #169DAD } } }`}</style>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="h-[92vh] w-[96vw] max-w-4xl grid-rows-[auto_auto_minmax(0,1fr)] gap-3 overflow-hidden p-4">
          <DialogHeader>
            <DialogTitle>Rapport des risques naturels</DialogTitle>
            <DialogDescription>Saisissez le nom du lieu (commune, adresse ou lieu-dit) : l’appli interroge Géorisques, le BRGM et l’IGN et rédige le chapitre « Contexte géologique et risques naturels ».</DialogDescription>
          </DialogHeader>
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); chercher() }}>
            <Input className="h-9 min-w-60 flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex. Mentheville, ou 12 route d’Épreville Mentheville" aria-label="Nom du lieu" autoFocus />
            <Button type="submit" disabled={busy || !q.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Search />} Rechercher</Button>
            <Button type="button" variant="outline" disabled={!rap} onClick={imprimer}><Printer /> Imprimer / PDF</Button>
            <Button type="button" variant="outline" disabled={!rap || word} onClick={enWord}>{word ? <Loader2 className="animate-spin" /> : <FileText />} Word</Button>
          </form>
          <div className="min-h-0 space-y-3 overflow-y-auto pr-1">
            {err && <p className="text-sm text-destructive">{err}</p>}
            {found.length > 1 && (
              <ul className="grid gap-1.5 sm:grid-cols-2" aria-label="Lieux trouvés">
                {found.map((l, i) => (
                  <li key={i}><button type="button" onClick={() => lancer(l)} className={`flex w-full items-start gap-2 rounded-lg border p-2 text-left text-sm hover:bg-accent ${lieu === l ? 'border-primary bg-accent' : ''}`}><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><span><b className="font-medium">{l.label}</b><span className="block text-xs text-muted-foreground">{l.context}</span></span></button></li>
                ))}
              </ul>
            )}
            {busy && lieu && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Consultation des bases de risques pour {lieu.label}…</p>}
            {rap && (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs text-muted-foreground">Géologie (modifiable)<Textarea rows={4} value={ed.geol} onChange={(e) => setEd({ ...ed, geol: e.target.value })} /></label>
                  <label className="grid gap-1 text-xs text-muted-foreground">Hydrogéologie (modifiable)<Textarea rows={4} value={ed.hydro} onChange={(e) => setEd({ ...ed, hydro: e.target.value })} /></label>
                </div>
                <div className="rounded-lg border bg-white p-5" style={{ colorScheme: 'light' }}><RapportView r={rap} ed={ed} projet={projet} logo={logo} /></div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {printing && rap && createPortal(<div id="print-area" className="pp-root"><div className="print-page"><RapportView r={rap} ed={ed} projet={projet} logo={logo} /></div></div>, document.body)}
    </>
  )
}
