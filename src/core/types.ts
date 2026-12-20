import type { EssaiEau } from './eau'
export type Row = { z: number } & { [k: string]: number | null }

export interface Col {
  k: string; l: string; u: string; d: number | 'sci'
  plot?: 'line' | 'linepts' | 'mark'; color?: string; log?: number; sg?: string
  other?: 'harm' | 'geo'; nostat?: number; notip?: number; pl?: string; shape?: string
}
export interface DerivedSpec {
  id: string; l: string; u: string; d: number | 'sci'
  plot?: 'line' | 'linepts' | 'mark'; color?: string; log?: number; sg?: string
  other?: 'harm' | 'geo'; tip?: number; pl?: string
}
export interface TestSpec {
  key: string; tab: 'insitu' | 'labo'; group: string; track: string
  label: string; title: string; hint: string; cont?: boolean
  cols: Col[]; derived: DerivedSpec[]
}
/** Paramètre d'un essai : colonne saisie ou grandeur calculée */
export interface Param {
  id: string; l: string; u: string; d: number | 'sci'
  k?: string; derived?: boolean; nostat?: number; notip?: number; tip?: number
  plot?: 'line' | 'linepts' | 'mark'; color?: string; log?: number; sg?: string; other?: 'harm' | 'geo'; pl?: string
}

/** Couche du référentiel : `name` = unité stratigraphique / formation (nom de référence dans l'appli), `litho` = lithologie (ex. « Sable graveleux brun ») */
export interface Layer { id: string; name: string; litho?: string; /** formation (stratigraphie) commune à plusieurs couches de lithologies différentes ; absente = le nom de la couche */ form?: string; color: string; gam?: number; k0?: number; prof: string; /** limites de la couche dans le profil (m/TN) ; base vide sur la dernière = fond du sondage */ top?: number; base?: number; /** modèle géotechnique : description du faciès, commentaires, α imposé */ desc?: string; com?: string; alpha?: number; /** cisaillement retenu pour la stabilité des talus : c' (kPa), φ' (°), cu (kPa) ; absent = moyenne des essais */ c?: number; phi?: number; cu?: number }
/** `strat` : nom de formation saisi pour cette strate (relevé, import de coupes), en plus de la couche `layerId` */
export interface Stratum { id: string; layerId: string; top: number; base: number; strat?: string }
export interface Profile { id: string; name: string }
export interface FormationInfo { name: string; desc?: string; com?: string; alpha?: number; /** couleur unique de la formation (mode Stratigraphie) ; absente = celle de sa première couche */ color?: string }

export interface EquipTube { t: 'plein' | 'crepine' | 'tete'; z0: number; z1: number; d?: string }
export interface EquipFill { m: 'ciment' | 'bentonite' | 'sable' | 'deblais'; z0: number; z1: number }
export interface EquipWater { z: number; date?: string }
/** Équipement de forage : piézomètre, tubage, remplissages de l'annulaire, niveaux d'eau, capot */
export interface Equip { tubes: EquipTube[]; fills: EquipFill[]; eau: EquipWater[]; capot: 'aucun' | 'bouche' | 'affleurant'; fond: boolean }

export interface Sondage {
  id: string; name: string
  x?: number; y?: number; zt?: number; grp?: string; nappe?: number
  px?: number; py?: number; nappeDate?: string
  /** Position GPS d'origine (WGS84, degrés décimaux) lue dans l'en-tête d'un relevé de forage */
  lat?: number; lon?: number
  strata: Stratum[]
  data: Record<string, Row[]>
  equip?: Equip
  outil?: { k: string; d: string }
  /** Symbole choisi sur le plan : type d'icône (SP, SC, SD, TA, PZ…) ou « none » (simple pastille) ; absent = déduit du nom */
  sym?: string
  /** Renseignements de l'en-tête des coupes imprimables : machine, outil (texte), diamètre, dates, observation */
  meta?: Record<string, string>
}

export interface CalcPar { gw: number; gam: number; k0: number; a: number; er: number; nkt: number; M: number; H: number; A: number; Mp: number }

export interface PlanImgPt { px: number; py: number; x: number; y: number }
/** Plan de masse calé : a et b = deux premiers points de calage ; pts = tous les points (≥ 2), ajustés par moindres carrés (rotation, échelle, translation) */
export interface PlanImg { name: string; src: string; w: number; h: number; a: PlanImgPt; b: PlanImgPt; pts?: PlanImgPt[] }

/** Plateforme projetée d'un ouvrage : niveau fini (NGF) et épaisseur de structure sous ce niveau (dallage + couche de forme) */
/** Emprise d'un ouvrage tracée sur le plan d'implantation : polygone en coordonnées du plan (m) ; les sondages qui tombent dedans prennent son ouvrage */
export interface Emprise { id: string; /** ouvrage (groupe des sondages) */ grp: string; pts: [number, number][] }
export interface Plateforme { id: string; nom: string; /** ouvrage (groupe des sondages) ; '' = sondages sans ouvrage */ grp: string; zFini: number | null; /** m */ ep: number; /** surface (m²) pour les volumes indicatifs */ surf?: number; /** ancrage propre à la plateforme (sinon valeurs globales) */ ancLayer?: string; ancH?: number; /** élévation du bâtiment au-dessus du RDC : nombre d'étages (absent = non représentée), hauteur d'étage (m), toiture */ etages?: number; hEt?: number; toit?: 'terrasse' | 'pans'; /** sous-sols sous le RDC : nombre, hauteur plancher à plancher (m) ; les terrassements partent du plancher du dernier sous-sol */ ss?: number; hSS?: number; /** bord de la fouille : talus (défaut) ou soutènement vertical */ bord?: 'talus' | 'paroi' }
/** Terrassements de rattrapage : plateformes, exceptions par sondage (id de plateforme, '' = aucune), couches à purger sous le fond de forme */
export interface Terrass { plats: Plateforme[]; forc: Record<string, string>; purge?: string[]; /** ancrage global des fondations : couche et hauteur dans la couche (m) */ anc?: { layerId: string; h: number }; /** cotes d'assise forcées par sondage (NGF) */ assise?: Record<string, number>; /** hauteur de fondation sous le fond de forme au-delà de laquelle on alerte (m) */ hMax?: number; /** épaisseur maximale de la semelle (m) : au-delà, le reste jusqu'à l'assise est en gros béton */ hSem?: number; /** cote de nappe de projet (NGF, ex. niveau des plus hautes eaux) : remplace la nappe mesurée */ nappeProj?: number; /** pente des talus de fouille (horizontal / vertical, 1,5 = 3/2) */ talus?: number; /** hauteur verticale de référence pour l'affichage de la pente (« 3 H pour 2 V » : talus 1,5, talusV 2) */ talusV?: number; /** coefficient de sécurité minimal des talus (Taylor) */ fTalus?: number; /** profondeur de fouille ou de tranchée au-delà de laquelle on alerte sur le blindage (m) */ blind?: number; /** couches réutilisables en remblai (absent : toutes sauf les couches à purger) */ reemploi?: string[]; /** coefficient de foisonnement pour le transport des déblais */ foison?: number; /** seuil d'alerte sur le Pl* à l'assise (MPa) */ plMin?: number }

export interface Project {
  name: string
  /** Adresse ou lieu du site (rapport des risques naturels, fond de plan) */
  adresse?: string
  /** N° de dossier (affaire) : repris dans l'en-tête des coupes imprimables et le cartouche du plan */
  dossier?: string
  /** Position géocodée de l'adresse (WGS84), Géoplateforme IGN */
  adresseGeo?: { label: string; context: string; lon: number; lat: number; insee: string; commune: string }
  profiles: Profile[]
  layers: Layer[]
  /** modèle géotechnique par formation (synthèse par formation) : description, commentaires, α imposé, par nom de formation */
  formations?: FormationInfo[]
  sondages: Sondage[]
  activeId: string | null
  ngf: boolean
  crs: string
  geo: Record<string, number>
  par: Partial<CalcPar> & { p0auto?: boolean }
  gprof: Record<string, string>
  gniv: Record<string, number>
  /** Plan de masse importé (image calée sur deux points de coordonnées connues) */
  planImg?: PlanImg
  /** Plan d'implantation de référence : listes de sondages prévus et annulés (« SD1-SD8, SD4 bis, SP1-SP4 »), contrôlées à chaque modification */
  refPlan?: { prevus: string; annules: string }
  /** Terrassements : plateformes projetées des ouvrages (RDC, sous-sol…) */
  terrass?: Terrass
  /** Emprises des ouvrages tracées sur le plan */
  emprises?: Emprise[]
  /** carte géologique harmonisée BD Charm-50 importée, découpée autour du chantier (Lambert-93) */
  geolCharm?: import('@/features/geol/charm').Charm
  /** Essais d'eau (perméabilité Porchet, Matsuo, Lefranc, Lugeon, suivi piézométrique) : relevés et dépouillement */
  eau?: EssaiEau[]
  /** Données du module « Essais bruts » conservées telles quelles */
  depouillement?: unknown
}

export interface Ctx { proj: Project; sd: Sondage }
export interface Stats { n: number; mean: number; min: number; max: number; std: number | null; harm: number | null; geo: number | null }

/** Nom d'une couche à afficher : stratigraphie (formation, `name`) ou lithologie (`litho`, à défaut le nom) */
export type NomMode = 'strat' | 'litho'
export const nomCouche = (l: Pick<Layer, 'name' | 'litho' | 'form'> | undefined | null, mode: NomMode): string => !l ? '' : mode === 'litho' ? (l.litho?.trim() || l.name) : (l.form?.trim() || l.name)
