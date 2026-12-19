import { avecCarteInond, bbox, sourcesComplementaires, CARTES, hydroAuto, noteGeol, phraseGeol, distGeol, planIgn, sections, type CarteDef, type Rapport } from './georisques'

/** Charte du rapport de référence (Technosol) */
const TEAL = '169DAD', TEXTE = '3C3C3B', FONT = 'Arial'

const loadImg = (url: string) => new Promise<HTMLImageElement>((ok, ko) => {
  const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ko(new Error('image')); i.src = url
})

/** Compose la carte (fond + couches + repère « Site d'étude ») en PNG */
async function carteBytes(r: Rapport, def: CarteDef): Promise<Uint8Array | null> {
  try {
    const b = bbox(r.lieu.lon, r.lieu.lat, def.r)
    const urls = [...(def.base ? [planIgn(b)] : []), ...def.layers.map((l) => l(b))]
    const imgs = await Promise.all(urls.map(loadImg))
    const c = document.createElement('canvas'); c.width = c.height = 640
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 640)
    imgs.forEach((i) => g.drawImage(i, 0, 0, 640, 640))
    /* légendes : encadré blanc en bas à gauche, comme à l'écran */
    if (def.leg?.length) {
      const k = (def.echelleLeg ?? 0.75) * 1.52, pad = 6, gap = 8, maxW = 600
      const L = await Promise.all(def.leg.map((l) => loadImg(l.url).catch(() => null)))
      const items = def.leg.map((l, i) => ({ im: L[i], y0: l.y0 ?? 0, hh: (l.y1 ?? l.h) - (l.y0 ?? 0), w: l.w * k, h: ((l.y1 ?? l.h) - (l.y0 ?? 0)) * k })).filter((q) => q.im)
      let x = 0, y = 0, rowH = 0, W = 0
      const placed = items.map((q) => { if (x + q.w > maxW && x > 0) { x = 0; y += rowH + gap; rowH = 0 } const r = { ...q, x, y }; x += q.w + gap; rowH = Math.max(rowH, q.h); W = Math.max(W, x - gap); return r })
      const H = y + rowH, ox = 10, oy = 630 - H - 2 * pad
      if (placed.length) {
        g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(ox, oy, W + 2 * pad, H + 2 * pad); g.strokeStyle = '#999'; g.lineWidth = 1; g.strokeRect(ox, oy, W + 2 * pad, H + 2 * pad)
        placed.forEach((q) => g.drawImage(q.im!, 0, q.y0, q.im!.width, q.hh, ox + pad + q.x, oy + pad + q.y, q.w, q.h))
      }
    }
    g.strokeStyle = '#000'; g.lineWidth = 3
    g.beginPath(); g.moveTo(200, 180); g.lineTo(313, 313); g.stroke()
    g.strokeRect(310, 310, 20, 20)
    g.fillStyle = '#fff'; g.fillRect(40, 128, 170, 50); g.strokeRect(40, 128, 170, 50)
    g.fillStyle = '#000'; g.font = 'bold 24px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Site d’étude', 125, 154)
    const blob: Blob = await new Promise((ok, ko) => c.toBlob((x) => (x ? ok(x) : ko(new Error('png'))), 'image/png'))
    return new Uint8Array(await blob.arrayBuffer())
  } catch { return null }
}

const dataUrl = (u: string) => {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/.exec(u)
  if (!m) return null
  const bin = atob(m[2]); const data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
  return { type: (m[1] === 'jpeg' ? 'jpg' : m[1]) as 'png' | 'jpg' | 'gif' | 'bmp', data }
}

/** Export Word (.docx) du rapport de risques naturels, selon la charte du rapport de référence */
export async function exportWord(r: Rapport, ed: { geol: string; hydro: string }, projet: string, logo = '') {
  const D = await import('docx')
  const { Document, Packer, Paragraph, TextRun, ImageRun, AlignmentType, Header, Footer, PageNumber, BorderStyle, TabStopType, ExternalHyperlink } = D
  const run = (text: string, o: { bold?: boolean; color?: string; size?: number; italics?: boolean } = {}) => new TextRun({ text, font: FONT, color: o.color ?? TEXTE, size: o.size ?? 22, bold: o.bold, italics: o.italics })
  const p = (t: string) => {
    const dash = /^\s*[-–—]\s+/.test(t)
    return new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 100 }, indent: dash ? { left: 360 } : undefined, children: dash ? [run('—  ', { bold: true, color: TEAL }), run(t.replace(/^\s*[-–—]\s+/, ''))] : [run(t)] })
  }
  const h1 = (t: string) => new Paragraph({ spacing: { before: 120, after: 240 }, children: [run(t, { bold: true, color: TEAL, size: 38 })] })
  const h2 = (t: string) => new Paragraph({ spacing: { before: 280, after: 120 }, keepNext: true, children: [run(t, { bold: true, color: TEAL, size: 28 })] })
  const h3 = (t: string) => new Paragraph({ spacing: { before: 200, after: 100 }, indent: { left: 600 }, keepNext: true, children: [run(t.toUpperCase(), { bold: true, color: '000000' })] })
  const carte = async (def: CarteDef) => {
    const nl = def === CARTES.geol ? noteGeol(r) : def.noteLeg
    const data = await carteBytes(r, def)
    const km = ((2 * def.r * Math.cos((r.lieu.lat * Math.PI) / 180)) / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
    return data ? [
      new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120 }, children: [new ImageRun({ type: 'png', data, transformation: { width: 380, height: 380 } })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [run(`${def.legende} · emprise ≈ ${km} km · ${def.credit}`, { color: TEAL, size: 18 })] }),
      ...(nl ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [run(nl, { color: '777777', size: 16, italics: true })] })] : []),
    ] : [p(`${def.legende} : carte indisponible lors de l’export.`)]
  }
  const secs = sections(r)
  const cp = /\b\d{5}\b/.exec(r.lieu.label)?.[0]
  const kids: InstanceType<typeof Paragraph>[] = [
    h1('6.   CONTEXTE GÉOLOGIQUE ET RISQUES NATURELS'),
    h2('6.1   Géologie'), ...ed.geol.split('\n').map(p), ...(phraseGeol(r) ? [p(phraseGeol(r))] : []), ...(await carte(CARTES.geol)),
    ...(r.geolLeg?.length ? [new Paragraph({ keepNext: true, spacing: { before: 60, after: 60 }, children: [run(`Légende des formations à moins de ${r.geolLegR! < 1000 ? `${r.geolLegR} m` : `${r.geolLegR! / 1000} km`} du site (BD Charm-50, BRGM)`, { bold: true, color: TEAL, size: 18 })] }),
      ...r.geolLeg.map((f) => new Paragraph({ spacing: { after: 40 }, children: [run('■ ', { color: f.rgb.slice(1).toUpperCase(), size: 22 }), run(f.notation, { bold: true, size: 18 }), run(` · ${f.descr} (${distGeol(f.d)})`, { size: 18 })] }))] : []),
    h2('6.2   Contexte hydrogéologique'), ...ed.hydro.split('\n').map(p), ...hydroAuto(r).map(p), ...(avecCarteInond(r) ? await carte(CARTES.inond) : []),
    h2('6.3   Risques naturels'),
  ]
  for (const [i, s] of secs.entries()) {
    kids.push(h3(`6.3.${i + 1}.   ${s.titre}`), ...s.texte.map(p))
    if (s.id in CARTES) kids.push(...(await carte(CARTES[s.id as keyof typeof CARTES])))
    kids.push(new Paragraph({ spacing: { after: 120 }, children: [run(`Source : ${s.source}`, { color: '777777', size: 16 })] }))
  }
  const liens = sourcesComplementaires(r)
  if (liens.length) {
    kids.push(h3('Sources complémentaires à consulter'))
    for (const l of liens) kids.push(new Paragraph({ spacing: { after: 80 }, indent: { left: 360 }, children: [run('—  ', { bold: true, color: TEAL }), run(`${l.theme} : `, { bold: true, size: 20 }), new ExternalHyperlink({ link: l.url, children: [new TextRun({ text: l.label, font: FONT, size: 20, color: TEAL, underline: {} })] })] }))
  }
  if (r.echecs.length) kids.push(p(`Sources non joignables lors de la consultation : ${r.echecs.join(', ')}.`))
  kids.push(new Paragraph({ spacing: { before: 240 }, border: { top: { style: BorderStyle.SINGLE, size: 6, color: TEAL, space: 4 } }, children: [run(`Informations issues de bases publiques (Géorisques, BRGM, IGN), localisées au point géocodé « ${r.lieu.label} » : elles sont indicatives et doivent être confrontées à la parcelle réelle, aux documents d’urbanisme (PPR, PLU) et à la visite de site.`, { color: '777777', size: 16 })] }))

  const lg = dataUrl(logo)
  const hdrLine = (t: string) => new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(t, { color: TEAL, size: 18 })] })
  const header = new Header({ children: [
    ...(lg ? [new Paragraph({ children: [new ImageRun({ type: lg.type, data: lg.data, transformation: { width: 90, height: 40 } })] })] : []),
    hdrLine(`${projet} – ${(r.lieu.commune || r.lieu.label).toUpperCase()}${cp ? ` (${cp})` : ''}`),
    hdrLine(r.lieu.label.toUpperCase()),
    new Paragraph({ alignment: AlignmentType.RIGHT, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: TEAL, space: 4 } }, children: [run(r.lieu.context, { color: TEAL, size: 18 })] }),
  ] })
  const footer = new Footer({ children: [new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: 9300 }],
    children: [run(`Rapport ${projet} du ${r.date}`, { size: 16 }), new TextRun({ children: ['\tPage ', PageNumber.CURRENT, ' sur ', PageNumber.TOTAL_PAGES], font: FONT, size: 16, color: TEAL })],
  })] })
  const blob = await Packer.toBlob(new Document({
    creator: 'GéoDépouillement', title: 'Contexte géologique et risques naturels',
    styles: { default: { document: { run: { font: FONT, size: 22, color: TEXTE } } } },
    sections: [{ properties: { page: { margin: { top: 1700, bottom: 1200, left: 1300, right: 1300, header: 500, footer: 500 } } }, headers: { default: header }, footers: { default: footer }, children: kids }],
  }))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = `Risques naturels - ${r.lieu.commune || r.lieu.label}.docx`
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
