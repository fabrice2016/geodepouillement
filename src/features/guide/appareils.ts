// Catalogue des appareils de référence (NF EN ISO 22476, parties 1 à 4 et 15)
export const GD_APPAREILS: { t: string; th: string[]; r: string[][] }[] = [
  { t:'Pressiomètre Ménard (22476-4)', th:['Catégorie', 'Modèles', 'Constructeurs', 'Caractéristiques'], r:[
    ['CPV standards et automatisés', 'GéoPAC, GéoPAC 4, Pressiomètre Ménard manuel', 'Apageo', 'Pression max 10 MPa, volume utile 700 à 800 cm³, paliers automatisés 15, 30 et 60 s'],
    ['CPV haute pression', 'HyperPAC, CPV HP 250 bars', 'Apageo', 'Jusqu\'à 25 MPa : marnes raides, craies dures, roches tendres'],
    ['Centrales d\'acquisition', 'GeoSPAD 2, B Box / Dialog PMT', 'Apageo, Jean Lutz', 'Enregistrement numérique pressions, volumes, temps'],
    ['Sondes tricellulaires', 'Sonde type G (Ø 60, 44, 32 mm)', 'Apageo, Technidrill, DATC', 'Cellule centrale à eau, cellules de garde à gaz, Δp ≈ 0,1 MPa'],
    ['Sondes protégées', 'Tube fendu STF Ø 63 mm, sonde auto-foreuse PAF', 'Apageo, Sol Solution', 'Graves, alluvions, remblais'] ] },
  { t:'CPT / CPTu (22476-1)', th:['Catégorie', 'Modèles', 'Constructeurs', 'Caractéristiques'], r:[
    ['Chenillés polyvalents', 'TG 63-100, TG 63-150, TG 73-200', 'Pagani', 'Poussée 100 à 200 kN, couplables DP'],
    ['Chenillés lourds', 'Panther 100/200, Fox 150, Arion 200', 'Geomil', 'Poussée 100 à 200 kN, vitesse régulée 20 mm/s'],
    ['Camion / remorque', 'HYSON 200 kN, camion CPT 20–25 t', 'A.P. van den Berg', 'Réaction par poids propre, 30 à 60 m'],
    ['Piézocônes numériques', 'Icone, Nova CPTu, cône sismique / magnétique', 'A.P. van den Berg, Geomil, Pagani', 'qc, fs, u1/u2/u3, inclinomètre ±20°, géophones'] ] },
  { t:'Pénétromètres dynamiques (22476-2)', th:['Appareil', 'Mouton', 'Chute', 'Énergie', 'Pointe', 'Tiges', 'Pas · refus', 'Modèles'], r:[
    ['PANDA', '≈ 2 kg', 'variable', 'mesurée', '2 ou 4 cm², Ø 16 ou 22,5 mm, 90°', 'Ø 14 mm, 1,2 kg/m', 'chaque coup', 'PANDA 2 / 3 (Sol Solution)'],
    ['DPL', '10 kg', '0,50 m', '49,05 J', '10 cm², Ø 35,7 mm', 'Ø 22 mm, 3,0 kg/m', 'Nd10 · 50 coups', 'PM10, DPL-10, Künzelstab'],
    ['DPM', '30 kg', '0,50 m', '147,15 J', '15 cm² (ou 10), Ø 43,7 mm', 'Ø 22 mm, 3,0 kg/m', 'Nd10 · 50–100', 'Grizzly, DPM-30, ApaDYN 30, PRO170'],
    ['DPH', '50 kg', '0,50 m', '245,25 J', '15 cm², Ø 43,7 mm', 'Ø 32 mm, 6,3 kg/m', 'Nd10 · 50–100', 'ApaDYN 50, Pagani TG 63-100 DP, Mi1 DP'],
    ['DPSH-A', '63,5 kg', '0,50 m', '311,47 J', '20 cm², Ø 50,5 mm', 'Ø 32 mm, 6,3 kg/m', 'Nd20 · 100', 'Pagani TG 73-200 DP, Comacchio GEO DP'],
    ['DPSH-B', '63,5 kg', '0,75 m', '467,20 J', '20 cm², Ø 50,5 mm', 'Ø 32 mm, 6,3 kg/m', 'Nd20 · 100', 'idem, mouton à chute libre automatique'] ] },
  { t:'SPT (22476-3)', th:['Composant', 'Équipements', 'Constructeurs', 'Exigences'], r:[
    ['Moutons automatiques', 'Mouton SPT hydraulique automatique, Safety Hammer', 'Massenza, Comacchio, Fraste, Apageo, TEC System', 'Chute libre sans frottement de câble, ER 75 à 95 %'],
    ['Carottier Raymond', 'Carottier fendu Ø 50,8 mm, avec ou sans gaine', 'Technidrill, Fordia, Boart Longyear, Apageo', 'Longueur utile ≥ 450 mm, trousse 16 à 20°'],
    ['Trains de tiges', 'AW (Ø 44,5), BW (Ø 54), NW (Ø 66,7 mm)', '—', 'Tiges lourdes au-delà de 15 m'] ] },
  { t:'MWD (22476-15)', th:['Catégorie', 'Modèles', 'Constructeurs', 'Fonctions'], r:[
    ['Centrales MWD', 'TIGOR, Dialog MWD, ExploFOR 3, Jean Lutz LT3', 'Jean Lutz, Apageo', 'Acquisition tous les 1 à 5 cm : profondeur, VIA, PO, CR, PI, rotation, percussion'],
    ['Capteurs', 'Codeur dérouleur / poulie, transmetteurs 0–400 bar', 'Jean Lutz, Apageo, Telemecanique', 'Dérouleur ± 1 mm, pressions vérin, moteur, injection'],
    ['Sondeuses', 'APAFOR 100/220/450, GEO 205/305/405, Multidrill, Mi6', 'Apageo, Comacchio, Fraste, Massenza', 'Prises de pression MWD, rotation / roto-percussion, treuil SPT'] ] }
];
