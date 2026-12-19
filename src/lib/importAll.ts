/**
 * Import unique « sondages et essais » : chaque fichier déposé est aiguillé selon son contenu, pas selon le bouton utilisé.
 *  - coupes (strates) : Excel, XML Jean Lutz (.epf.xml), PDF de coupes, captures d'écran, CSV « sondage / de / à / lithologie », exports texte avec lithologie ;
 *  - essais : relevés d'appareil (pressiomètre, PRESSIOLIM .lim / .bor, paramètres de forage, étalonnages, pénétromètre), PV de laboratoire et analyses chimiques (PDF) ;
 *  - un export texte Jean Lutz qui a à la fois une lithologie et des mesures (sondage pressiométrique) va aux deux.
 * Deux aperçus au plus : « Terrain » (coupes + essais d'appareil) puis « Laboratoire » (PV + analyses chimiques) ; chacun validé s'annule d'un seul Ctrl+Z.
 */
import { toast } from 'sonner'
import { expandArchives, readDeviceBytes, type RawFile } from '@/core/raw/devices'
import { decodeAuto, isGte, parseGte } from '@/core/raw/gte'
import { readCoupes } from './coupes'

export const IMPORT_ACCEPT = '.pdf,.txt,.xml,.csv,.tsv,.xlsx,.xlsm,.xls,.ods,.lim,.bor,.zip,.lsv,image/*,text/plain,text/csv,application/pdf,application/zip'

export interface Routed { coupes: RawFile[]; essais: RawFile[]; ignores: string[] }

const toFile = (f: RawFile) => new File([f.bytes as BlobPart], f.name, { type: /\.pdf$/i.test(f.name) ? 'application/pdf' : '' })
const coupesOf = async (f: RawFile) => { try { return (await readCoupes(toFile(f))).length > 0 } catch { return false } }

/** Aiguillage d'un lot de fichiers (archives .zip dépliées d'abord) */
export async function routeFiles(raw: RawFile[]): Promise<Routed & { nz: number }> {
  const { files, nz } = await expandArchives(raw)
  const out: Routed = { coupes: [], essais: [], ignores: [] }
  for (const f of files) {
    const n = f.name.toLowerCase(), b = f.bytes
    if (/\.(png|jpe?g|bmp|webp|gif)$/.test(n) || /\.(xlsx|xlsm|xls|ods)$/.test(n) || /\.xml$/.test(n)) { out.coupes.push(f); continue }
    if (/\.(lim|bor)$/.test(n) || (b[0] === 0x50 && b[1] === 0x4b)) { out.essais.push(f); continue }
    if (/\.pdf$/.test(n) || String.fromCharCode(...b.slice(0, 4)) === '%PDF') { (await coupesOf(f) ? out.coupes : out.essais).push(f); continue } // PDF de coupes Jean Lutz, sinon PV de labo / chimie
    const text = decodeAuto(b)
    if (/^\s*<\?xml/.test(text)) { out.coupes.push(f); continue }
    if (isGte(text)) { // export Jean Lutz : lithologie → coupes ; mesures, bilan, étalonnage ou en-tête seul → essais
      const g = parseGte(text), lit = g.strata.length > 0, mes = g.rows.length > 0 || g.pdg.length > 0 || g.bilan.length > 0
      if (lit) out.coupes.push(f)
      if (mes || !lit) out.essais.push(f)
      continue
    }
    let dev = false
    try { dev = !!(await readDeviceBytes(b, f.name)) } catch { dev = false }
    if (dev) out.essais.push(f)
    else if (await coupesOf(f)) out.coupes.push(f)
    else out.ignores.push(f.name)
  }
  return { ...out, nz }
}

/** Point d'entrée du bouton « Importer des sondages et essais » : aperçu « Terrain » (coupes + relevés d'appareil), puis aperçu « Laboratoire » (PV + analyses chimiques, PDF) */
export async function importAll(list: File[], opts: { stay?: boolean } = {}) {
  if (!list.length) return
  const raw: RawFile[] = await Promise.all(list.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))
  const r = await routeFiles(raw)
  if (r.nz) toast.info(`${r.nz} archive(s) décompressée(s)`)
  if (r.ignores.length) toast.error(`Format non reconnu : ${r.ignores.join(', ')}`, { description: 'Attendu : relevés d’appareil, exports Jean Lutz (.txt, .xml), PV PDF, coupes Excel / CSV / PDF.' })
  const isPdf = (f: RawFile) => /\.pdf$/i.test(f.name) || String.fromCharCode(...f.bytes.slice(0, 4)) === '%PDF'
  const { importTerrain, importLabo } = await import('./importFiles')
  const dev = r.essais.filter((f) => !isPdf(f)), labo = r.essais.filter(isPdf)
  if (r.coupes.length || dev.length) await importTerrain(r.coupes.map(toFile), dev, opts)
  if (labo.length) await importLabo(labo)
}
