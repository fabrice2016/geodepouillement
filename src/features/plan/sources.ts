import { tileBounds } from '@/lib/geo'

/** Fonds de carte et couches thématiques du plan d'implantation (services publics français, sans clé, accessibles depuis un navigateur) */
export interface TileSrc { id: string; label: string; group: string; credit: string; url: (z: number, x: number, y: number) => string; maxZ: number }

const wmts = (layer: string, style: string, fmt: string) => (z: number, x: number, y: number) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${encodeURIComponent(style)}&FORMAT=${fmt}&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`
const wms = (base: string, layer: string, opaque = false) => (z: number, x: number, y: number) => {
  const b = tileBounds(z, x, y)
  return `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${b.join(',')}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=${opaque ? 'FALSE' : 'TRUE'}`
}
const IGNR = 'https://data.geopf.fr/wms-r/wms', IGNV = 'https://data.geopf.fr/wms-v/wms', BRGMR = 'https://geoservices.brgm.fr/risques'
const IGN = '© IGN – Géoplateforme', GR = '© Géorisques / BRGM'

export const BASES: TileSrc[] = [
  { id: 'ign-plan', label: 'Plan IGN', group: 'Fonds de carte', credit: IGN, maxZ: 19, url: wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'normal', 'image/png') },
  { id: 'ign-ortho', label: 'Photographie aérienne IGN', group: 'Fonds de carte', credit: IGN, maxZ: 20, url: wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'normal', 'image/jpeg') },
  { id: 'ign-scan50', label: 'SCAN 50 historique (1950)', group: 'Archives historiques', credit: IGN, maxZ: 16, url: wms(IGNR, 'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', true) },
  { id: 'ign-1950', label: 'Photographies aériennes 1950-1965', group: 'Archives historiques', credit: IGN, maxZ: 18, url: wms(IGNR, 'ORTHOIMAGERY.ORTHOPHOTOS.1950-1965', true) },
  { id: 'ign-1965', label: 'Photographies aériennes 1965-1980', group: 'Archives historiques', credit: IGN, maxZ: 18, url: wms(IGNR, 'ORTHOIMAGERY.ORTHOPHOTOS.1965-1980', true) },
  { id: 'ign-1980', label: 'Photographies aériennes 1980-1995', group: 'Archives historiques', credit: IGN, maxZ: 18, url: wms(IGNR, 'ORTHOIMAGERY.ORTHOPHOTOS.1980-1995', true) },
  { id: 'osm', label: 'OpenStreetMap', group: 'Fonds de carte', credit: '© les contributeurs d’OpenStreetMap', maxZ: 19, url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png` },
]
export const OVERLAYS: TileSrc[] = [
  { id: 'cadastre', label: 'Parcelles cadastrales', group: 'Cadastre et urbanisme (IGN)', credit: IGN, maxZ: 19, url: wmts('CADASTRALPARCELS.PARCELLAIRE_EXPRESS', 'PCI vecteur', 'image/png') },
  { id: 'sections', label: 'Sections cadastrales', group: 'Cadastre et urbanisme (IGN)', credit: IGN, maxZ: 19, url: wms(IGNV, 'CADASTRALPARCELS.SECTIONS') },
  { id: 'urba', label: 'Documents d’urbanisme (PLU, cartes communales)', group: 'Cadastre et urbanisme (IGN)', credit: IGN + ' / Géoportail de l’urbanisme', maxZ: 19, url: wms(IGNV, 'du') },
  { id: 'zonage', label: 'Zonages d’urbanisme', group: 'Cadastre et urbanisme (IGN)', credit: IGN + ' / Géoportail de l’urbanisme', maxZ: 19, url: wms(IGNV, 'zone_secteur') },
  { id: 'prescr', label: 'Prescriptions d’urbanisme', group: 'Cadastre et urbanisme (IGN)', credit: IGN + ' / Géoportail de l’urbanisme', maxZ: 19, url: wms(IGNV, 'prescription') },
  { id: 'sup', label: 'Servitudes d’utilité publique', group: 'Cadastre et urbanisme (IGN)', credit: IGN + ' / Géoportail de l’urbanisme', maxZ: 19, url: wms(IGNV, 'sup') },
  { id: 'bati', label: 'Bâtiments (BD TOPO)', group: 'IGN – topographie et relief', credit: IGN, maxZ: 19, url: wms(IGNV, 'BDTOPO-GEOPO-BATI_WLD_WGS84G') },
  { id: 'courbes', label: 'Courbes de niveau', group: 'IGN – topographie et relief', credit: IGN, maxZ: 19, url: wms(IGNR, 'ELEVATION.CONTOUR.LINE') },
  { id: 'ombrage', label: 'Estompage du relief (MNT)', group: 'IGN – topographie et relief', credit: IGN, maxZ: 17, url: wms(IGNR, 'ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW') },
  { id: 'lidar', label: 'Relief LiDAR HD (ombré)', group: 'IGN – topographie et relief', credit: IGN + ' LiDAR HD', maxZ: 19, url: wms(IGNR, 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW') },
  { id: 'ocsge', label: 'Occupation du sol (OCS GE 2021-2023)', group: 'IGN – topographie et relief', credit: IGN + ' OCS GE', maxZ: 19, url: wms(IGNR, 'OCSGE.COUVERTURE.2021-2023') },
  { id: 'geol-scan', label: 'Carte géologique 1/50 000 scannée, non vectorisée (BRGM)', group: 'Géologie', credit: '© BRGM', maxZ: 18, url: wms('https://geoservices.brgm.fr/geologie', 'GEOLOGIE', true) },
  { id: 'geol', label: 'Carte géologique 1/50 000 (BRGM)', group: 'Géologie', credit: '© BRGM', maxZ: 16, url: wms('https://geoservices.brgm.fr/geologie', 'SCAN_H_GEOL50') },
  { id: 'camino', label: 'Cadastre minier (concessions)', group: 'Géologie', credit: IGN, maxZ: 19, url: wms(IGNV, 'CAMINO') },
  { id: 'failles', label: 'Failles et déformations récentes', group: 'Géologie', credit: '© BRGM', maxZ: 19, url: wms(BRGMR, 'NEOPAL_FAILLE') },
  { id: 'bss', label: 'Forages BSS (Banque du sous-sol)', group: 'Géologie', credit: '© BRGM – InfoTerre', maxZ: 19, url: wms('https://geoservices.brgm.fr/geologie', 'BSS_TOTAL_AVEC_LABEL') },
  { id: 'rga', label: 'Retrait-gonflement des argiles', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'ALEARG') },
  { id: 'cavites', label: 'Cavités souterraines', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'CAVITE_LOCALISEE') },
  { id: 'mvt', label: 'Mouvements de terrain', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'MVT_LOCALISE') },
  { id: 'nappe', label: 'Remontées de nappe', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'REMNAPPE_FR') },
  { id: 'seisme', label: 'Zonage sismique', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'risq_zonage_sismique') },
  { id: 'radon', label: 'Potentiel radon', group: 'Géorisques', credit: GR, maxZ: 19, url: wms('https://www.georisques.gouv.fr/services', 'RADON') },
]
