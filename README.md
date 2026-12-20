# GéoDépouillement — application web

Réécriture complète de l'ancienne application mono-fichier en **React + TypeScript + Tailwind + shadcn/ui** (Vite).

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # sortie statique dans dist/ (hébergeable n'importe où)
npm test         # parité numérique avec l'application d'origine
npm run test:ecran  # tests d'écran (Playwright) : parcours principaux rejoués dans un vrai navigateur
```

## Parcours (une seule logique, du brut à la synthèse)

| Étape | Page | Rôle |
|---|---|---|
| Projet | **Aperçu** | KPI, complétude sondage × famille d'essais, contrôles qualité cliquables |
| Données | **Essais bruts** | Interface native : liste par sondage, statut retenu / écarté / à revoir, relevés, paramètres, résultats et courbes (pressiomètre ISO 22476‑4, SPT, CPT, DP, MWD, labo). Les essais retenus alimentent les mesures. Import de relevés d'appareil et de PV PDF depuis le menu Fichier ; « Moteur complet » pour l'étalonnage des sondes et les films d'essai |
| Données | **Sondages & strates** | Implantation, nappe, groupes/ouvrages, stratigraphie |
| Données | **Mesures** | 34 types d'essais, saisie au clavier, valeurs calculées, profil en profondeur, import CSV/Excel avec reconnaissance des en-têtes |
| Analyse | **Coupe** | Un sondage + pistes d'essais, ou multi-sondages avec corrélation des couches ; limites déplaçables, inspecteur (σv0, u0, σ'v0), export SVG |
| Analyse | **Synthèse** | Statistiques par couche / groupe / sondage ; export CSV et Excel |
| Analyse | **Iso-valeurs & 3D** | Champ interpolé d'un paramètre entre les sondages (coupe), vue 3D des sondages (three.js) |
| Analyse | **Guide ISO 22476** | Interprétation par couche et par essai, grilles, corrélations, appareils |
| Analyse | **Plan** | Implantation, déplacement à la souris, enveloppes de groupes |
| Référentiel | **Couches & paramètres** | Profils de sol, γ, K0, constantes de calcul |

Navigation : barre latérale, `Ctrl K` (palette), `Ctrl Z / Ctrl Maj Z` (annuler / rétablir), thème clair/sombre/système.

## Architecture

```
src/core/raw    Moteur de calcul des essais bruts (repris de l'application d'origine, calcul inchangé)
src/core        Noyau métier pur (sans React) : catalogue d'essais, contraintes in situ, stats, normalisation, QC
src/store       Zustand : projet (immer + historique + sauvegarde navigateur) et préférences d'interface
src/components  shadcn/ui (src/components/ui) + composants communs
src/features    shell (sidebar, topbar, ⌘K) et pages
src/core/raw    Moteur de dépouillement (engine.js) et import natif des relevés d'appareils (devices.ts, devImport.ts) et des PV de laboratoire (labPv.ts)
```

- Les projets `.json` de l'ancienne application s'ouvrent tels quels et l'export reste compatible.
- `npm test` compare 177 statistiques par couche et 23 rapports croisés au calcul de l'application d'origine (écart < 1e‑9).
- `npm run test:ecran` rejoue dans Chromium, sur le projet de démonstration et un profil de navigateur neuf, les parcours qu'un utilisateur ne doit pas casser : écarter un essai avec un motif (synthèse, CSV, annulation), motif libre puis « Retenir », mesures en lecture seule sous des essais bruts, conversion en essais bruts, import réparti entre Essais bruts et Mesures, saisie au clavier. Les tests sont dans `e2e/` ; le serveur de développement est réutilisé s'il tourne déjà. À lancer avant chaque envoi.
