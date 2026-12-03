import { tileBounds } from '@/lib/geo'

/** Fonds de carte et couches thématiques du plan d'implantation (services publics français, sans clé, accessibles depuis un navigateur) */
export interface TileSrc { id: string; label: string; group: string; credit: string; url: (z: number, x: number, y: number) => string; maxZ: number }

const wmts = (layer: string, style: string, fmt: string) => (z: number, x: number, y: number) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${encodeURIComponent(style)}&FORMAT=${fmt}&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`
const wms = (base: string, layer: string) => (z: number, x: number, y: number) => {
  const b = tileBounds(z, x, y)
  return `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${b.join(',')}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE`
}
const IGN = '© IGN – Géoplateforme', GR = '© Géorisques / BRGM'

export const BASES: TileSrc[] = [
  { id: 'ign-plan', label: 'Plan IGN', group: 'Fonds de carte', credit: IGN, maxZ: 19, url: wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'normal', 'image/png') },
  { id: 'ign-ortho', label: 'Photographie aérienne IGN', group: 'Fonds de carte', credit: IGN, maxZ: 20, url: wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'normal', 'image/jpeg') },
  { id: 'osm', label: 'OpenStreetMap', group: 'Fonds de carte', credit: '© les contributeurs d’OpenStreetMap', maxZ: 19, url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png` },
]
export const OVERLAYS: TileSrc[] = [
  { id: 'cadastre', label: 'Parcelles cadastrales', group: 'Plans', credit: IGN, maxZ: 19, url: wmts('CADASTRALPARCELS.PARCELLAIRE_EXPRESS', 'PCI vecteur', 'image/png') },
  { id: 'geol', label: 'Carte géologique 1/50 000 (BRGM)', group: 'Géologie', credit: '© BRGM', maxZ: 16, url: wms('https://geoservices.brgm.fr/geologie', 'SCAN_H_GEOL50') },
  { id: 'bss', label: 'Forages BSS (Banque du sous-sol)', group: 'Géologie', credit: '© BRGM – InfoTerre', maxZ: 19, url: wms('https://geoservices.brgm.fr/geologie', 'BSS_TOTAL_AVEC_LABEL') },
  { id: 'rga', label: 'Retrait-gonflement des argiles', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'ALEARG') },
  { id: 'cavites', label: 'Cavités souterraines', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'CAVITE_LOCALISEE') },
  { id: 'mvt', label: 'Mouvements de terrain', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'MVT_LOCALISE') },
  { id: 'nappe', label: 'Remontées de nappe', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'REMNAPPE') },
  { id: 'seisme', label: 'Zonage sismique', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'risq_zonage_sismique') },
  { id: 'radon', label: 'Potentiel radon', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'RADON') },
]
