import type { OcrWord } from './coupesImage'

/**
 * Lecture OCR (Tesseract, en français) d'une image collée ou choisie. L'image est agrandie (≈ 2 400 px de large, jusqu'à ×4) et mise en niveaux de gris :
 * c'est ce qui permet de lire les virgules et les petits chiffres d'une capture d'écran. Le moteur est chargé à la demande ; l'image reste dans le navigateur.
 */
export async function ocrImage(blob: Blob): Promise<OcrWord[]> {
  const bmp = await createImageBitmap(blob)
  const k = Math.min(4, Math.max(1, 2400 / bmp.width))
  const cv = document.createElement('canvas')
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k)
  const g = cv.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height)
  g.imageSmoothingQuality = 'high'; g.filter = 'grayscale(1)'
  g.drawImage(bmp, 0, 0, cv.width, cv.height)
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('fra')
  try {
    const r = await worker.recognize(cv, {}, { blocks: true })
    const out: OcrWord[] = []
    for (const b of r.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) out.push({ t: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 })
    return out
  } finally { await worker.terminate() }
}
