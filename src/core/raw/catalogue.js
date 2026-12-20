// @ts-nocheck
/* Catalogue des essais (données seules) : extrait du moteur (engine.js) sans changement. Recréé pour chaque moteur,
   qui le complète (étalonnage des essais génériques). */
export function createCatalogue() {
/* ---------- 2. Catalogue des essais (piloté par données) ----------
   Un essai = une entrée. Ajouter un essai = ajouter une entrée ici + une méthode
   dans METHODES (même clé). key : clé d'essai de GéoDépouillement (DATA_KEYS).
   champs : paramètres d'essai (t : 'num' | 'choice') ; verif : valeur normative à confirmer.
   calib  : paramètres et tables d'étalonnage de l'appareil.
   sorties: colonnes exportées vers GD (k = colonne GD, d = décimales à l'export).
   auto   : réglages de l'aide automatique (heuristiques, NON normatifs).        */
const STATUTS = { retenu:{ l:'Retenu' }, ecarte:{ l:'Écarté' }, revoir:{ l:'À revoir' } };
const CATALOGUE = {
  pressio: {
    key:'pressio', label:'Pressiomètre Ménard', norme:'NF EN ISO 22476-4:2012',
    unitesP:{ MPa:1, bar:0.1, kPa:0.001 },
    brut:{ cols:[
      { k:'pr1',  l:'pr 1 s',  u:'unité P', procs:['B'] }, { k:'pr15', l:'pr 15 s', u:'unité P', procs:['B'] }, { k:'pr30', l:'pr 30 s', u:'unité P', procs:['B'] },
      { k:'p',    l:'pr',      u:'unité P', procs:['A', 'B'] },
      { k:'v1',   l:'V 1 s',   u:'cm³', procs:['B'] }, { k:'v15', l:'V 15 s', u:'cm³', procs:['A', 'B'] }, { k:'v30', l:'V 30 s', u:'cm³', procs:['A', 'B'] }, { k:'v60', l:'V 60 s', u:'cm³', procs:['A', 'B'] } ] },
    champs:[
      { k:'proc',  t:'choice', l:'Procédure (5.7.1)', opts:{ A:'A : pression unique, V à 15/30/60 s', B:'B : pressions et volumes à 1/15/30/60 s' }, def:'A' },
      { k:'unitP', t:'choice', l:'Unité de pression lue', opts:{ MPa:'MPa', bar:'bar', kPa:'kPa' }, def:'MPa' },
      { k:'hc',    t:'num', l:'Capteur de pression au-dessus du terrain (zc − zN)', u:'m', def:0, help:'Négatif s\'il est sous le terrain. ph = γi·(zc − zs) = γi·(hc + z), D.1.2.' },
      { k:'gi',    t:'num', l:'γi : poids volumique du liquide injecté', u:'kN/m³', def:10, help:'Eau ≈ 10 kN/m³ (valeur lue sur le rapport Geo-log d\'exemple).' },
      { k:'tube',  t:'choice', l:'Gaine / tube', opts:{ souple:'Gaine souple (D.5.2.2)', fendu:'Tube fendu (D.5.2.3)' }, def:'souple' },
      { k:'nu',    t:'num', l:'ν : coefficient de Poisson', def:0.33, help:'Par convention 0,33 (D.5.2.2).' }
    ],
    calib:{ champs:[
      { k:'lc',    t:'num', l:'lc : longueur de la cellule centrale', u:'mm', def:null, help:'B.4.2.2' },
      { k:'di',    t:'num', l:'di : diamètre intérieur du tube d\'étalonnage', u:'mm', def:null, help:'B.4.2.2' },
      { k:'Vp',    t:'num', l:'Vp : ordonnée à l\'origine de Vr = Vp + a·pr', u:'cm³', def:null, help:'B.4.2.1' },
      { k:'a',     t:'num', l:'a : coefficient de dilatation propre', u:'cm³/MPa', def:0, help:'Pente de Vr = f(pr) après contact avec le tube d\'étalonnage (B.4.2.1). Doit être < 6 cm³/MPa.' },
      { k:'Vcdir', t:'num', l:'Vc saisi directement (facultatif)', u:'cm³', def:null, help:'Remplace le calcul Vc = 0,25·π·lc·di² − Vp.' },
      { k:'pm',    t:'num', l:'pm : résistance propre de la membrane (information)', u:'MPa', def:null },
      { k:'pel',   t:'num', l:'pel : pression limite propre de la sonde (information)', u:'MPa', def:null },
      { k:'dc',    t:'num', l:'dc : diamètre extérieur de la cellule centrale', u:'mm', def:null, si:{ tube:'fendu' }, help:'D.5.2.3 : Vc = π·dc²/4·lc' },
      { k:'dci',   t:'num', l:'dci : diamètre extérieur de la partie interne (tube fendu)', u:'mm', def:null, si:{ tube:'fendu' }, help:'D.5.2.3 : Vt = π·dci²/4·lc' }
    ], tables:[ { k:'pe', l:'pe(Vr) : résistance propre de la sonde (étalonnage à l\'air)', cols:['Vr (cm³)', 'pe (MPa)'], help:'Une ligne « Vr;pe » par point ; interpolation linéaire (première méthode de D.1.3). Vide = pas de correction.' } ] },
    p0:true,
    sorties:[ {k:'EM', l:'EM', u:'MPa', d:2}, {k:'Pl', l:'pLM', u:'MPa', d:2}, {k:'Pf', l:'pfM', u:'MPa', d:2}, {k:'p0', l:'σhs (p0)', u:'MPa', d:3} ],
    verifier:[
      'Appliqué tel que lu dans la norme (D.1 à D.6, B.4.2) : p = pr + ph − pe(Vr), V = Vr − a·pr, Vc = 0,25·π·lc·di² − Vp, VL = Vc + 2·V1, EM (D.5.2.2 et D.5.2.3), pLMR = −B/A + 1/(A·VL).',
      'pe(Vr), D.1.3 : les trois méthodes sont disponibles (linéaire, puissance, double hyperbole). Puissance : m est cherché dans ]0 ; 1[ par balayage puis affinage (la norme ne dit pas comment le choisir). Double hyperbole : ajustée sur V = f(pe), la courbe expérimentale de la figure B.4, puis inversée numériquement ; la norme renvoie à D.4.3.3 sans préciser le sens de l\'ajustement.',
      'D.5.1 : la norme demande d\'augmenter δV si moins de 3 intervalles sans donner le pas ; ici +1 cm³ jusqu\'à 30 cm³. Le choix de mE (pente la plus faible) est appliqué à la lettre, y compris sur un segment bruité.',
      'D.3 : pfMi est l\'intersection des droites de fluage (groupe pseudo-élastique p1…p2, groupe plastique au-delà de p2). La norme laisse pfM entre pfMi et p2 : par défaut pfM = pfMi, ajustable avec avertissement hors de cet intervalle.',
      'Double hyperbole (D.4.3.3) : A5 et A6 ajustés par Nelder-Mead (la norme cite Gauss-Newton) sur les points p1…pn, et pLMDH obtenue par balayage puis dichotomie (la norme donne l\'équation du 3e degré). Mêmes résultats attendus ; non comparé à un logiciel agréé.',
      'D.4.4 : l\'erreur moyenne de chaque méthode est calculée sur ses propres points (3 derniers pour 1/V, p1…pn pour la double hyperbole) ; la norme ne précise pas le jeu de points de comparaison.',
      'σhs (p0) : la norme n\'en donne que le symbole dans les passages lus ; calcul de GéoDépouillement conservé, (K0·σ\'v0 + u0)/1000.',
      'Pl non atteinte (pLM > p) : exportée vide, car GéoDépouillement n\'accepte que des nombres ; la réserve est dans la traçabilité et le compte rendu d\'export.'
    ]
  },
  /* ===== Essais génériques (en place et laboratoire), pilotés par données : voir GEN plus bas ===== */
  cpt: { key:'cpt', gen:true, profile:true, short:'CPT', label:'Pénétromètre statique CPT/CPTu', norme:'NF EN ISO 22476-1',
    champs:[
      { k:'classe', t:'choice', l:'Classe d\'application', opts:{ 1:'Classe 1', 2:'Classe 2', 3:'Classe 3', 4:'Classe 4' }, def:'2' },
      { k:'cone', t:'choice', l:'Cône', opts:{ '10':'Standard 10 cm² (Ø 35,7 mm)', '5':'Mini 5 cm² (Ø 25,2 mm)', '15':'Large 15 cm² (Ø 43,7 mm)' }, def:'10' },
      { k:'a', t:'num', l:'a : rapport d\'aire nette de la pointe', u:'', def:null, help:'0,70 à 0,85 selon le certificat d\'étalonnage ; qt = qc + u2 · (1 − a)' },
      { k:'vit',  t:'num', l:'Vitesse d\'enfoncement moyenne', u:'mm/s', def:20 },
      { k:'incl', t:'num', l:'Inclinaison de la pointe en profondeur', u:'°', def:null },
      { k:'inclT',t:'num', l:'Inclinaison en tête', u:'°', def:null },
      { k:'z0qd', t:'num', l:'Zéro qc avant sondage', u:'kPa', def:null }, { k:'z0qf', t:'num', l:'Zéro qc après sondage', u:'kPa', def:null },
      { k:'z0fd', t:'num', l:'Zéro fs avant sondage', u:'kPa', def:null }, { k:'z0ff', t:'num', l:'Zéro fs après sondage', u:'kPa', def:null }
    ],
    keepPar:['classe', 'cone', 'a', 'vit'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'qc', l:'qc', u:'MPa' }, { k:'fs', l:'fs', u:'MPa' }, { k:'u2', l:'u2', u:'kPa' } ] },
    sorties:[ { k:'qc', l:'qc', u:'MPa', d:3 }, { k:'fs', l:'fs', u:'MPa', d:4 }, { k:'u2', l:'u2', u:'kPa', d:1 } ],
    verifier:[ 'Seuils repris de la fiche QA/QC : pas ≤ 5 cm, vitesse 20 ± 5 mm/s, inclinaison < 5° en profondeur et < 2° en tête, dérive du zéro ≤ 35 kPa (qc) et ≤ 5 kPa (fs) pour les classes 1 et 2, Rf entre 0,2 et 8 %.',
      'Les seuils de dérive des classes 3 et 4 ne figurent pas dans la fiche : le contrôle n\'est appliqué qu\'aux classes 1 et 2.',
      '« Paliers plats prolongés » : 5 valeurs identiques consécutives de qc (seuil choisi ici, non normatif).' ] },
  spt: { key:'spt', gen:true, short:'SPT', label:'SPT', norme:'NF EN ISO 22476-3',
    champs:[
      { k:'n0', t:'num', l:'N0 : coups d\'amorçage (15 cm, non compté)', u:'coups', def:null },
      { k:'n1', t:'num', l:'N1 : coups 15 → 30 cm', u:'coups', def:null },
      { k:'n2', t:'num', l:'N2 : coups 30 → 45 cm', u:'coups', def:null },
      { k:'er', t:'num', l:'ER : rapport d\'énergie étalonné', u:'%', def:60, help:'N60 = N × ER / 60 (mouton automatique : ER = 75 à 95 %, treuil et corde : 45 à 60 %)' },
      { k:'cb', t:'choice', l:'CB : diamètre du forage', opts:{ '1':'1,00 (65 à 115 mm)', '1.05':'1,05 (150 mm)', '1.15':'1,15 (200 mm)' }, def:'1' },
      { k:'cs', t:'choice', l:'CS : gaine du carottier', opts:{ '1':'1,00 (avec gaine)', '1.2':'1,20 (sans gaine)' }, def:'1' },
      { k:'cr', t:'choice', l:'CR : longueur des tiges', opts:{ off:'Non appliqué', auto:'Selon la profondeur (0,75 < 4 m · 0,85 · 0,95 · 1,00 > 10 m)' }, def:'off' }
    ],
    keepPar:['er', 'cb', 'cs', 'cr'], brut:null,
    sorties:[ { k:'N', l:'N (N1 + N2)', u:'coups', d:0 } ],
    verifier:[ 'N = N1 + N2 sur 30 cm après 15 cm d\'amorçage ; refus si plus de 50 coups pour 15 cm (alors N n\'est pas exporté).',
      'Remaniement de fond de trou : seuil « N0 très faible et N2 ≫ N1 » choisi ici (N0 ≤ 3, N2 ≥ 2·N1, N2 ≥ 6), non normatif.' ] },
  pdg: { key:'pdg', gen:true, profile:true, short:'DP', label:'Pénétromètre dynamique', norme:'NF EN ISO 22476-2',
    champs:[
      { k:'app', t:'choice', l:'Appareil (remplit M, H, A et la masse linéique des tiges)', opts:{ PANDA:'PANDA · marteau instrumenté, énergie mesurée à chaque coup', 'DPSH-B':'DPSH-B · 63,5 kg, 0,75 m', 'DPSH-A':'DPSH-A · 63,5 kg, 0,50 m', DPH:'DPH · 50 kg, 0,50 m', DPM:'DPM · 30 kg, 0,50 m', DPL:'DPL · 10 kg, 0,50 m', perso:'Personnalisé' }, def:'DPSH-B' },
      { k:'M', t:'num', l:'M : masse du mouton', u:'kg', def:63.5 }, { k:'H', t:'num', l:'H : hauteur de chute', u:'m', def:0.75 },
      { k:'A', t:'num', l:'A : section de la pointe', u:'cm²', def:20 }, { k:'Mp', t:'num', l:'M\' : masse enclume + guide + tiges', u:'kg', def:null, help:'Formule des Hollandais : qd = [M·g·H / (A·e)]·[M / (M + M\')], e = 0,10 / Nd10. Laisser vide pour la calculer à chaque profondeur avec les trois champs suivants.' },
      { k:'mEn', t:'num', l:'Masse enclume + guide', u:'kg', def:null }, { k:'mT', t:'num', l:'Masse linéique des tiges', u:'kg/m', def:6.3, help:'DPL, DPM : 3,0 kg/m · DPH, DPSH : 6,3 kg/m' }, { k:'mPt', t:'num', l:'Masse de la pointe', u:'kg', def:null },
      { k:'cad', t:'num', l:'Cadence de battage', u:'coups/min', def:null },
      { k:'inj', t:'choice', l:'Injection de boue / cône débordant', opts:{ non:'Non', oui:'Oui' }, def:'non' }
    ],
    keepPar:['app', 'M', 'H', 'A', 'Mp', 'mEn', 'mT', 'mPt', 'inj'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'nd', l:'Nd10', u:'coups/10 cm' }, { k:'qd', l:'qd (si connu)', u:'MPa' }, { k:'cr', l:'couple', u:'N·m' }, { k:'v', l:'v impact (PANDA)', u:'m/s' }, { k:'e', l:'enfoncement par coup (PANDA)', u:'mm' } ] },
    sorties:[ { k:'qd', l:'qd', u:'MPa', d:2 }, { k:'nd', l:'Nd10', u:'coups', d:1 } ],
    verifier:[ 'qd calculée avec la formule des Hollandais si la ligne ne donne pas qd (M\' obligatoire).', 'Cadence 15–30 coups/min ; couple > 100 N·m sans injection signalé (fiche QA/QC).' ] },
  forage: { key:'forage', gen:true, profile:true, short:'MWD', label:'Paramètres de forage (MWD)', norme:'NF EN ISO 22476-15',
    champs:[ { k:'ztn', t:'choice', l:'Capteur de profondeur mis à zéro au terrain naturel', opts:{ oui:'Oui', non:'Non' }, def:'oui' },
      { k:'cVIAd', l:'Étalonnage VIA, début de forage', u:'m/h', def:null, help:'Mesure à vide (capteur hors sol) avant le forage' }, { k:'cVIAf', l:'Étalonnage VIA, fin de forage', u:'m/h', def:null, help:'Mesure à vide après le forage' },
      { k:'cPOd', l:'Étalonnage PO, début de forage', u:'bar', def:null }, { k:'cPOf', l:'Étalonnage PO, fin de forage', u:'bar', def:null },
      { k:'cCRd', l:'Étalonnage CR, début de forage', u:'bar', def:null }, { k:'cCRf', l:'Étalonnage CR, fin de forage', u:'bar', def:null },
      { k:'Sv', t:'num', l:'Sv : section du vérin de poussée', u:'cm²', def:null, help:'Convertit PO en force : F = (PO − PO0) · Sv' }, { k:'km', t:'num', l:'km : constante du moteur de rotation', u:'N·m/bar', def:null, help:'CR net en N·m = (CR − CR0) · km' },
      { k:'Dt', t:'num', l:'Dt : diamètre du taillant', u:'mm', def:null }, { k:'Nrot', t:'num', l:'Vitesse de rotation', u:'tr/min', def:null },
      { k:'cPId', l:'Étalonnage PI, début de forage', u:'bar', def:null }, { k:'cPIf', l:'Étalonnage PI, fin de forage', u:'bar', def:null } ],
    keepPar:['ztn', 'Sv', 'km', 'Dt', 'Nrot', 'cVIAd', 'cVIAf', 'cPOd', 'cPOf', 'cCRd', 'cCRf', 'cPId', 'cPIf'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'VIA', l:'VIA', u:'m/h' }, { k:'PO', l:'PO', u:'bar' }, { k:'CR', l:'CR', u:'bar' }, { k:'PI', l:'PI', u:'bar' }, { k:'PR', l:'PR (retenue)', u:'bar' } ] },
    sorties:[ { k:'VIA', l:'VIA', u:'m/h', d:1 }, { k:'PO', l:'PO', u:'bar', d:1 }, { k:'CR', l:'CR', u:'bar', d:1 }, { k:'PI', l:'PI', u:'bar', d:1 }, { k:'PR', l:'PR (retenue)', u:'bar', d:1 } ],
    verifier:[ 'Pas ≤ 5 cm ; Id = PO·CR/VIA doit être > 0 ; PO = 0 signale un arrêt de poussée (artefact opérateur) et non un banc dur.',
      'Saut de profondeur : pas > 5 fois le pas médian et > 20 cm (seuil choisi ici, non normatif).' ] },
  w: { key:'w', gen:true, short:'w', label:'Teneur en eau, masses volumiques', norme:'NF EN ISO 17892-1, -2 et -3',
    champs:[
      { k:'sol', t:'choice', l:'Nature du sol (étuve)', opts:{ normal:'Courant : 105 °C', organique:'Gypsifère / organique : 50–60 °C' }, def:'normal' },
      { k:'T', t:'num', l:'Température d\'étuve', u:'°C', def:105 },
      { k:'mhT', t:'num', l:'Masse humide + tare', u:'g', def:null }, { k:'msT', t:'num', l:'Masse sèche + tare', u:'g', def:null }, { k:'tare', t:'num', l:'Tare', u:'g', def:0 },
      { k:'mh', t:'num', l:'Masse humide de l\'éprouvette (pour ρ)', u:'g', def:null }, { k:'V', t:'num', l:'Volume de l\'éprouvette', u:'cm³', def:null },
      { k:'rhos', t:'num', l:'ρs : masse volumique des grains', u:'Mg/m³', def:null },
      { k:'wd', t:'num', l:'w saisie directement (PV de laboratoire, si les masses sont inconnues)', u:'%', def:null }
    ],
    brut:null,
    sorties:[ { k:'w', l:'w', u:'%', d:1 }, { k:'rho', l:'ρ', u:'Mg/m³', d:2 }, { k:'rhod', l:'ρd', u:'Mg/m³', d:2 }, { k:'rhos', l:'ρs', u:'Mg/m³', d:2 } ],
    verifier:[ 'w = (m humide − m sèche) / (m sèche − tare) ; ρ = m / V ; ρd = ρ / (1 + w) ; e = ρs/ρd − 1 ; Sr = w·ρs / (e·ρw), ρw = 1 Mg/m³.', 'Étuve : 105 ± 5 °C, ou 50–60 °C pour les sols gypsifères et organiques ; Sr > 105 % = incohérence.' ] },
  granulo: { key:'granulo', gen:true, short:'Granulo', label:'Granulométrie', norme:'NF EN ISO 17892-4',
    champs:[ { k:'perte', t:'num', l:'Perte de masse après lavage et tamisage', u:'% de la masse sèche', def:null }, { k:'vbs', t:'num', l:'VBS : valeur de bleu du sol (facultative, classification GTR)', u:'g / 100 g', def:null } ],
    brut:{ cols:[ { k:'d', l:'diamètre', u:'mm' }, { k:'pas', l:'passant', u:'%' } ] },
    sorties:[ { k:'p80', l:'< 80 µm', u:'%', d:1 }, { k:'p2', l:'< 2 µm', u:'%', d:1 }, { k:'d50', l:'D50', u:'mm', d:3 } ],
    verifier:[ 'Interpolation linéaire du % passant en fonction de log10(d).', 'Perte de masse < 1 % ; décrochage à 63 µm : saut de plus de 10 points entre deux lectures voisines dont la pente est plus de 2,5 fois celle des segments voisins (seuil choisi ici, non normatif).' ] },
  atterberg: { key:'atterberg', gen:true, short:'Atterberg', label:'Limites d\'Atterberg', norme:'NF EN ISO 17892-12',
    champs:[
      { k:'meth', t:'choice', l:'Détermination de wL', opts:{ cone:'Cône de pénétration (relevés)', direct:'wL saisie' }, def:'cone' },
      { k:'wLd', t:'num', l:'wL saisie', u:'%', def:null, si:{ meth:'direct' } },
      { k:'penL', t:'num', l:'Pénétration de lecture de wL', u:'mm', def:20, si:{ meth:'cone' }, help:'NF EN ISO 17892-12, cône 80 g / 30° : wL est la teneur en eau à 20 mm de pénétration (17 mm dans l\'ancienne NF P 94-052-1).' },
      { k:'wp1', t:'num', l:'wP : 1re détermination', u:'%', def:null }, { k:'wp2', t:'num', l:'wP : 2e détermination', u:'%', def:null }, { k:'wS', t:'num', l:'wS : limite de retrait (facultative)', u:'%', def:null }
    ],
    brut:{ cols:[ { k:'pen', l:'pénétration', u:'mm' }, { k:'w', l:'teneur en eau', u:'%' } ], si:{ meth:'cone' } },
    sorties:[ { k:'wL', l:'wL', u:'%', d:1 }, { k:'wP', l:'wP', u:'%', d:1 }, { k:'IP', l:'IP', u:'%', d:1 } ],
    verifier:[ 'wL = teneur en eau à 20 mm de pénétration (NF EN ISO 17892-12, cône 80 g / 30° ; l\'ancienne NF P 94-052-1 lisait à 17 mm), par régression linéaire w = f(pénétration) sur 4 points ou plus.', 'WP < WL, IP > 0 ; position par rapport à la ligne A : IP = 0,73·(wL − 20) ; au-dessus de la ligne U (IP = 0,9·(wL − 8)) = aberrant (critère choisi ici).' ] },
  oedo: { key:'oedo', gen:true, short:'Œdo', label:'Œdomètre', norme:'NF EN ISO 17892-5',
    champs:[
      { k:'e0', t:'num', l:'e0 : indice des vides initial', def:null, help:'Vide = indice du premier palier.' },
      { k:'sigpm', t:'num', l:'σ\'p imposée (vide = construction de Casagrande)', u:'kPa', def:null }
    ],
    brut:{ cols:[ { k:'sig', l:'σ\'v', u:'kPa' }, { k:'e', l:'indice des vides e', u:'' } ] },
    sorties:[ { k:'sigp', l:'σ\'p', u:'kPa', d:0 }, { k:'Cc', l:'Cc', u:'', d:3 }, { k:'Cs', l:'Cs', u:'', d:3 }, { k:'e0', l:'e0', u:'', d:2 } ],
    verifier:[ 'Chargement = lignes jusqu\'à la plus forte contrainte, déchargement = lignes suivantes. Cc = pente de la droite vierge sur les 3 derniers points de chargement ; Cs = pente du déchargement.',
      'σ\'p : construction de Casagrande automatique (courbure maximale d\'une spline sur la courbe e–log σ\', axes normalisés) ; elle dépend de l\'échelle comme la construction à la main : contrôler visuellement.',
      'Fiche QA/QC : au moins 8 paliers, σ\'p encadrée par 2 points avant et 3 après, 0,10 ≤ Cs/Cc ≤ 0,25, rapport Δσ/σ = 1 (doublement ; toléré entre 1,8 et 2,2).' ] },
  triax: { key:'triax', gen:true, short:'Triax', label:'Triaxial', norme:'NF EN ISO 17892-8, -9',
    champs:[
      { k:'mode', t:'choice', l:'Type d\'essai', opts:{ UU:'UU (cu)', CU:'CU+u (c\', φ\')', CD:'CD (c\', φ\')' }, def:'CU' },
      { k:'e50', t:'num', l:'E50 (facultatif)', u:'MPa', def:null }
    ],
    brut:{ cols:[ { k:'s3', l:'σ3 (cellule)', u:'kPa' }, { k:'dq', l:'Δσ1 à la rupture', u:'kPa' }, { k:'du', l:'Δu à la rupture', u:'kPa' }, { k:'B', l:'B de Skempton', u:'' } ] },
    sorties:[ { k:'cu', l:'cu', u:'kPa', d:1 }, { k:'c', l:'c\'', u:'kPa', d:1 }, { k:'phi', l:'φ\'', u:'°', d:1 }, { k:'E50', l:'E50', u:'MPa', d:1 } ],
    verifier:[ 'CD : σ3\' = σ3 ; CU+u : σ3\' = σ3 − Δu ; σ1\' = σ3\' + Δσ1 ; p\' = (σ1\' + σ3\')/2, q = Δσ1/2 ; régression q = a + p\'·tan α, φ\' = asin(tan α), c\' = a / cos φ\'.',
      'UU : cu = Δσ1 / 2, moyenne des éprouvettes. Fiche QA/QC : 3 éprouvettes minimum encadrant σ\'v0, R² ≥ 0,98, B ≥ 0,95 (0,90 pour les argiles très raides), c\' ≥ 0.',
      'La vitesse de cisaillement (t100) n\'est pas contrôlée ici.' ] },
  boite: { key:'boite', gen:true, short:'Boîte', label:'Cisaillement à la boîte', norme:'NF EN ISO 17892-10',
    champs:[],
    brut:{ cols:[ { k:'sn', l:'σn', u:'kPa' }, { k:'tau', l:'τ à la rupture', u:'kPa' } ] },
    sorties:[ { k:'c', l:'c\'', u:'kPa', d:1 }, { k:'phi', l:'φ\'', u:'°', d:1 } ],
    verifier:[ 'τ = pic de la contrainte de cisaillement (ISO 17892-10) ; droite de rupture τ = c\' + σn·tan φ\' sur trois éprouvettes ou plus, sous trois contraintes normales ou plus ; R² ≥ 0,98 ; c\' < 0 signalé.', 'Une éprouvette ne s\'écarte du calcul qu\'avec un motif écrit (case « exclure » + motif) : l\'exclusion et son motif figurent dans le fichier, dans les alertes et sur le tracé (point gris).' ] },

  scisso: { key:'scisso', gen:true, profile:true, short:'Scisso.', label:'Scissomètre de chantier', norme:'NF EN ISO 22476-9',
    champs:[
      { k:'D', t:'num', l:'D : diamètre de la pale', u:'mm', def:65 }, { k:'H', t:'num', l:'H : hauteur de la pale', u:'mm', def:130 },
      { k:'Tf', t:'num', l:'Tf : couple de frottement des tiges', u:'N·m', def:0, help:'Couple lu avec les tiges seules, avant que la pale ne soit dans le sol d\'essai : retranché de chaque lecture' },
      { k:'corr', t:'choice', l:'Correction de cu', opts:{ non:'Aucune (cu mesuré)', bjerrum:'Bjerrum : μ = 1,7 − 0,54·log IP (μ ≤ 1)' }, def:'non' },
      { k:'IP', t:'num', l:'IP : indice de plasticité', u:'%', def:null, si:{ corr:'bjerrum' } },
      { k:'vit', t:'num', l:'Vitesse de rotation', u:'°/min', def:null }
    ],
    keepPar:['D', 'H', 'Tf', 'corr', 'IP', 'vit'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'Tm', l:'couple maximal Tmax', u:'N·m' }, { k:'Tr', l:'couple résiduel Tr (remanié)', u:'N·m' } ] },
    sorties:[ { k:'cu', l:'cu', u:'kPa', d:1 }, { k:'cur', l:'cu rés.', u:'kPa', d:1 } ],
    verifier:[ 'cu = 2·(T − Tf) / [π·D²·(H + D/3)] : pale rectangulaire cisaillant le cylindre et les deux bases (pour H = 2·D : 6·T / (7·π·D³)). cu résiduelle : même formule avec le couple résiduel.',
      'Correction de Bjerrum μ = 1,7 − 0,54·log10(IP), plafonnée à 1 : appliquée à cu de pic seulement, exportée telle quelle. Sensibilité St = cu / cu résiduelle (non corrigées).',
      'Seuils indicatifs choisis ici, non normatifs : cu > 200 kPa hors du domaine usuel de l\'essai ; vitesse de 6 à 12 °/min ; Tr > Tmax incohérent ; St > 8 : sol sensible. À confirmer dans l\'ISO 22476-9.' ] },
  proctor: { key:'proctor', gen:true, short:'Proctor', label:'Essai Proctor', norme:'NF P94-093 / NF EN 13286-2',
    champs:[
      { k:'mode', t:'choice', l:'Énergie de compactage', opts:{ OPN:'Proctor normal (OPN)', OPM:'Proctor modifié (OPM)' }, def:'OPN' },
      { k:'rhos', t:'num', l:'ρs : masse volumique des grains', u:'Mg/m³', def:2.65, help:'Sert à la courbe de saturation (Sr = 100 %) et au degré de saturation à l\'optimum' }
    ],
    keepPar:['mode', 'rhos'],
    brut:{ cols:[ { k:'w', l:'teneur en eau w', u:'%' }, { k:'rho', l:'ρ humide', u:'Mg/m³' }, { k:'rhod', l:'ρd (si connue)', u:'Mg/m³' } ] },
    sorties:[ { k:'wopt', l:'wOPN/OPM', u:'%', d:1 }, { k:'rhodmax', l:'ρd max', u:'Mg/m³', d:3 } ],
    verifier:[ 'ρd = ρ / (1 + w) si ρd n\'est pas saisie. Maximum de la courbe ρd = f(w) : parabole ajustée par moindres carrés sur 5 points centrés sur le plus fort ρd mesuré (3 points si moins de 5), wopt = −b / 2a.',
      'Courbe de saturation : ρd = 1 / (1/ρs + w). Un point au-dessus est incohérent (w, masse ou volume du moule). Degré de saturation à l\'optimum : Sr = w·ρd·ρs / (ρs − ρd).',
      'Seuils usuels choisis ici, non normatifs : 5 points au moins, au moins 2 de chaque côté de l\'optimum. Aucune correction de refus (éléments > 20 mm) n\'est appliquée.' ] },
  cbr: { key:'cbr', gen:true, short:'CBR / IPI', label:'CBR et IPI', norme:'NF P94-078',
    champs:[
      { k:'type', t:'choice', l:'Indice déterminé', opts:{ IPI:'IPI : indice portant immédiat', CBRi:'CBR immédiat', CBRs:'CBR après immersion' }, def:'IPI' },
      { k:'meth', t:'choice', l:'Saisie', opts:{ courbe:'Courbe force – enfoncement (relevés)', forces:'Forces à 2,5 et 5 mm saisies' }, def:'courbe' },
      { k:'corr', t:'choice', l:'Correction de l\'origine', opts:{ auto:'Automatique (tangente au point d\'inflexion)', non:'Aucune' }, def:'auto', si:{ meth:'courbe' } },
      { k:'F25', t:'num', l:'F à 2,5 mm', u:'kN', def:null, si:{ meth:'forces' } }, { k:'F50', t:'num', l:'F à 5 mm', u:'kN', def:null, si:{ meth:'forces' } },
      { k:'Fr25', t:'num', l:'Force de référence à 2,5 mm', u:'kN', def:13.35, help:'Matériau de référence : 13,35 kN à 2,5 mm et 20 kN à 5 mm (à confirmer dans la norme appliquée)' }, { k:'Fr50', t:'num', l:'Force de référence à 5 mm', u:'kN', def:20 },
      { k:'gonf', t:'num', l:'Gonflement après immersion (facultatif)', u:'%', def:null, si:{ type:'CBRs' } }
    ],
    keepPar:['type', 'meth', 'corr', 'Fr25', 'Fr50'],
    brut:{ cols:[ { k:'pen', l:'enfoncement', u:'mm' }, { k:'F', l:'force', u:'kN' } ], si:{ meth:'courbe' } },
    sorties:[ { k:'CBR', l:'CBR', u:'%', d:1 }, { k:'IPI', l:'IPI', u:'%', d:1 } ],
    verifier:[ 'Indice = plus grande des deux valeurs F(2,5 mm) / Fr(2,5) × 100 et F(5 mm) / Fr(5) × 100. Si I(5) > I(2,5), l\'essai est à refaire ; si le résultat est confirmé, la valeur à 5 mm est retenue.',
      'Correction de l\'origine : si la partie initiale de la courbe est concave vers le haut, l\'origine est déplacée à l\'intersection de la tangente au point de plus forte pente avec l\'axe des enfoncements.',
      'IPI : poinçonnement immédiat sans surcharge ni immersion. L\'enfoncement doit atteindre 5 mm au moins (plus l\'éventuelle correction d\'origine).' ] },

};
return { STATUTS, CATALOGUE };
}
