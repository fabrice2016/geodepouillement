/** Collecte des risques naturels et du contexte géologique d'un lieu (API publiques Géorisques, BRGM, Géoplateforme — sans clé). */

export interface Lieu { label: string; context: string; lon: number; lat: number; insee: string; commune: string }

const GEOCODE = 'https://data.geopf.fr/geocodage/search/'
const API = 'https://www.georisques.gouv.fr/api/v1'

const getJson = async (url: string, signal?: AbortSignal) => {
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

/** Géocodage du nom d'un lieu (commune, adresse, lieu-dit) — Géoplateforme IGN */
export async function geocode(q: string, signal?: AbortSignal): Promise<Lieu[]> {
  const j = await getJson(`${GEOCODE}?q=${encodeURIComponent(q)}&limit=6`, signal)
  return (j.features ?? []).map((f: any): Lieu => ({
    label: f.properties.label, context: f.properties.context ?? '', lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    insee: f.properties.citycode ?? '', commune: f.properties.city ?? f.properties.name ?? '',
  }))
}

export interface Cavite { id: string; type: string; nom: string; repere: string; d: number }
export interface Rapport {
  lieu: Lieu
  date: string
  rga: { code: string; texte: string } | null
  nappe: { present: boolean; statut: string } | null
  seisme: { zone: number; libelle: string } | null
  radon: number | null
  cavites: { n: number; proches: Cavite[] } | null
  mvt: { n: number; proches: { id: string; type: string; d: number }[] } | null
  catnat: { n: number; recents: { date: string; risque: string }[] } | null
  statuts: { retrait?: string; mvt?: string }
  /** sources non joignables */
  echecs: string[]
}

export const RAYON_CAVITES = 500
const rad = Math.PI / 180
/** Distance en m (haversine) */
export const dist = (lon1: number, lat1: number, lon2: number, lat2: number) => {
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(a))
}

export async function collect(lieu: Lieu, signal?: AbortSignal): Promise<Rapport> {
  const ll = `latlon=${lieu.lon},${lieu.lat}`
  const echecs: string[] = []
  const tryIt = async <T>(nom: string, f: () => Promise<T>): Promise<T | null> => { try { return await f() } catch (e) { if ((e as Error).name === 'AbortError') throw e; echecs.push(nom); return null } }
  const [rapport, rga, sis, radon, cav, mvt, cat] = await Promise.all([
    tryIt('Rapport Géorisques', () => getJson(`${API}/resultats_rapport_risque?${ll}`, signal)),
    tryIt('Retrait-gonflement des argiles', () => getJson(`${API}/rga?${ll}`, signal)),
    lieu.insee ? tryIt('Zonage sismique', () => getJson(`${API}/zonage_sismique?code_insee=${lieu.insee}`, signal)) : null,
    lieu.insee ? tryIt('Radon', () => getJson(`${API}/radon?code_insee=${lieu.insee}`, signal)) : null,
    tryIt('Cavités souterraines', () => getJson(`${API}/cavites?${ll}&rayon=${RAYON_CAVITES}&page_size=100`, signal)),
    tryIt('Mouvements de terrain', () => getJson(`${API}/mvt?${ll}&rayon=${RAYON_CAVITES}&page_size=100`, signal)),
    lieu.insee ? tryIt('Arrêtés de catastrophe naturelle', () => getJson(`${API}/gaspar/catnat?code_insee=${lieu.insee}&page_size=100`, signal)) : null,
  ])
  const rn = rapport?.risquesNaturels
  const zone = sis?.data?.[0]
  return {
    lieu, date: new Date().toLocaleDateString('fr-FR'), echecs,
    rga: rga && rga.exposition ? { code: String(rga.codeExposition ?? ''), texte: String(rga.exposition).replace(/^Exposition\s+/i, '').toLowerCase() } : rga ? { code: '0', texte: 'nul' } : null,
    nappe: rn?.remonteeNappe ? { present: !!rn.remonteeNappe.present, statut: rn.remonteeNappe.libelleStatutAdresse ?? '' } : null,
    seisme: zone ? { zone: +zone.code_zone, libelle: ['', 'très faible', 'faible', 'modérée', 'moyenne', 'forte'][+zone.code_zone] ?? '' } : null,
    radon: radon?.data?.[0] ? +radon.data[0].classe_potentiel : null,
    cavites: cav ? {
      n: cav.results ?? cav.data?.length ?? 0,
      proches: (cav.data ?? []).map((c: any): Cavite => ({ id: c.identifiant, type: c.type, nom: c.nom, repere: c.reperage_geo, d: dist(lieu.lon, lieu.lat, c.longitude, c.latitude) })).sort((a: Cavite, b: Cavite) => a.d - b.d).slice(0, 5),
    } : null,
    mvt: mvt ? {
      n: mvt.results ?? mvt.data?.length ?? 0,
      proches: (mvt.data ?? []).map((m: any) => ({ id: m.identifiant, type: m.type ?? m.libelle_type ?? 'mouvement de terrain', d: dist(lieu.lon, lieu.lat, m.longitude, m.latitude) })).sort((a: any, b: any) => a.d - b.d).slice(0, 5),
    } : null,
    catnat: cat ? {
      n: cat.results ?? cat.data?.length ?? 0,
      recents: (cat.data ?? []).map((c: any) => ({ date: c.date_debut_evt as string, risque: c.libelle_risque_jo as string }))
        .sort((a: { date: string }, b: { date: string }) => a.date.split('/').reverse().join('').localeCompare(b.date.split('/').reverse().join(''))).reverse().slice(0, 6),
    } : null,
    statuts: { retrait: rn?.retraitGonflementArgile?.libelleStatutCommune ?? undefined, mvt: rn?.mouvementTerrain?.libelleStatutAdresse ?? undefined },
  }
}

/** Emprise carrée (Web Mercator) de demi-côté r (m « Mercator ») autour du lieu */
export function bbox(lon: number, lat: number, r: number) {
  const x = (lon * 20037508.34) / 180
  const y = (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / rad) * 20037508.34 / 180
  return [x - r, y - r, x + r, y + r].map((v) => v.toFixed(1)).join(',')
}
const wms = (base: string, layer: string, b: string, transparent: boolean) =>
  `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${b}&WIDTH=640&HEIGHT=640&FORMAT=image/png&TRANSPARENT=${transparent ? 'TRUE' : 'FALSE'}`
const GR = 'https://www.georisques.gouv.fr/services'
export const planIgn = (b: string) => wms('https://data.geopf.fr/wms-r/wms', 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', b, false)
export const couche = {
  geol: (b: string) => wms('https://geoservices.brgm.fr/geologie', 'GEOLOGIE', b, false),
  rga: (b: string) => wms(GR, 'ALEARG', b, true),
  nappe: (b: string) => wms(GR, 'REMNAPPE_FR', b, true),
  cavites: (b: string) => wms(GR, 'CAVITE_LOCALISEE', b, true),
  mvt: (b: string) => wms(GR, 'MVT_LOCALISE', b, true),
}

export interface CarteDef { r: number; base: boolean; layers: ((b: string) => string)[]; credit: string; legende: string }
/** Les cartes du rapport (extraits centrés sur le site) */
export const CARTES: Record<'geol' | 'rga' | 'nappe' | 'cavites', CarteDef> = {
  geol: { r: 2000, base: false, layers: [couche.geol], credit: '© BRGM', legende: 'Extrait de la carte géologique au 1/50 000 (BRGM)' },
  rga: { r: 2000, base: true, layers: [couche.rga], credit: '© IGN · Géorisques / BRGM', legende: 'Carte d’aléa retrait-gonflement des argiles (georisques.gouv.fr)' },
  nappe: { r: 2000, base: true, layers: [couche.nappe], credit: '© IGN · Géorisques / BRGM', legende: 'Carte d’aléa remontées de nappe (georisques.gouv.fr)' },
  cavites: { r: 900, base: true, layers: [couche.mvt, couche.cavites], credit: '© IGN · Géorisques / BRGM', legende: 'Cavités souterraines et mouvements de terrain recensés (georisques.gouv.fr)' },
}

const s = (n: number, un: string, pl = un + 's') => `${n} ${n > 1 ? pl : un}`
const m = (d: number) => `${Math.round(d / 10) * 10} m`

export interface Section { id: string; titre: string; texte: string[]; source: string }

/** Rédige les paragraphes du rapport (même trame que le chapitre « Contexte géologique et risques naturels » d'un rapport de synthèse) */
export function sections(r: Rapport): Section[] {
  const out: Section[] = []
  const na = 'Donnée indisponible auprès du service (à vérifier sur georisques.gouv.fr).'
  const { commune } = r.lieu
  out.push({
    id: 'rga', titre: 'Risque de retrait-gonflement des argiles', source: 'georisques.gouv.fr',
    texte: [!r.rga ? na : r.rga.code === '0' || r.rga.texte === 'nul'
      ? 'Le site est en dehors des zones d’aléa vis-à-vis du risque de retrait-gonflement des argiles.'
      : `Le site est dans une zone d’aléa ${r.rga.texte} vis-à-vis du risque de retrait-gonflement des argiles.${r.rga.code === '3' || r.rga.code === '2' ? ' Les dispositions constructives de la loi ELAN (étude géotechnique préalable de type G1 et G2, art. R.132-3 du code de la construction) s’appliquent.' : ''}`],
  })
  out.push({
    id: 'nappe', titre: 'Risque d’inondation par remontée de nappe', source: 'georisques.gouv.fr',
    texte: [!r.nappe ? na : !r.nappe.present || /non connu/i.test(r.nappe.statut)
      ? 'Le site est en dehors des zones d’aléa vis-à-vis du risque d’inondation par remontée de la nappe dans les sédiments (inondation de cave).'
      : `Le site est concerné par le risque d’inondation par remontée de nappe (${r.nappe.statut.toLowerCase()}).`],
  })
  out.push({
    id: 'seisme', titre: 'Risque sismique', source: 'décrets n° 2010-1254 et 2010-1255 du 22 octobre 2010 ; georisques.gouv.fr',
    texte: [
      'Le zonage sismique français en vigueur depuis le 1er mai 2011 (articles R.563-1 à 8 et D.563-8-1 du Code de l’Environnement) repose sur une analyse probabiliste de l’aléa et divise la France en 5 zones de sismicité, de 1 (sismicité très faible) à 5 (sismicité forte).',
      !r.seisme ? na : `La commune de ${commune} et le site étudié se trouvent en zone de sismicité ${r.seisme.zone} (${r.seisme.libelle}). ${r.seisme.zone <= 1 ? 'Dans cette zone, les exigences sur le bâti neuf ne nécessitent pas une adaptation spécifique du projet vis-à-vis du risque sismique.' : 'Les règles de construction parasismique (Eurocode 8) s’appliquent selon la catégorie d’importance du bâtiment et la classe de sol.'}`,
    ],
  })
  const cav = r.cavites, mv = r.mvt
  const tx: string[] = []
  if (!cav) tx.push(na)
  else if (!cav.n) tx.push(`Aucune cavité souterraine n’est recensée dans un rayon de ${RAYON_CAVITES} m autour du site (BRGM / Géorisques).`)
  else {
    const c = cav.proches[0]
    tx.push(`${s(cav.n, 'cavité souterraine est recensée', 'cavités souterraines sont recensées')} dans un rayon de ${RAYON_CAVITES} m autour du site (BRGM / Géorisques). La plus proche, à environ ${m(c.d)}, est de type ${c.type}${c.repere ? ` (${c.repere})` : ''}${c.nom ? `, référence ${c.nom}` : ''}.`)
    if (c.d < 100) tx.push('Une cavité se situe à moins de 100 m : une enquête auprès de la mairie et de la DDT(M) et, selon les cas, des investigations spécifiques (géophysique, sondages) sont recommandées.')
  }
  tx.push(!mv ? na : !mv.n ? `Aucun mouvement de terrain n’est recensé dans un rayon de ${RAYON_CAVITES} m autour du site.` : `${s(mv.n, 'mouvement de terrain est recensé', 'mouvements de terrain sont recensés')} dans un rayon de ${RAYON_CAVITES} m ; le plus proche, à environ ${m(mv.proches[0].d)}, est de type ${mv.proches[0].type}.`)
  tx.push('Les bases nationales ne sont pas exhaustives : une enquête auprès de la mairie et des services de l’État (DDT(M)) reste nécessaire pour confirmer l’absence de cavité ou d’ancienne exploitation.')
  out.push({ id: 'cavites', titre: 'Risque lié aux cavités souterraines et mouvements de terrain', source: 'BRGM / georisques.gouv.fr', texte: tx })
  const div: string[] = []
  if (r.radon != null) div.push(`Radon : la commune est classée en catégorie ${r.radon} de potentiel radon${r.radon >= 3 ? ' (potentiel significatif : des dispositions de ventilation du soubassement sont à prévoir)' : r.radon === 1 ? ' (potentiel faible)' : ''}.`)
  if (r.catnat) div.push(r.catnat.n ? `${s(r.catnat.n, 'arrêté de catastrophe naturelle a été publié', 'arrêtés de catastrophe naturelle ont été publiés')} pour la commune (le plus récent : ${r.catnat.recents[0].risque.toLowerCase()}, ${r.catnat.recents[0].date}).` : 'Aucun arrêté de catastrophe naturelle n’a été publié pour la commune.')
  if (div.length) out.push({ id: 'autres', titre: 'Autres informations', source: 'georisques.gouv.fr (GASPAR)', texte: div })
  return out
}
