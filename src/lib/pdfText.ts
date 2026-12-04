/** Texte positionné d'un PDF (pdf.js chargé à la demande) : pages → lignes { y, items: { s, x } } de haut en bas */
export interface PdfItem { s: string; x: number; w: number }
export interface PdfLine { y: number; items: PdfItem[]; page: number }

let lib: Promise<typeof import('pdfjs-dist')> | null = null
export async function pdfjs() {
  if (!lib) lib = (async () => {
    const m = await import('pdfjs-dist')
    const w = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    m.GlobalWorkerOptions.workerSrc = w.default
    return m
  })()
  return lib
}

export async function pdfLines(data: ArrayBuffer): Promise<PdfLine[]> {
  const m = await pdfjs()
  const doc = await m.getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise
  const out: PdfLine[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent()
    const L: PdfLine[] = []
    ;(tc.items as { str: string; transform: number[]; width: number }[])
      .filter((i) => i.str && i.str.trim())
      .map((i) => ({ s: i.str.trim().replace(/[’‘´`]/g, "'"), x: i.transform[4], y: i.transform[5], w: i.width }))
      .sort((a, b) => b.y - a.y)
      .forEach((i) => { const l = L.find((q) => Math.abs(q.y - i.y) <= 2.6); if (l) l.items.push({ s: i.s, x: i.x, w: i.w }); else L.push({ y: i.y, items: [{ s: i.s, x: i.x, w: i.w }], page: p }) })
    L.forEach((l) => l.items.sort((a, b) => a.x - b.x))
    out.push(...L)
  }
  return out
}

/** Pages → lignes { y, items: { s, x } } de haut en bas, de gauche à droite : regroupement des PV de laboratoire (une liste de lignes par page) */
export interface PvItem { s: string; x: number; y: number }
export interface PvLine { y: number; ly: number; items: PvItem[] }
export function pageLinesFromItems(items: { str: string; transform: number[] }[]): PvLine[] {
  const L: PvLine[] = []
  items.filter((i) => i.str && i.str.trim()).map((i) => ({ s: i.str.trim().replace(/[’‘´`]/g, "'"), x: i.transform[4], y: i.transform[5] })).sort((a, b) => b.y - a.y)
    .forEach((i) => { const l = L.find((q) => Math.abs(q.ly - i.y) <= 2.6); if (l) { l.items.push(i); l.ly = i.y } else L.push({ y: i.y, ly: i.y, items: [i] }) })
  L.forEach((l) => l.items.sort((a, b) => a.x - b.x))
  return L
}
export async function pdfPages(data: ArrayBuffer | Uint8Array): Promise<PvLine[][]> {
  const m = await pdfjs()
  const doc = await m.getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise
  const pages: PvLine[][] = []
  for (let p = 1; p <= doc.numPages; p++) pages.push(pageLinesFromItems(((await (await doc.getPage(p)).getTextContent()).items as { str: string; transform: number[] }[])))
  return pages
}
