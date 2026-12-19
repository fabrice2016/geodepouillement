/** Feuille de la carte géologique au 1/50 000 (BRGM) qui couvre un point, et lien vers sa notice.
 *  Service public sans clé (geoservices.brgm.fr, couche d'assemblage SCAN_F_GEOL50_CATALOG). */
export interface Feuille { numero: string; nom: string; notice: string }

const SRV = 'https://geoservices.brgm.fr/geologie'
export const noticeUrl = (numero: string) => `http://ficheinfoterre.brgm.fr/Notices/${numero.padStart(4, '0')}N.pdf`

/** Lit la réponse texte de GetFeatureInfo (numero = '100', nom = 'ROUEN-EST') */
export function parseFeuille(txt: string): Feuille | null {
  const num = /numero\s*=\s*'([^']*)'/.exec(txt)?.[1]?.trim(), nom = /nom\s*=\s*'([^']*)'/.exec(txt)?.[1]?.trim()
  return num ? { numero: num, nom: nom ?? '', notice: noticeUrl(num) } : null
}

const cache = new Map<string, Promise<Feuille | null>>()
/** la requête partagée (cache) n'est jamais annulée : `signal` ne fait qu'abandonner l'attente de l'appelant */
export function feuilleGeol(lon: number, lat: number, signal?: AbortSignal): Promise<Feuille | null> {
  const k = `${lon.toFixed(4)},${lat.toFixed(4)}`
  let p = cache.get(k)
  if (!p) {
    const d = 0.002, b = [lon - d, lat - d, lon + d, lat + d].join(',')
    const url = `${SRV}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=SCAN_F_GEOL50_CATALOG&QUERY_LAYERS=SCAN_F_GEOL50_CATALOG&STYLES=&SRS=EPSG:4326&BBOX=${b}&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text/plain`
    p = fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then(parseFeuille)
    p.catch(() => cache.delete(k))
    cache.set(k, p)
  }
  if (!signal) return p
  return new Promise((res, rej) => {
    const stop = () => rej(new DOMException('Annulé', 'AbortError'))
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    p!.then(res, rej)
  })
}

export const libFeuille = (f: Feuille) => `feuille n° ${f.numero}${f.nom ? ` – ${f.nom}` : ''}`
