import { feuilleGeol, libFeuille, type Feuille } from '@/features/geol/feuille'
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
  inond: Inondation | null
  /** feuille de la carte géologique au 1/50 000 qui couvre le site */
  feuille?: Feuille | null
  /** légende des formations autour du site (BD Charm-50 importée dans le projet), dans l'ordre de la carte ; d = distance au site (m) */
  geolLeg?: { notation: string; descr: string; rgb: string; d: number }[]
  geolLegR?: number
  /** sources non joignables */
  echecs: string[]
}

export interface Ppr { id: string; nom: string; modele: string; zones: string[]; revision: boolean; inondation: boolean }
export type Freq = 'fréquent' | 'moyen' | 'rare' | null
/** Inondation au droit du site : PPR de la commune, atlas, TRI, PAPI et surfaces inondables au point exact */
export interface Inondation {
  pprs: Ppr[]
  azi: string[]; tri: string[]; papi: string[]
  /** crue de débordement, ruissellement, submersion marine : fréquence de la plus fréquente des surfaces inondables qui recouvre le site (null : hors surface cartographiée) */
  surfaces: { debordement: Freq; ruissellement: Freq; submersion: Freq } | null
  /** la commune porte un PPR inondation approuvé / prescrit (couches communales Géorisques, test au point) */
  pprApprouve: boolean | null; pprPrescrit: boolean | null
  /** idem à moins d'environ 100 m du site */
  proches: { debordement: Freq; ruissellement: Freq; submersion: Freq } | null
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
  const [rapport, rga, sis, radon, cav, mvt, cat, inond, feuille] = await Promise.all([
    tryIt('Rapport Géorisques', () => getJson(`${API}/resultats_rapport_risque?${ll}`, signal)),
    tryIt('Retrait-gonflement des argiles', () => getJson(`${API}/rga?${ll}`, signal)),
    lieu.insee ? tryIt('Zonage sismique', () => getJson(`${API}/zonage_sismique?code_insee=${lieu.insee}`, signal)) : null,
    lieu.insee ? tryIt('Radon', () => getJson(`${API}/radon?code_insee=${lieu.insee}`, signal)) : null,
    tryIt('Cavités souterraines', () => getJson(`${API}/cavites?${ll}&rayon=${RAYON_CAVITES}&page_size=100`, signal)),
    tryIt('Mouvements de terrain', () => getJson(`${API}/mvt?${ll}&rayon=${RAYON_CAVITES}&page_size=100`, signal)),
    lieu.insee ? tryIt('Arrêtés de catastrophe naturelle', () => getJson(`${API}/gaspar/catnat?code_insee=${lieu.insee}&page_size=100`, signal)) : null,
    tryIt('Plans de prévention des inondations', () => collectInondation(lieu, signal)),
    tryIt('Feuille géologique', () => feuilleGeol(lieu.lon, lieu.lat, signal)),
  ])
  const rn = rapport?.risquesNaturels
  const zone = sis?.data?.[0]
  return {
    lieu, date: new Date().toLocaleDateString('fr-FR'), echecs, inond, feuille,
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

const noms = (j: any, k: string) => ((j?.data ?? []) as any[]).map((x) => String(x[k] ?? '').trim().replace(/[\s,;.]+$/, '')).filter(Boolean)
const FREQ: [string, Freq][] = [['01FOR', 'fréquent'], ['02MOY', 'moyen'], ['04FAI', 'rare']]
const SURF: Record<'debordement' | 'ruissellement' | 'submersion', string> = { debordement: '01', ruissellement: '02', submersion: '03' }

/** Couche colorée au droit du site ? 2 : sur le site, 1 : à moins de ~100 m, 0 : non (image de 21 × 21 pixels centrée sur le site, ~10 m par pixel) */
async function pixelPositif(url: string): Promise<0 | 1 | 2> {
  if (typeof document === 'undefined') return 0
  const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ko(new Error('image')); i.src = url })
  const c = document.createElement('canvas'); c.width = c.height = 21
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 21, 21)
  const d = g.getImageData(0, 0, 21, 21).data
  if (d[(10 * 21 + 10) * 4 + 3] > 0) return 2
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return 1
  return 0
}
const petite = (base: string, layer: string, b: string) => `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${b}&WIDTH=21&HEIGHT=21&FORMAT=image/png&TRANSPARENT=TRUE`

async function collectInondation(lieu: Lieu, signal?: AbortSignal): Promise<Inondation> {
  const ci = lieu.insee ? `code_insee=${lieu.insee}` : ''
  const b = bbox(lieu.lon, lieu.lat, 150)
  const test = async (layer: string) => { try { return await pixelPositif(petite('https://www.georisques.gouv.fr/services', layer, b)) } catch { return null } }
  const [ppr, azi, tri, papi] = await Promise.all([
    lieu.insee ? getJson(`${API}/gaspar/pprn?codeInsee=${lieu.insee}&page_size=100`, signal).catch(() => null) : null,
    ci ? getJson(`${API}/gaspar/azi?${ci}`, signal).catch(() => null) : null,
    ci ? getJson(`${API}/gaspar/tri?${ci}`, signal).catch(() => null) : null,
    ci ? getJson(`${API}/gaspar/papi?${ci}`, signal).catch(() => null) : null,
  ])
  const pprs: Ppr[] = ((ppr?.content ?? []) as any[]).map((p) => ({
    id: p.idGaspar, nom: p.libPpr, modele: p.modeleProcedure ?? '', revision: !!p.etatRevision,
    zones: (p.zonageReglementaire?.listTypeReg ?? []).map((z: any) => String(z.nom ?? z.codeZone).replace(/^zone\s*:\s*/i, 'zone ')),
    inondation: /^PPRN-(I|Sm|S)\b|inond|submersion/i.test(`${p.modeleProcedure} ${p.libPpr}`),
  }))
  const [pa, pp] = await Promise.all([test('PPRN_COMMUNE_RISQINOND_APPROUV'), test('PPRN_COMMUNE_RISQINOND_PRESCRIT')])
  const tests = await Promise.all((Object.keys(SURF) as (keyof typeof SURF)[]).flatMap((k) => FREQ.map(async ([suf, f]) => ({ k, f, v: await test(`ALEA_SYNT_${SURF[k]}_${suf}_FXX`) }))))
  const tri_ = noms(tri, 'libelle_tri')
  const pire = (k: keyof typeof SURF, niveau: number): Freq => FREQ.map(([, f]) => f).find((f) => tests.some((t) => t.k === k && t.f === f && (t.v ?? 0) >= niveau)) ?? null
  const dispo = tests.some((t) => t.v !== null)
  return { pprs, azi: noms(azi, 'libelle_azi'), tri: tri_, papi: noms(papi, 'libelle_papi'), pprApprouve: pa === null ? null : pa === 2, pprPrescrit: pp === null ? null : pp === 2, surfaces: dispo ? { debordement: pire('debordement', 2), ruissellement: pire('ruissellement', 2), submersion: pire('submersion', 2) } : null, proches: dispo ? { debordement: pire('debordement', 1), ruissellement: pire('ruissellement', 1), submersion: pire('submersion', 1) } : null }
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

/** Image de légende d'un service (GetLegendGraphic), éventuellement recadrée en hauteur [y0, y1] */
export interface LegImg { url: string; w: number; h: number; y0?: number; y1?: number }
export interface CarteDef { r: number; base: boolean; layers: ((b: string) => string)[]; credit: string; legende: string; leg?: LegImg[]; echelleLeg?: number; noteLeg?: string }
const legUrl = (layer: string) => `${GR}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&FORMAT=image/png&LAYER=${layer}&SLD_VERSION=1.1.0`
/** Les cartes du rapport (extraits centrés sur le site) */
export const CARTES: Record<'geol' | 'rga' | 'nappe' | 'cavites' | 'inond', CarteDef> = {
  geol: { r: 2000, base: false, layers: [couche.geol], credit: '© BRGM', legende: 'Extrait de la carte géologique au 1/50 000 (BRGM)', noteLeg: 'Légende : voir la feuille et la notice de la carte géologique au 1/50 000 (infoterre.brgm.fr), qui ne sont pas disponibles en données ouvertes.' },
  rga: { r: 2000, base: true, layers: [couche.rga], credit: '© IGN · Géorisques / BRGM', legende: 'Carte d’aléa retrait-gonflement des argiles (georisques.gouv.fr)', leg: [{ url: legUrl('ALEARG'), w: 167, h: 180, y0: 0, y1: 92 }] },
  nappe: { r: 2000, base: true, layers: [couche.nappe], credit: '© IGN · Géorisques / BRGM', legende: 'Carte d’aléa remontées de nappe (georisques.gouv.fr)', leg: [{ url: legUrl('REMNAPPE_FR'), w: 360, h: 614, y0: 524, y1: 614 }] },
  inond: { r: 2000, base: true, layers: [(b) => wms(GR, 'ALEA_SYNT_01_04FAI_FXX', b, true), (b) => wms(GR, 'ALEA_SYNT_01_02MOY_FXX', b, true), (b) => wms(GR, 'ALEA_SYNT_02_02MOY_FXX', b, true)], credit: '© IGN · Géorisques', legende: 'Surfaces inondables des territoires à risque important (TRI) : débordement rare et moyen, ruissellement moyen (georisques.gouv.fr)', echelleLeg: 0.8, leg: [{ url: legUrl('ALEA_SYNT_01_04FAI_FXX'), w: 195, h: 35 }, { url: legUrl('ALEA_SYNT_01_02MOY_FXX'), w: 216, h: 35 }, { url: legUrl('ALEA_SYNT_02_02MOY_FXX'), w: 216, h: 35 }] },
  cavites: { r: 900, base: true, layers: [couche.mvt, couche.cavites], credit: '© IGN · Géorisques / BRGM', legende: 'Cavités souterraines et mouvements de terrain recensés (georisques.gouv.fr)', echelleLeg: 0.55, leg: [{ url: legUrl('CAVITE_LOCALISEE'), w: 151, h: 267 }, { url: legUrl('MVT_LOCALISE'), w: 160, h: 151 }] },
}

/** note sous l'extrait géologique : la feuille et sa notice quand le BRGM les donne */
/** phrase « au droit du site » d'après la BD Charm-50 importée */
export const phraseGeol = (r: Rapport) => { const f = r.geolLeg?.find((x) => x.d === 0); return f ? `D’après la carte géologique harmonisée au 1/50 000 (BD Charm-50, BRGM), le site se trouve sur la formation ${f.notation} : ${f.descr}.` : '' }
export const distGeol = (d: number) => (d === 0 ? 'au droit du site' : `à ${d < 100 ? Math.max(10, Math.round(d / 10) * 10) : Math.round(d / 50) * 50} m`)
export const noteGeol = (r: Rapport) => r.feuille ? `Légende : ${libFeuille(r.feuille)} de la carte géologique au 1/50 000 (BRGM) et sa notice : ${r.feuille.notice}` : CARTES.geol.noteLeg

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

const lst = (a: string[]) => a.length > 1 ? `${a.slice(0, -1).join(', ')} et ${a[a.length - 1]}` : a[0] ?? ''
/** Paragraphes ajoutés au contexte hydrogéologique : plans de prévention des inondations et surfaces inondables au droit du site */
export function hydroAuto(r: Rapport): string[] {
  const i = r.inond
  if (!i) return ['Les plans de prévention des inondations n’ont pas pu être consultés (service indisponible) : à vérifier auprès de la DDT(M) et sur georisques.gouv.fr.']
  const out: string[] = []
  const pi = i.pprs.filter((p) => p.inondation)
  if (pi.length) {
    out.push(`${s(pi.length, 'plan de prévention des risques d’inondation (PPRi) couvre', 'plans de prévention des risques d’inondation (PPRi) couvrent')} la commune de ${r.lieu.commune} : ${lst(pi.map((p) => `${p.nom}${p.zones.length ? ` (${p.zones.join(', ')})` : ''}${p.revision ? ', en révision' : ''}`))}.`)
    out.push('Le zonage réglementaire n’est pas accessible en données ouvertes à la parcelle : sa consultation (DDT(M), servitude d’utilité publique PM1 du Géoportail de l’urbanisme) est nécessaire pour savoir si le site est en zone réglementée et quelles prescriptions s’appliquent.')
  } else out.push(`Aucun plan de prévention des risques d’inondation (approuvé ou prescrit) n’est recensé pour la commune de ${r.lieu.commune} dans la base GASPAR.`)
  if (i.pprApprouve === false && i.pprPrescrit === false && !pi.length) out.push('Le site est en dehors des communes couvertes par un PPR inondation approuvé ou prescrit (Géorisques).')
  const autres = i.pprs.filter((p) => !p.inondation)
  if (autres.length) out.push(`${s(autres.length, 'autre PPR naturel est recensé', 'autres PPR naturels sont recensés')} sur la commune : ${lst(autres.map((p) => p.nom))}.`)
  if (i.azi.length) out.push(`Atlas de zones inondables : ${lst(i.azi)}.`)
  if (i.tri.length) out.push(`La commune est située dans un territoire à risque important d’inondation (TRI) : ${lst(i.tri)}.`)
  if (i.papi.length) out.push(`Programme d’actions de prévention des inondations (PAPI) : ${lst(i.papi)}.`)
  const sf = i.surfaces
  if (!i.tri.length) out.push('La commune n’appartient à aucun TRI : les surfaces inondables cartographiées (crue, ruissellement, submersion) ne couvrent pas le secteur, ce qui ne signifie pas l’absence d’aléa.')
  else if (sf) {
    const v = [sf.debordement && `débordement de cours d’eau (aléa ${sf.debordement})`, sf.ruissellement && `ruissellement (aléa ${sf.ruissellement})`, sf.submersion && `submersion marine (aléa ${sf.submersion})`].filter(Boolean) as string[]
    const pr = i.proches
    const vp = pr ? [pr.debordement && `débordement de cours d’eau (aléa ${pr.debordement})`, pr.ruissellement && `ruissellement (aléa ${pr.ruissellement})`, pr.submersion && `submersion marine (aléa ${pr.submersion})`].filter(Boolean) as string[] : []
    out.push(v.length ? `Le site se trouve dans une surface inondable cartographiée par ${lst(v)}.` : vp.length ? `Le site est hors des surfaces inondables cartographiées du TRI, mais à moins de 100 m environ d’une surface inondable par ${lst(vp)} : la précision du géocodage ne permet pas de conclure, à vérifier sur plan avec le levé du site.` : 'Le site est en dehors des surfaces inondables cartographiées (débordement de cours d’eau, ruissellement, submersion marine) du TRI.')
  }
  return out
}

/** Carte des surfaces inondables : seulement si le secteur est dans un TRI ou touché par une surface cartographiée */
export const avecCarteInond = (r: Rapport) => !!r.inond && (r.inond.tri.length > 0 || Object.values(r.inond.surfaces ?? {}).some(Boolean) || Object.values(r.inond.proches ?? {}).some(Boolean))

export interface LienSource { theme: string; label: string; url: string }
/** Sources locales à consulter en complément (Seine-Maritime et Eure) : visionneuses web sans interface de requête, donc proposées sous forme de liens */
export function sourcesComplementaires(r: Rapport): LienSource[] {
  const dep = r.lieu.insee.slice(0, 2), out: LienSource[] = []
  const commune = r.lieu.commune || r.lieu.label
  if (dep === '76' || dep === '27') out.push({ theme: 'Eaux souterraines', label: `SIGES Seine-Normandie (BRGM) : fiche de la commune de ${commune}`, url: `https://sigessn.brgm.fr/?page=consultation&code=ConsultSheet_Commune&searchCommune=${encodeURIComponent(commune.toLowerCase())}&buttonCommune=Rechercher` })
  if (dep === '76') {
    out.push({ theme: 'Inondation (PPRI)', label: 'Préfecture de la Seine-Maritime : information des acquéreurs et locataires, recherche par commune', url: 'https://www.seine-maritime.gouv.fr/Publications/Information-des-acquereurs-et-locataires-sur-les-risques-majeurs/Recherche-par-commune' })
    out.push({ theme: 'Cavités souterraines', label: 'Cavités souterraines de la Seine-Maritime (Géo-IDE)', url: 'https://carto2.geo-ide.din.developpement-durable.gouv.fr/frontoffice/?map=fde9e71e-83be-4e63-a8ec-9d6e587ed006#Descartes_08b09316-b3fa-8428-8cca-49fe71aebbe6tab0' })
    out.push({ theme: 'Cavités souterraines', label: 'Cavités souterraines de la Métropole Rouen Normandie (si la commune en fait partie)', url: 'https://sigapp.metropole-rouen-normandie.fr/www/w/env/cavites/' })
    out.push({ theme: 'Urbanisme (PLU)', label: 'Carte interactive du PLU de la Métropole Rouen Normandie (si la commune en fait partie)', url: 'https://sigapp.metropole-rouen-normandie.fr/www/w/urbanisme/pluigrandpublic/' })
  }
  if (dep === '27') out.push({ theme: 'Cavités souterraines', label: 'Cavités souterraines de l’Eure (Géo-IDE)', url: 'https://carto2.geo-ide.din.developpement-durable.gouv.fr/frontoffice/?map=71555e2c-3c36-4343-886d-633784a1605f' })
  return out
}
