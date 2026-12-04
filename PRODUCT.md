# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Ingénieurs géotechniciens de bureau d'études. Ils dépouillent les essais in situ et de laboratoire d'une campagne de reconnaissance pour rédiger les rapports de mission G1/G2 (NF P 94-500). Travail de bureau, sur ordinateur, souvent sur plusieurs heures, avec les fichiers des appareils et les PV de laboratoire à côté.

## Product Purpose

GéoDépouillement transforme les données brutes d'une campagne (sondages, pressiomètre, pénétromètre, SPT, scissomètre, forage MWD, essais de laboratoire, analyses chimiques) en résultats exploitables : paramètres interprétés, coupes de sondage imprimables, profils en profondeur, iso-valeurs et modèle 3D, modèle géotechnique et tableaux au format rapport. Réussir, c'est livrer les figures et tableaux du rapport sans ressaisie ni retouche manuelle.

## Positioning

- **Chaîne complète** : des fichiers bruts des appareils et des PDF de laboratoire (ALS) jusqu'aux coupes imprimables et tableaux pour Word, dans un seul outil.
- **Normes intégrées** : interprétation et classes selon les normes françaises et européennes (NF P 94-110 pressiomètre, NF EN 206 agressivité, GTR, etc.), avec seuils d'interprétation paramétrables.
- **Local et hors ligne** : l'application tourne dans le navigateur, les données restent sur le poste.
- **Visualisation 3D** : iso-valeurs, volumes de couches et nappe calculés à partir des sondages.

## Operating Context

- Import de fichiers d'appareils (pressio, pénétro, MWD…), de PDF de laboratoire, saisie manuelle des strates et mesures.
- Contrôles qualité continus sur les données (barre d'état, Aperçu).
- Sorties copiées dans Word ou imprimées en PDF : coupes, tableaux de synthèse, diagramme de Casagrande, classes d'agressivité.
- Projet conservé dans le navigateur et exporté/importé en .json (Ctrl+S / Ctrl+O).

## Capabilities and Constraints

- Interface entièrement en français ; nombres à virgule décimale ; dates jj/mm/aaaa.
- Les sorties (coupes, tableaux, figures) doivent pouvoir entrer telles quelles dans un rapport Word/PDF imprimé.
- Aucune donnée de chantier envoyée sur un serveur.
- Les calculs et rendus de l'ancien fichier HTML (moteur `src/core/raw/engine.js`, lecteurs d'import `src/core/raw/devices.ts`, `devImport.ts`, `labPv.ts`) font référence : toute évolution les conserve ou les porte à l'identique.
- Stack existante : Vite, React 18, TypeScript, Tailwind, composants shadcn/Radix, zustand, three.js.

## Evidence on Hand

- Rapports d'essais réels fournis par l'utilisateur (PV ALS eau et sol) servant de jeux de test pour l'extraction PDF.
- Ancien fichier HTML de référence (`index_optimise_5.html`) pour le rendu 3D et les fonctions historiques.
- Aucun témoignage client, chiffre d'usage ou référence commerciale : ne pas en inventer.

## Product Principles

1. **Zéro ressaisie** : une donnée importée ou saisie une fois alimente toutes les vues et sorties.
2. **Conforme et traçable** : chaque classe ou paramètre interprété renvoie à la norme et au seuil utilisés, modifiables par l'ingénieur.
3. **Prêt pour le rapport** : ce qui s'affiche est ce qui s'imprime ; le format rapport prime sur l'effet visuel.
4. **Densité maîtrisée** : beaucoup de données, mais chaque écran met d'abord les courbes et chiffres clés, le reste en onglets.
5. **Fidèle au moteur historique** : moderniser l'interface sans changer les résultats.
