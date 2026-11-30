// Données du catalogue d'essais (générées depuis l'application d'origine ; les fonctions de calcul sont dans catalog.ts)
import type { TestSpec } from './types'
export const CATALOG_DATA: TestSpec[] = [
 {
  "key": "pressio",
  "tab": "insitu",
  "group": "Expansion et cisaillement",
  "track": "expan",
  "label": "Pressiomètre",
  "title": "Pressiomètre Ménard (PMT — NF P 94-110-1)",
  "hint": "Colonnes : z, EM, Pl, Pf, [p0 facultatif]. Pl* = Pl − p0, Pf* = Pf − p0. p0 vide : calculé = K0·σ'v0 + u0 si l'option « p0 calculé » est active (onglet Site), sinon Pl et Pf sont considérées déjà nettes.",
  "cols": [
   {
    "k": "EM",
    "l": "EM",
    "u": "MPa",
    "d": 1,
    "plot": "linepts",
    "color": "#1d56c4",
    "other": "harm"
   },
   {
    "k": "Pl",
    "l": "Pl",
    "u": "MPa",
    "d": 2,
    "nostat": 1,
    "notip": 1
   },
   {
    "k": "Pf",
    "l": "Pf",
    "u": "MPa",
    "d": 2
   },
   {
    "k": "p0",
    "l": "p0",
    "u": "MPa",
    "d": 3,
    "nostat": 1,
    "notip": 1
   }
  ],
  "derived": [
   {
    "id": "p0u",
    "l": "p0 utilisé",
    "u": "MPa",
    "d": 3
   },
   {
    "id": "Pls",
    "l": "Pl*",
    "u": "MPa",
    "d": 2,
    "other": "geo",
    "plot": "linepts",
    "color": "#e0620d",
    "tip": 1
   },
   {
    "id": "Pfs",
    "l": "Pf*",
    "u": "MPa",
    "d": 2
   },
   {
    "id": "EMPl",
    "l": "EM / Pl*",
    "u": "",
    "d": 1
   },
   {
    "id": "PlPf",
    "l": "Pl* / Pf*",
    "u": "",
    "d": 2
   },
   {
    "id": "cuP",
    "l": "cu ≈ Pl*/5,5",
    "u": "kPa",
    "d": 0
   }
  ]
 },
 {
  "key": "cpt",
  "tab": "insitu",
  "group": "Pénétration",
  "track": "penetro",
  "cont": true,
  "label": "Pénétromètre statique CPT/CPTu",
  "title": "Pénétromètre statique CPT / CPTu (NF EN ISO 22476-1)",
  "hint": "Colonnes : z, qc, fs, [u2 piézocône facultatif]. a = rapport de surface du cône, facultatif par essai (sinon valeur du projet). Rf = (fs/qc)×100 ; qt = qc + u2·(1 − a) ; qnet = qt − σv0 ; cu = qnet / Nkt (paramètres a, Nkt : onglet Site).",
  "cols": [
   {
    "k": "qc",
    "l": "qc",
    "u": "MPa",
    "d": 2,
    "plot": "line",
    "color": "#0e7490",
    "sg": "qc"
   },
   {
    "k": "fs",
    "l": "fs",
    "u": "MPa",
    "d": 3,
    "plot": "line",
    "color": "#16a34a"
   },
   {
    "k": "u2",
    "l": "u2",
    "u": "kPa",
    "d": 1
   },
   {
    "k": "a",
    "l": "a (cône)",
    "u": "–",
    "d": 2,
    "nostat": 1,
    "notip": 1
   }
  ],
  "derived": [
   {
    "id": "Rf",
    "l": "Rf = fs/qc",
    "u": "%",
    "d": 2,
    "tip": 1
   },
   {
    "id": "qt",
    "l": "qt (corrigée)",
    "u": "MPa",
    "d": 2
   },
   {
    "id": "qnet",
    "l": "qnet = qt − σv0",
    "u": "MPa",
    "d": 2
   },
   {
    "id": "cuC",
    "l": "cu = qnet/Nkt",
    "u": "kPa",
    "d": 0
   }
  ]
 },
 {
  "key": "pdg",
  "tab": "insitu",
  "group": "Pénétration",
  "track": "penetro",
  "cont": true,
  "label": "Pénétromètre dynamique PDA/PDB",
  "title": "Pénétromètre dynamique PDA / PDB (NF EN ISO 22476-2)",
  "hint": "Colonnes : z, qd, Nd10 (l'une des deux valeurs peut rester vide). Si qd est vide, qd = [M·g·H / (A·e)]·[M / (M + M']] avec e = 0,10 / Nd10 (constantes machine : onglet Site).",
  "cols": [
   {
    "k": "qd",
    "l": "qd",
    "u": "MPa",
    "d": 2
   },
   {
    "k": "nd",
    "l": "Nd10",
    "u": "coups",
    "d": 1
   }
  ],
  "derived": [
   {
    "id": "qdu",
    "l": "qd (saisi ou calculé)",
    "u": "MPa",
    "d": 2,
    "plot": "line",
    "color": "#7c3aed",
    "sg": "qc",
    "pl": "qd",
    "tip": 1
   }
  ]
 },
 {
  "key": "spt",
  "tab": "insitu",
  "group": "Pénétration",
  "track": "penetro",
  "label": "SPT",
  "title": "SPT — Standard Penetration Test (NF EN ISO 22476-3)",
  "hint": "Colonnes : z, N (N1 + N2 pour 30 cm après 15 cm d'amorçage). N60 = N·(ER/60)·fc ; (N1)60 = N60·√(100/σ'v0). ER (%) et fc = CB·CS·CR sont facultatifs par essai (importés de Dépouillement) ; à défaut ER = valeur du projet (onglet Site) et fc = 1.",
  "cols": [
   {
    "k": "N",
    "l": "N_SPT",
    "u": "coups",
    "d": 1,
    "plot": "mark",
    "color": "#be123c",
    "shape": "cross"
   },
   {
    "k": "ER",
    "l": "ER",
    "u": "%",
    "d": 0,
    "nostat": 1,
    "notip": 1
   },
   {
    "k": "fc",
    "l": "fc = CB·CS·CR",
    "u": "–",
    "d": 2,
    "nostat": 1,
    "notip": 1
   }
  ],
  "derived": [
   {
    "id": "N60",
    "l": "N60",
    "u": "coups",
    "d": 1
   },
   {
    "id": "N160",
    "l": "(N1)60",
    "u": "coups",
    "d": 1
   }
  ]
 },
 {
  "key": "panda",
  "tab": "insitu",
  "group": "Pénétration",
  "track": "penetro",
  "cont": true,
  "label": "Pénétromètre léger Panda",
  "title": "Pénétromètre dynamique léger Panda (NF P 94-105)",
  "hint": "Colonnes : z, qd (MPa).",
  "cols": [
   {
    "k": "qd",
    "l": "qd",
    "u": "MPa",
    "d": 2,
    "plot": "line",
    "color": "#c026d3",
    "sg": "qc",
    "pl": "qd Panda"
   }
  ],
  "derived": []
 },
 {
  "key": "forage",
  "tab": "insitu",
  "group": "Enregistrement continu",
  "track": "forage",
  "cont": true,
  "label": "Paramètres de forage",
  "title": "Paramètres de forage (enregistrement continu)",
  "hint": "Colonnes : z, VIA, PO, CR, PI (unités homogènes sur le projet), puis facultatives : Ir, Es, vide, fournies par Dépouillement (PO et CR y sont alors nets de l'étalonnage à vide). Rd = PO·CR/VIA (index de dureté). Alerte : pic de VIA (≥ 1,5× la médiane voisine) avec chute de CR (≤ 0,7×) sur ±0,5 m = zone décomprimée ou cavité possible.",
  "cols": [
   {
    "k": "VIA",
    "l": "VIA",
    "u": "m/h",
    "d": 1,
    "plot": "line",
    "color": "#0284c7"
   },
   {
    "k": "PO",
    "l": "PO",
    "u": "bar",
    "d": 1,
    "plot": "line",
    "color": "#dc2626"
   },
   {
    "k": "CR",
    "l": "CR",
    "u": "bar",
    "d": 1,
    "plot": "line",
    "color": "#059669"
   },
   {
    "k": "PI",
    "l": "PI",
    "u": "bar",
    "d": 1,
    "plot": "line",
    "color": "#a16207"
   },
   {
    "k": "Ir",
    "l": "Ir = 1 − VIA/VIAmax",
    "u": "–",
    "d": 2,
    "plot": "line",
    "color": "#7c3aed"
   },
   {
    "k": "Es",
    "l": "Es (Teale)",
    "u": "MJ/m³",
    "d": 0,
    "nostat": 1
   },
   {
    "k": "vide",
    "l": "Vide franc (1 = oui)",
    "u": "–",
    "d": 0,
    "nostat": 1,
    "notip": 1
   }
  ],
  "derived": [
   {
    "id": "Id",
    "l": "Rd = PO·CR/VIA",
    "u": "",
    "d": 1,
    "tip": 1
   },
   {
    "id": "anom",
    "l": "Alerte (1 = VIA↑ et CR↓)",
    "u": "",
    "d": 2,
    "tip": 1
   }
  ]
 },
 {
  "key": "dmt",
  "tab": "insitu",
  "group": "Expansion et cisaillement",
  "track": "expan",
  "label": "Dilatomètre plat DMT",
  "title": "Dilatomètre plat de Marchetti (DMT)",
  "hint": "Colonnes : z, ED (module dilatométrique), ID (indice de matériau), KD (indice de contrainte horizontale).",
  "cols": [
   {
    "k": "ED",
    "l": "ED",
    "u": "MPa",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "ID",
    "l": "ID",
    "u": "–",
    "d": 2
   },
   {
    "k": "KD",
    "l": "KD",
    "u": "–",
    "d": 1
   }
  ],
  "derived": []
 },
 {
  "key": "scisso",
  "tab": "insitu",
  "group": "Expansion et cisaillement",
  "track": "expan",
  "label": "Scissomètre de chantier",
  "title": "Scissomètre de chantier (cohésion non drainée)",
  "hint": "Colonnes : z, cu (pic), cu résiduelle (facultative).",
  "cols": [
   {
    "k": "cu",
    "l": "cu",
    "u": "kPa",
    "d": 1,
    "plot": "mark",
    "pl": "cu scisso."
   },
   {
    "k": "cur",
    "l": "cu rés.",
    "u": "kPa",
    "d": 1
   }
  ],
  "derived": []
 },
 {
  "key": "phico",
  "tab": "insitu",
  "group": "Expansion et cisaillement",
  "track": "expan",
  "label": "Phicomètre",
  "title": "Phicomètre (c et φ en place)",
  "hint": "Colonnes : z, c, φ.",
  "cols": [
   {
    "k": "c",
    "l": "c",
    "u": "kPa",
    "d": 1,
    "plot": "mark",
    "pl": "c phico."
   },
   {
    "k": "phi",
    "l": "φ",
    "u": "°",
    "d": 1,
    "plot": "mark",
    "pl": "φ phico."
   }
  ],
  "derived": []
 },
 {
  "key": "plaque",
  "tab": "insitu",
  "group": "Portance et compactage",
  "track": "portance",
  "label": "Essai à la plaque",
  "title": "Essai à la plaque (EV1 / EV2)",
  "hint": "Colonnes : z, EV1, EV2. Rapport de compactage K = EV2/EV1 calculé.",
  "cols": [
   {
    "k": "EV1",
    "l": "EV1",
    "u": "MPa",
    "d": 1
   },
   {
    "k": "EV2",
    "l": "EV2",
    "u": "MPa",
    "d": 1,
    "plot": "mark"
   }
  ],
  "derived": [
   {
    "id": "K",
    "l": "EV2 / EV1",
    "u": "",
    "d": 2,
    "tip": 1
   }
  ]
 },
 {
  "key": "dynaplaque",
  "tab": "insitu",
  "group": "Portance et compactage",
  "track": "portance",
  "label": "Dynaplaque",
  "title": "Dynaplaque (module dynamique)",
  "hint": "Colonnes : z, Evd (module dynamique).",
  "cols": [
   {
    "k": "Evd",
    "l": "Evd",
    "u": "MPa",
    "d": 1,
    "plot": "mark"
   }
  ],
  "derived": []
 },
 {
  "key": "gamma",
  "tab": "insitu",
  "group": "Portance et compactage",
  "track": "portance",
  "label": "Gammadensimètre",
  "title": "Gammadensimètre (densité et teneur en eau)",
  "hint": "Colonnes : z, ρ (humide), ρd (sèche), w.",
  "cols": [
   {
    "k": "rho",
    "l": "ρ",
    "u": "Mg/m³",
    "d": 2
   },
   {
    "k": "rhod",
    "l": "ρd",
    "u": "Mg/m³",
    "d": 2,
    "plot": "mark",
    "pl": "ρd gamma"
   },
   {
    "k": "w",
    "l": "w",
    "u": "%",
    "d": 1,
    "plot": "mark",
    "pl": "w gamma"
   }
  ],
  "derived": []
 },
 {
  "key": "lefranc",
  "tab": "insitu",
  "group": "Hydraulique",
  "track": "hydro",
  "label": "Essai Lefranc",
  "title": "Essai Lefranc (perméabilité ponctuelle)",
  "hint": "Colonnes : z, k (m/s) — notation 1e-5 acceptée. Moyenne géométrique affichée.",
  "cols": [
   {
    "k": "k",
    "l": "k",
    "u": "m/s",
    "d": "sci",
    "plot": "mark",
    "log": 1,
    "other": "geo",
    "pl": "k Lefranc"
   }
  ],
  "derived": []
 },
 {
  "key": "lugeon",
  "tab": "insitu",
  "group": "Hydraulique",
  "track": "hydro",
  "label": "Essai Lugeon",
  "title": "Essai Lugeon (massifs rocheux fissurés)",
  "hint": "Colonnes : z, perméabilité en unités Lugeon (UL).",
  "cols": [
   {
    "k": "UL",
    "l": "UL",
    "u": "Lugeon",
    "d": 1,
    "plot": "mark",
    "other": "geo"
   }
  ],
  "derived": []
 },
 {
  "key": "nasberg",
  "tab": "insitu",
  "group": "Hydraulique",
  "track": "hydro",
  "label": "Essai Nasberg / Porchet",
  "title": "Essai Nasberg / Porchet (infiltration)",
  "hint": "Colonnes : z, k (m/s).",
  "cols": [
   {
    "k": "k",
    "l": "k",
    "u": "m/s",
    "d": "sci",
    "plot": "mark",
    "log": 1,
    "other": "geo",
    "pl": "k Porchet"
   }
  ],
  "derived": []
 },
 {
  "key": "matsuo",
  "tab": "insitu",
  "group": "Hydraulique",
  "track": "hydro",
  "label": "Essai Matsuo",
  "title": "Essai Matsuo (perméabilité en forage, infiltration)",
  "hint": "Colonnes : z, k (m/s) — notation 1e-5 acceptée. Moyenne géométrique affichée.",
  "cols": [
   {
    "k": "k",
    "l": "k",
    "u": "m/s",
    "d": "sci",
    "plot": "mark",
    "log": 1,
    "other": "geo",
    "pl": "k Matsuo"
   }
  ],
  "derived": []
 },
 {
  "key": "pompage",
  "tab": "insitu",
  "group": "Hydraulique",
  "track": "hydro",
  "label": "Essai de pompage",
  "title": "Essai de pompage (nappe)",
  "hint": "Colonnes : z (profondeur de la crépine), T (transmissivité, m²/s), S (coefficient d'emmagasinement).",
  "cols": [
   {
    "k": "T",
    "l": "T",
    "u": "m²/s",
    "d": "sci",
    "plot": "mark",
    "log": 1,
    "other": "geo"
   },
   {
    "k": "S",
    "l": "S",
    "u": "–",
    "d": "sci",
    "log": 1,
    "other": "geo"
   }
  ],
  "derived": []
 },
 {
  "key": "piezo",
  "tab": "insitu",
  "group": "Instrumentation",
  "track": "instr",
  "label": "Piézomètres",
  "title": "Piézomètres (niveau de nappe)",
  "hint": "Colonnes : z (profondeur de la crépine), niveau piézométrique (m / TN).",
  "cols": [
   {
    "k": "niv",
    "l": "niveau",
    "u": "m/TN",
    "d": 2,
    "plot": "mark",
    "pl": "niveau piézo."
   }
  ],
  "derived": []
 },
 {
  "key": "inclino",
  "tab": "insitu",
  "group": "Instrumentation",
  "track": "instr",
  "cont": true,
  "label": "Inclinomètres",
  "title": "Inclinomètres (déplacement horizontal)",
  "hint": "Colonnes : z, déplacement cumulé (mm).",
  "cols": [
   {
    "k": "dh",
    "l": "déplacement",
    "u": "mm",
    "d": 1,
    "plot": "line",
    "pl": "dépl. inclino."
   }
  ],
  "derived": []
 },
 {
  "key": "tasso",
  "tab": "insitu",
  "group": "Instrumentation",
  "track": "instr",
  "label": "Tassomètres",
  "title": "Tassomètres (tassement vertical)",
  "hint": "Colonnes : z (profondeur de la cible), tassement (mm).",
  "cols": [
   {
    "k": "s",
    "l": "tassement",
    "u": "mm",
    "d": 1,
    "plot": "mark",
    "pl": "tassement"
   }
  ],
  "derived": []
 },
 {
  "key": "w",
  "tab": "labo",
  "group": "Identification et état",
  "track": "ident",
  "label": "Teneur en eau, masses volumiques",
  "title": "Teneur en eau et masses volumiques",
  "hint": "Colonnes : z, w (%), ρ humide, ρd sèche, ρs grains (Mg/m³).",
  "cols": [
   {
    "k": "w",
    "l": "w",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "rho",
    "l": "ρ",
    "u": "Mg/m³",
    "d": 2
   },
   {
    "k": "rhod",
    "l": "ρd",
    "u": "Mg/m³",
    "d": 2
   },
   {
    "k": "rhos",
    "l": "ρs",
    "u": "Mg/m³",
    "d": 2
   }
  ],
  "derived": []
 },
 {
  "key": "granulo",
  "tab": "labo",
  "group": "Identification et état",
  "track": "ident",
  "label": "Granulométrie",
  "title": "Analyse granulométrique (tamisage, sédimentométrie)",
  "hint": "Colonnes : z, % passant à 80 µm, % passant à 2 µm, D50 (mm).",
  "cols": [
   {
    "k": "p80",
    "l": "< 80 µm",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "p2",
    "l": "< 2 µm",
    "u": "%",
    "d": 1
   },
   {
    "k": "d50",
    "l": "D50",
    "u": "mm",
    "d": 3
   }
  ],
  "derived": []
 },
 {
  "key": "atterberg",
  "tab": "labo",
  "group": "Identification et état",
  "track": "ident",
  "label": "Limites d'Atterberg",
  "title": "Limites d'Atterberg",
  "hint": "Colonnes : z, wL, wP, [IP facultatif]. Si IP est vide, IP = wL − wP. IC = (wL − w)/IP avec w = teneur en eau de l'essai « Teneur en eau » le plus proche (≤ 0,5 m).",
  "cols": [
   {
    "k": "wL",
    "l": "wL",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "wP",
    "l": "wP",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "IP",
    "l": "IP saisi",
    "u": "%",
    "d": 1,
    "nostat": 1,
    "notip": 1
   }
  ],
  "derived": [
   {
    "id": "IPc",
    "l": "IP",
    "u": "%",
    "d": 1,
    "plot": "mark",
    "tip": 1
   },
   {
    "id": "IC",
    "l": "IC = (wL − w)/IP",
    "u": "",
    "d": 2,
    "tip": 1
   }
  ]
 },
 {
  "key": "vbs",
  "tab": "labo",
  "group": "Identification et état",
  "track": "ident",
  "label": "VBS / Équivalent de sable",
  "title": "Valeur au bleu de méthylène (VBS) et équivalent de sable (ES)",
  "hint": "Colonnes : z, VBS (g/100 g), ES (%).",
  "cols": [
   {
    "k": "VBS",
    "l": "VBS",
    "u": "g/100 g",
    "d": 2,
    "plot": "mark"
   },
   {
    "k": "ES",
    "l": "ES",
    "u": "%",
    "d": 1
   }
  ],
  "derived": []
 },
 {
  "key": "chimie",
  "tab": "labo",
  "group": "Identification et état",
  "track": "ident",
  "label": "Matières organiques, CaCO3",
  "title": "Analyses chimiques (matières organiques, carbonates)",
  "hint": "Colonnes : z, MO (%), CaCO3 (%).",
  "cols": [
   {
    "k": "MO",
    "l": "MO",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "CaCO3",
    "l": "CaCO3",
    "u": "%",
    "d": 1
   }
  ],
  "derived": []
 },
 {
  "key": "oedo",
  "tab": "labo",
  "group": "Essais mécaniques",
  "track": "meca",
  "label": "Œdomètre",
  "title": "Essai œdométrique",
  "hint": "Colonnes : z, σ'p, Cc, Cs, e0. OCR = σ'p / σ'v0 (σ'v0 calculée avec γ des couches et la nappe du sondage ; OCR ≈ 1 : normalement consolidé, > 1 : surconsolidé).",
  "cols": [
   {
    "k": "sigp",
    "l": "σ'p",
    "u": "kPa",
    "d": 0,
    "plot": "mark"
   },
   {
    "k": "Cc",
    "l": "Cc",
    "u": "–",
    "d": 3
   },
   {
    "k": "Cs",
    "l": "Cs",
    "u": "–",
    "d": 3
   },
   {
    "k": "e0",
    "l": "e0",
    "u": "–",
    "d": 2
   }
  ],
  "derived": [
   {
    "id": "OCR",
    "l": "OCR = σ'p/σ'v0",
    "u": "",
    "d": 2,
    "tip": 1
   }
  ]
 },
 {
  "key": "boite",
  "tab": "labo",
  "group": "Essais mécaniques",
  "track": "meca",
  "label": "Cisaillement à la boîte",
  "title": "Cisaillement rectiligne à la boîte (Casagrande)",
  "hint": "Colonnes : z, c', φ'.",
  "cols": [
   {
    "k": "c",
    "l": "c'",
    "u": "kPa",
    "d": 1,
    "plot": "mark",
    "pl": "c' boîte"
   },
   {
    "k": "phi",
    "l": "φ'",
    "u": "°",
    "d": 1,
    "plot": "mark",
    "pl": "φ' boîte"
   }
  ],
  "derived": []
 },
 {
  "key": "triax",
  "tab": "labo",
  "group": "Essais mécaniques",
  "track": "meca",
  "label": "Triaxial",
  "title": "Essai triaxial (UU, CU+u, CD)",
  "hint": "Colonnes : z, cu (UU), c' et φ' (CU+u / CD), E50 (facultatif).",
  "cols": [
   {
    "k": "cu",
    "l": "cu (UU)",
    "u": "kPa",
    "d": 1,
    "plot": "mark",
    "pl": "cu triax."
   },
   {
    "k": "c",
    "l": "c'",
    "u": "kPa",
    "d": 1
   },
   {
    "k": "phi",
    "l": "φ'",
    "u": "°",
    "d": 1
   },
   {
    "k": "E50",
    "l": "E50",
    "u": "MPa",
    "d": 1
   }
  ],
  "derived": []
 },
 {
  "key": "rc",
  "tab": "labo",
  "group": "Essais mécaniques",
  "track": "meca",
  "label": "Compression simple",
  "title": "Essai de compression simple (Rc)",
  "hint": "Colonnes : z, Rc (MPa).",
  "cols": [
   {
    "k": "Rc",
    "l": "Rc",
    "u": "MPa",
    "d": 2,
    "plot": "mark"
   }
  ],
  "derived": []
 },
 {
  "key": "bresilien",
  "tab": "labo",
  "group": "Essais mécaniques",
  "track": "meca",
  "label": "Essai brésilien",
  "title": "Essai brésilien (traction indirecte)",
  "hint": "Colonnes : z, Rt (MPa).",
  "cols": [
   {
    "k": "Rt",
    "l": "Rt",
    "u": "MPa",
    "d": 2
   }
  ],
  "derived": []
 },
 {
  "key": "proctor",
  "tab": "labo",
  "group": "Compactage, portance, granulats",
  "track": "compact",
  "label": "Proctor",
  "title": "Essai Proctor (Normal / Modifié)",
  "hint": "Colonnes : z, wopt (%), ρd max (Mg/m³).",
  "cols": [
   {
    "k": "wopt",
    "l": "wopt",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "rhodmax",
    "l": "ρd max",
    "u": "Mg/m³",
    "d": 2
   }
  ],
  "derived": []
 },
 {
  "key": "cbr",
  "tab": "labo",
  "group": "Compactage, portance, granulats",
  "track": "compact",
  "label": "CBR / IPI",
  "title": "Essais CBR et IPI",
  "hint": "Colonnes : z, CBR (%), IPI (%).",
  "cols": [
   {
    "k": "CBR",
    "l": "CBR",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "IPI",
    "l": "IPI",
    "u": "%",
    "d": 1
   }
  ],
  "derived": []
 },
 {
  "key": "frdg",
  "tab": "labo",
  "group": "Compactage, portance, granulats",
  "track": "compact",
  "label": "FR / DG",
  "title": "Fragmentabilité (FR) et dégradabilité (DG)",
  "hint": "Colonnes : z, FR, DG.",
  "cols": [
   {
    "k": "FR",
    "l": "FR",
    "u": "–",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "DG",
    "l": "DG",
    "u": "–",
    "d": 1,
    "plot": "mark"
   }
  ],
  "derived": []
 },
 {
  "key": "lamde",
  "tab": "labo",
  "group": "Compactage, portance, granulats",
  "track": "compact",
  "label": "Los Angeles / Micro-Deval",
  "title": "Essais Los Angeles (LA) et Micro-Deval (MDE)",
  "hint": "Colonnes : z, LA (%), MDE (%).",
  "cols": [
   {
    "k": "LA",
    "l": "LA",
    "u": "%",
    "d": 1,
    "plot": "mark"
   },
   {
    "k": "MDE",
    "l": "MDE",
    "u": "%",
    "d": 1,
    "plot": "mark"
   }
  ],
  "derived": []
 },
{
 "key": "agsol",
 "tab": "labo",
 "group": "Chimie et agressivité",
 "track": "ident",
 "label": "Agressivité du sol (béton)",
 "title": "Agressivité du sol vis-à-vis du béton (NF EN 206)",
 "hint": "Colonnes : z (toit de l'échantillon), base, SO₄²⁻ total (mg/kg MS), acidité Baumann-Gully (ml/kg MS), matière sèche. Indicateurs « < LQ » : 1 si la valeur est inférieure à la limite de quantification. Classe XA calculée (0 = hors classe).",
 "cols": [
  {
   "k": "SO4",
   "l": "SO₄²⁻",
   "u": "mg/kg",
   "d": 0,
   "plot": "mark"
  },
  {
   "k": "BG",
   "l": "Baumann-Gully",
   "u": "ml/kg",
   "d": 0
  },
  {
   "k": "MS",
   "l": "Mat. sèche",
   "u": "%",
   "d": 1,
   "nostat": 1
  },
  {
   "k": "zb",
   "l": "base éch.",
   "u": "m",
   "d": 2,
   "nostat": 1,
   "notip": 1
  },
  {
   "k": "lt_SO4",
   "l": "SO₄ < LQ",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  },
  {
   "k": "lt_BG",
   "l": "B-G < LQ",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  },
  {
   "k": "xaLab",
   "l": "classe labo",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  }
 ],
 "derived": [
  {
   "id": "XA",
   "l": "Classe XA",
   "u": "",
   "d": 0,
   "plot": "mark"
  }
 ]
},
{
 "key": "ageau",
 "tab": "labo",
 "group": "Chimie et agressivité",
 "track": "ident",
 "label": "Agressivité de l'eau (béton)",
 "title": "Agressivité de l'eau vis-à-vis du béton (NF EN 206)",
 "hint": "Colonnes : z, pH, CO₂ agressif, NH₄⁺, Mg²⁺, SO₄²⁻ (mg/l). Indicateurs « < LQ » : 1 si inférieur à la limite de quantification. Classe XA calculée (0 = hors classe).",
 "cols": [
  {
   "k": "pH",
   "l": "pH",
   "u": "",
   "d": 1,
   "plot": "mark"
  },
  {
   "k": "CO2",
   "l": "CO₂ agressif",
   "u": "mg/l",
   "d": 0
  },
  {
   "k": "NH4",
   "l": "NH₄⁺",
   "u": "mg/l",
   "d": 1
  },
  {
   "k": "Mg",
   "l": "Mg²⁺",
   "u": "mg/l",
   "d": 0
  },
  {
   "k": "SO4",
   "l": "SO₄²⁻",
   "u": "mg/l",
   "d": 0
  },
  {
   "k": "lt_CO2",
   "l": "CO₂ < LQ",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  },
  {
   "k": "lt_NH4",
   "l": "NH₄ < LQ",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  },
  {
   "k": "lt_Mg",
   "l": "Mg < LQ",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  },
  {
   "k": "lt_SO4",
   "l": "SO₄ < LQ",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  },
  {
   "k": "xaLab",
   "l": "classe labo",
   "u": "",
   "d": 0,
   "nostat": 1,
   "notip": 1
  }
 ],
 "derived": [
  {
   "id": "XA",
   "l": "Classe XA",
   "u": "",
   "d": 0,
   "plot": "mark"
  }
 ]
}
] as unknown as TestSpec[]

export const SMART_RAW: Record<string, string[]> = {"em":["pressio.EM"],"module":["pressio.EM"],"modulepressiometrique":["pressio.EM"],"emenard":["pressio.EM"],"modulemenard":["pressio.EM"],"pl":["pressio.Pl"],"plimite":["pressio.Pl"],"pressionlimite":["pressio.Pl"],"plnette":["pressio.Pl"],"pf":["pressio.Pf"],"pressiondefluage":["pressio.Pf"],"fluage":["pressio.Pf"],"p0":["pressio.p0"],"pression0":["pressio.p0"],"qc":["cpt.qc"],"pointe":["cpt.qc"],"resistancedepointe":["cpt.qc"],"qccpt":["cpt.qc"],"fs":["cpt.fs"],"frottement":["cpt.fs"],"frottementlateral":["cpt.fs"],"u2":["cpt.u2"],"pressioninterstitielle":["cpt.u2"],"qd":["pdg.qd","panda.qd"],"resistancedynamique":["pdg.qd"],"qdpdg":["pdg.qd"],"nd10":["pdg.nd"],"nd":["pdg.nd"],"coups":["pdg.nd"],"nbcoups":["pdg.nd"],"nombredecoups":["pdg.nd"],"nspt":["spt.N"],"spt":["spt.N"],"n":["spt.N"],"nspt30":["spt.N"],"er":["spt.ER"],"energie":["spt.ER"],"rendementenergie":["spt.ER"],"fc":["spt.fc"],"cbcscr":["spt.fc"],"acone":["cpt.a"],"rapportdesurface":["cpt.a"],"ir":["forage.Ir"],"qdpanda":["panda.qd"],"panda":["panda.qd"],"via":["forage.VIA"],"vitesse":["forage.VIA"],"vitesseavancement":["forage.VIA"],"vitessedavancement":["forage.VIA"],"po":["forage.PO"],"pressionoutil":["forage.PO"],"pressionsurloutil":["forage.PO"],"cr":["forage.CR"],"couple":["forage.CR"],"couplederotation":["forage.CR"],"pi":["forage.PI"],"pressioninjection":["forage.PI"],"pressiondinjection":["forage.PI"],"ed":["dmt.ED"],"id":["dmt.ID"],"kd":["dmt.KD"],"cu":["scisso.cu","triax.cu"],"cuscisso":["scisso.cu"],"cohesionnondrainee":["scisso.cu"],"cuvane":["scisso.cu"],"cur":["scisso.cur"],"curesiduel":["scisso.cur"],"cures":["scisso.cur"],"cphico":["phico.c"],"phiphico":["phico.phi"],"ev1":["plaque.EV1"],"ev2":["plaque.EV2"],"evd":["dynaplaque.Evd"],"dynaplaque":["dynaplaque.Evd"],"rhogamma":["gamma.rho"],"rhodgamma":["gamma.rhod"],"wgamma":["gamma.w"],"k":["lefranc.k","nasberg.k","matsuo.k"],"klefranc":["lefranc.k"],"permeabilite":["lefranc.k"],"kms":["lefranc.k"],"kporchet":["nasberg.k"],"knasberg":["nasberg.k"],"kmatsuo":["matsuo.k"],"ul":["lugeon.UL"],"lugeon":["lugeon.UL"],"unitelugeon":["lugeon.UL"],"t":["pompage.T"],"transmissivite":["pompage.T"],"s":["pompage.S"],"emmagasinement":["pompage.S"],"coefficientdemmagasinement":["pompage.S"],"niveau":["piezo.niv"],"niv":["piezo.niv"],"nappe":["piezo.niv"],"niveaupiezometrique":["piezo.niv"],"niveaupiezo":["piezo.niv"],"dh":["inclino.dh"],"deplacement":["inclino.dh"],"deplacementhorizontal":["inclino.dh"],"tassement":["tasso.s"],"settlement":["tasso.s"],"w":["w.w","gamma.w"],"teneureneau":["w.w"],"teneur":["w.w"],"wnat":["w.w"],"rho":["w.rho","gamma.rho"],"massevolumique":["w.rho"],"massevolumiquehumide":["w.rho"],"rhoh":["w.rho"],"rhod":["w.rhod","gamma.rhod"],"massevolumiquesche":["w.rhod"],"rhosec":["w.rhod"],"rhos":["w.rhos"],"massevolumiquedesgrains":["w.rhos"],"p80":["granulo.p80"],"80um":["granulo.p80"],"passant80um":["granulo.p80"],"passant80":["granulo.p80"],"fines":["granulo.p80"],"fins":["granulo.p80"],"tamisat80um":["granulo.p80"],"p2":["granulo.p2"],"2um":["granulo.p2"],"passant2um":["granulo.p2"],"d50":["granulo.d50"],"wl":["atterberg.wL"],"limitedeliquidite":["atterberg.wL"],"liquidite":["atterberg.wL"],"wp":["atterberg.wP"],"limitedeplasticite":["atterberg.wP"],"plasticite":["atterberg.wP"],"ip":["atterberg.IP"],"indicedeplasticite":["atterberg.IP"],"vbs":["vbs.VBS"],"bleu":["vbs.VBS"],"bleudemethylene":["vbs.VBS"],"es":["vbs.ES"],"equivalentdesable":["vbs.ES"],"mo":["chimie.MO"],"matieresorganiques":["chimie.MO"],"matiereorganique":["chimie.MO"],"caco3":["chimie.CaCO3"],"carbonates":["chimie.CaCO3"],"sigp":["oedo.sigp"],"sigmap":["oedo.sigp"],"pressiondepreconsolidation":["oedo.sigp"],"preconsolidation":["oedo.sigp"],"cc":["oedo.Cc"],"indicedecompression":["oedo.Cc"],"cs":["oedo.Cs"],"indicedegonflement":["oedo.Cs"],"e0":["oedo.e0"],"indicedesvides":["oedo.e0"],"c":["boite.c","triax.c","phico.c"],"cprime":["boite.c","triax.c","phico.c"],"cohesion":["boite.c"],"cboite":["boite.c"],"phi":["boite.phi","triax.phi","phico.phi"],"phiprime":["boite.phi","triax.phi","phico.phi"],"angledefrottement":["boite.phi"],"phiboite":["boite.phi"],"cutriax":["triax.cu"],"cuuu":["triax.cu"],"ctriax":["triax.c"],"phitriax":["triax.phi"],"e50":["triax.E50"],"rc":["rc.Rc"],"compressionsimple":["rc.Rc"],"rt":["bresilien.Rt"],"traction":["bresilien.Rt"],"resistanceatraction":["bresilien.Rt"],"wopt":["proctor.wopt"],"teneureneauoptimale":["proctor.wopt"],"rhodmax":["proctor.rhodmax"],"massevolumiquesechemax":["proctor.rhodmax"],"cbr":["cbr.CBR"],"ipi":["cbr.IPI"],"fr":["frdg.FR"],"fragmentabilite":["frdg.FR"],"dg":["frdg.DG"],"degradabilite":["frdg.DG"],"la":["lamde.LA"],"losangeles":["lamde.LA"],"mde":["lamde.MDE"],"microdeval":["lamde.MDE"],"so4":["agsol.SO4"],"sulfates":["agsol.SO4"],"baumanngully":["agsol.BG"],"degredacidite":["agsol.BG"],"acidite":["agsol.BG"],"ph":["ageau.pH"],"co2agressif":["ageau.CO2"],"ammonium":["ageau.NH4"],"magnesium":["ageau.Mg"]}
