---
name: geodepouillement-metier
description: Règles géotechniques implémentées dans GéoDépouillement et leur emplacement dans le code : grille pressiométrique pLM (fiche NF P 94-261), EM/pLM, alerte zone décomprimée, détection de vides MWD, classification GTR, liaison des essais d'un sondage, contrôles qualité. À lire avant de toucher aux seuils, grilles ou alertes.
---

# GéoDépouillement : règles métier

## Pressiomètre (NF P 94-261 / NF EN ISO 22476-4)
- **Grille de classement sur pLM brut (MPa)**, par famille de terrain (`GD_GRID.pmt` dans `src/core/raw/engine.js`, relue par `features/guide/guide.ts`) :
  argile mou <0,7 · moyennement ferme 0,7–1,2 · ferme 1,2–2,0 · ferme à très ferme 2,0–2,5 · très ferme à dur >2,5 ;
  sable lâche <0,5 · moyennement lâche 0,5–1,0 · moyennement compact 1,0–2,0 · … à compact 2,0–2,5 · compact >2,5 ;
  craie molle <0,7 · molle à altérée 0,7–1,0 · altérée 1,0–2,5 · … à compacte 2,5–3,0 · compacte >3,0 ;
  marne tendre <4,0 · tendre à compacte 4,0–4,5 · compacte >4,5 ; roche altérée <4,0 · … · fragmentée ou saine >4,5.
  Choix non couverts par la fiche : marne <1,5 → « tendre », roche <2,5 → « altérée ».
- Famille déduite du **nom de la couche** (`gdFam`) : `roche|gres|schiste|substratum|rocher|granit|basalte|calcaire` → roche ; `marn` → marne ; `craie` ; `sabl|grav|galet|ballast|alluvion` ; `argil|limon|vase|tourbe|silt|loess`. Le premier mot reconnu l'emporte.
- Variable de la bande pressiométrique : `GD_STRIP.pressio.p = 'Pl'` (engine.js et `features/raw/seuils.ts`). L'ancienne grille était sur p*LM (pLM − p0) ; `EM/p*LM` reste affiché à côté.
- **EM/pLM** (`gdEmPlBrut`, guide.ts) : <5 remanié/décomprimé/fontis · 5–8 sables lâches · 8–12 argiles NC · 12–16 NC ou sables compacts · >16 surconsolidées/craies saines.
- **Alerte zone décomprimée** (`core/qc.ts`) : pLM < 0,3 MPa **et** EM/pLM < 5 → avertissement « possible » ; **erreur « confirmée »** si une anomalie de forage MWD (param. `anom`, ±0,5 m) ou un vide (`vide: 1`) coïncide. Constantes `PL_DECOMP`, `EMPL_DECOMP` (dupliquées dans guide.ts).
- Effet des éléments grossiers (silex, blocs) : pLM peut être surestimé → toujours croiser la courbe complète (pf, EM).

## Forages MWD (paramètres d'enregistrement)
Détection par concomitance VIA (vitesse d'avancement), PO, CR (couple), PI : `anomOf` dans `catalog.ts` (fenêtre glissante ±0,5 m, médianes sur listes triées, anomalie = VIA ≥ 1,5× médiane et CR ≤ 0,7× médiane) ; annotations `engine.mwdAnnot` (vides francs, vide bridé, terrain décomprimé, bourrage). Démo de validation : `core/demoCavites.ts` (+ test).

## Classification GTR 2024 (`features/raw/gtr.ts`, bloc d'impression dans engine.js `gtrBlock`)
Classe de nature d'après <63 µm, <2 mm, Dmax, Cu, **IP (Atterberg)** et VBS ; état hydrique via Ic = (wL − w)/IP. IP et w naturelle viennent d'un essai voisin du **même sondage** (`liaison.ts` : ±1,5 m, sinon même couche). La version imprimée (engine.js) garde ±1,5 m seulement.

## Liaison des essais d'un même sondage (`features/raw/liaison.ts`)
`voisin(project, e, key, need)` : essai de type `key`, jamais le même, jamais « écarté », à ±1,5 m (le plus proche) sinon dans la même strate. `liensDe` liste wL/wP/IP, w/ρ/ρd/ρs, <80 µm/<2 µm/D50 ; `rhosVoisin` propose ρs manquant. Carte `LiensCard` dans l'onglet Courbes des essais de labo (`LAB_LIES`).

## Lithologie et strates
Un profil de sol = jeu de couches (`Layer.prof`) avec limites `top`/`base` optionnelles ; `applyProfile(d, profId, ids, mode, setGroupProfile)` crée les strates (dernière couche sans base → fond du sondage = plus grande profondeur de mesure ; tronquées au fond), `mode` `replace` | `empty`, affecte `gprof[groupe]`. Le groupe → profil se règle aussi dans « Groupes & ouvrages ».

## Contrôle qualité (`core/qc.ts`, `lib/useQc.ts`)
Éléments : doublons de noms, strates invalides/chevauchements/vides, mesures hors strate, nappe négative, valeurs extrêmes >3,2 σ, zones décomprimées, cohérence avec le plan de référence (`refplan.ts`). `useQc` mémoïse par `[sondages, layers, par, profiles, refPlan]` : toute nouvelle dépendance de `runQc` doit s'y ajouter.

## Convention de données
- Profondeurs en m/TN ; nappe `Sondage.nappe` (m/TN) ou m NGF si `project.ngf`.
- `Project.refPlan {prevus, annules}` conservé dans l'export `.json` (`toLegacyJson`) ; toute nouvelle donnée de projet doit passer par `normalizeProject` **et** `toLegacyJson`.
