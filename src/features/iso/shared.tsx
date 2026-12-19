import { toast } from 'sonner'
import { resolveCssVars } from '@/lib/coupe'
import { download, slug, stamp } from '@/lib/io'
import { ajouterLegende, typographie } from '@/lib/svgExport'
import { fmtNum } from '@/lib/utils'
import { rampCss, type ParamOpt } from './field'
import type { IsoCfg } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

export interface ViewProps { project: Project; list: Sondage[]; opt: ParamOpt; cfg: IsoCfg; fitW?: number; fitH?: number }
export const fmtV = (v: number) => fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0)

/** Convertit un canevas en image PNG (data URL) */
export const canvasUrl = (draw: (c: CanvasRenderingContext2D) => void, w: number, h: number) => {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d'); if (c) draw(c)
  return cv.toDataURL('image/png')
}

/** Image PNG (data URL, ×2) d'un <svg> sur fond blanc : pour coller dans Word */
export function svgPngUrl(svg: SVGSVGElement): Promise<{ url: string; w: number; h: number }> {
  const c = svg.cloneNode(true) as SVGSVGElement
  const w = svg.viewBox.baseVal.width || svg.clientWidth, h = svg.viewBox.baseVal.height || svg.clientHeight
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', String(w)); c.setAttribute('height', String(h)); c.setAttribute('viewBox', `0 0 ${w} ${h}`)
  c.insertAdjacentHTML('afterbegin', `<rect width="${w}" height="${h}" fill="#ffffff"/>`)
  const xml = resolveCssVars(new XMLSerializer().serializeToString(c))
  return new Promise((res, rej) => {
    const im = new Image()
    im.onload = () => { const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const x = cv.getContext('2d')!; x.scale(2, 2); x.drawImage(im, 0, 0, w, h); res({ url: cv.toDataURL('image/png'), w, h }) }
    im.onerror = rej
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
  })
}

/** Export d'un <svg> (SVG autonome ou PNG ×2) */
export async function exportSvg(svg: SVGSVGElement | null, name: string, fmt: 'svg' | 'png', project: Project, leg?: Parameters<typeof ajouterLegende>[3]) {
  if (!svg) return
  const c = svg.cloneNode(true) as SVGSVGElement
  const w = svg.viewBox.baseVal.width || svg.clientWidth, h0 = svg.viewBox.baseVal.height || svg.clientHeight
  // même typographie qu'à l'écran (police embarquée) et légende de la vue sous le dessin
  await typographie(svg, c)
  if (leg) { // le dessin reste dans son cadre (un fond de plan plus grand ne déborde pas sous la légende)
    const NS = 'http://www.w3.org/2000/svg', cp = document.createElementNS(NS, 'clipPath'), r = document.createElementNS(NS, 'rect'), g = document.createElementNS(NS, 'g')
    cp.setAttribute('id', 'exp-cadre'); r.setAttribute('width', String(w)); r.setAttribute('height', String(h0)); cp.appendChild(r)
    g.setAttribute('clip-path', 'url(#exp-cadre)')
    ;[...c.childNodes].forEach((n) => { if (!(n instanceof Element && n.tagName.toLowerCase() === 'style')) g.appendChild(n) })
    const d = document.createElementNS(NS, 'defs'); d.appendChild(cp); c.appendChild(d); c.appendChild(g)
  }
  const h = leg ? ajouterLegende(c, w, h0, leg) : h0
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', String(w)); c.setAttribute('height', String(h)); c.setAttribute('viewBox', `0 0 ${w} ${h}`)
  c.insertAdjacentHTML('afterbegin', `<rect width="${w}" height="${h}" fill="#ffffff"/>`)
  const xml = resolveCssVars(new XMLSerializer().serializeToString(c))
  const base = `${slug(project.name)}_${name}_${stamp()}`
  if (fmt === 'svg') { download(xml, `${base}.svg`, 'image/svg+xml'); toast.success('Vue exportée (.svg)'); return }
  const im = new Image()
  im.onload = () => { const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const x = cv.getContext('2d')!; x.scale(2, 2); x.drawImage(im, 0, 0, w, h); cv.toBlob((b) => { if (b) { download(b, `${base}.png`, 'image/png'); toast.success('Vue exportée (.png)') } }, 'image/png') }
  im.onerror = () => toast.error('Export PNG impossible : utilisez le SVG')
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
}

/** Export PNG d'une vue WebGL (image du canvas) avec la légende de la vue dessous, comme pour les vues SVG */
export async function exportImage(url: string | null | undefined, w: number, h: number, name: string, project: Project, leg?: Parameters<typeof ajouterLegende>[3]) {
  if (!url || !w || !h) return
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg') as SVGSVGElement, im = document.createElementNS(NS, 'image')
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  im.setAttribute('href', url); im.setAttribute('width', String(w)); im.setAttribute('height', String(h)); svg.appendChild(im)
  return exportSvg(svg, name, 'png', project, leg)
}

/** Légende de l'échelle de couleurs (dégradé ou classes) */
export function Legend({ opt, lo, hi, log, bands, n, className }: { opt: ParamOpt; lo: number; hi: number; log: boolean; bands: boolean; n: number; className?: string }) {
  const g = Array.from({ length: bands ? n : 9 }, (_, i) => (bands ? (i + 0.5) / n : i / 8))
  const lv = (t: number) => (log ? Math.pow(10, Math.log10(lo) + t * (Math.log10(hi) - Math.log10(lo))) : lo + t * (hi - lo))
  return (
    <div className={className} data-echelle>
      <div className="mb-1 text-xs font-medium">{opt.param.l}{opt.unit ? ` (${opt.unit})` : ''}</div>
      <div className="flex h-2.5 w-44 overflow-hidden rounded" style={bands ? undefined : { background: `linear-gradient(90deg,${g.map(rampCss).join(',')})` }}>{bands && g.map((t, i) => <span key={i} className="flex-1" style={{ background: rampCss(t) }} />)}</div>
      <div className="mt-0.5 flex w-44 justify-between text-[11px] text-muted-foreground"><span>{fmtV(lo)}</span><span>{fmtV(lv(0.5))}</span><span>{fmtV(hi)}</span></div>
    </div>
  )
}

/** Légende native SVG (exportable) */
export function SvgLegend({ opt, lo, hi, log, bands, n, x, y }: { opt: ParamOpt; lo: number; hi: number; log: boolean; bands: boolean; n: number; x: number; y: number }) {
  const H = 150, k = bands ? n : 40
  const lv = (t: number) => (log ? Math.pow(10, Math.log10(lo) + t * (Math.log10(hi) - Math.log10(lo))) : lo + t * (hi - lo))
  return (
    <g transform={`translate(${x},${y})`}>
      <text y={-8} fontSize={10.5} fontWeight={600} fill="hsl(var(--foreground))">{opt.param.l}{opt.unit ? ` (${opt.unit})` : ''}</text>
      {Array.from({ length: k }, (_, i) => <rect key={i} x={0} y={H - ((i + 1) * H) / k} width={12} height={H / k + 0.5} fill={rampCss((i + 0.5) / k)} />)}
      <rect width={12} height={H} fill="none" stroke="hsl(var(--border))" />
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <text key={t} x={18} y={H * (1 - t) + 3.5} fontSize={10} fill="hsl(var(--foreground))">{fmtV(lv(t))}</text>)}
    </g>
  )
}
