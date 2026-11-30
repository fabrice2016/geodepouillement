---
name: geodepouillement-iteration
description: Faire évoluer l'appli web GéoDépouillement (React + Vite + shadcn, dépouillement d'essais géotechniques, coupes imprimables, iso-valeurs/3D) à partir de remarques de revue : retrouver la fonction équivalente dans l'ancien fichier HTML, la porter nativement, tester avec Playwright, livrer en français.
---

# GéoDépouillement : itérer sur l'appli

Appli web (Vite 8, React 18, TypeScript, Tailwind 3, composants shadcn/Radix écrits à la main, zustand + immer, three en lazy, vitest). Elle remplace l'ancien fichier HTML unique (`afd85802-app_4.html`, ~11 000 lignes). L'utilisateur est ingénieur géotechnicien francophone : réponses, libellés et messages en français.

## Boucle de travail
1. **Chercher l'équivalent dans l'ancien HTML** (`grep -n` sur le mot-clé : `renderCoupe`, `fieldModel`, `corr(`, `contours(`, `SiteView`…). Lire le code avant de réécrire : l'utilisateur reproche régulièrement des fonctions « oubliées ». Lister les options de l'ancienne barre d'outils (champs `data-sb`, `data-sf`, `CP_GF_*`, `CP_TF`) et les reprendre **toutes** ou dire explicitement ce qui manque.
2. **Porter nativement**, avec une UI épurée : une vue au centre + un panneau de réglages à droite en sections repliables (`Collapsible`), pas de barre d'outils saturée. Conserver les noms de réglages de l'ancienne appli.
3. `npx tsc -b`, `npx vitest run`, `npx vite build`.
4. **Test navigateur** (Playwright préinstallé : `require('playwright')`) : charger `public/demo-project.json` dans `localStorage['geodep-v2']`, forcer les prefs dans `localStorage['geodep-ui-v2']`, recharger, capturer, lire la capture, vérifier l'absence d'erreurs console.
5. Commit (identité générique, voir plus bas), push sur `main`, puis la routine de relance ci-dessous, puis réponse en français : ce qui est repris, ce qui reste (honnêtement).

## Routine après chaque réponse (demande permanente de l'utilisateur)
Dans un dossier séparé `/home/user/run` :
`git clone https://github.com/fabrice2016/geodepouillement && cd geodepouillement && npm install && npm run dev -- --host` (port 5173), vérifier un code 200. Ne jamais supprimer le dossier de travail `/home/user/geodepouillement` ; le checkout poussé est `/home/user/gd-repo` (copier avec `tar --exclude=node_modules --exclude=dist --exclude=.git`, `rsync` est absent).

## Confidentialité et git
- Ne jamais mettre l'e-mail réel de l'utilisateur dans un auteur git, une URL ou une requête externe. Commits : `git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit`.
- Pas de pull request sans demande explicite. Pousser sur `main`.

## Architecture
- `src/core/` : `types.ts`, `geocore.ts`, `catalog.ts` (34 types d'essais), `calc.ts`, `normalize.ts` (compatibilité JSON ancien format), `qc.ts`, `equip.ts`.
- `src/core/raw/engine.js` : **moteur extrait de l'ancienne appli** (`// @ts-nocheck`, `createEngine(S)`) : dépouillement des essais bruts, GEOCORE, seuils, générateur de coupes (`coupeApi`). Enveloppé par `api.ts` (`useEngineFor`, `engine.coupeApi`…). Le `localStorage` y est remplacé par `setSeuils` / `setLogo`. Privilégier la réutilisation du moteur plutôt qu'une réécriture quand l'ancien code est complexe.
- `src/store/` : `project.ts` (données, clé `geodep-v2`), `raw.ts` (essais bruts, `syncMeasures`), `ui.ts` (page, préférences persistées `geodep-ui-v2` : `cp` pour les coupes imprimables, `iso` pour les iso-valeurs, `seuils`, `printModels`, `printLogo`).
- `src/features/pages/` : une page par écran (Print = coupes imprimables, Iso = iso-valeurs). `src/features/raw/` : essais bruts. `src/features/iso/` : `field.ts` (IDW, isolignes, grille plan), `CoupeView` (champ continu), `StratiView` (coupe corrélée), `PlanView`, `Scene3D` (three), `shared.tsx` (export SVG/PNG, légendes).
- Routage par hash via le store `ui.page` ; ajouter un champ de préférence = l'ajouter à l'interface `Prefs`, à `defaults` et, pour un objet imbriqué, fusionner avec la valeur initiale (`{ ...INIT, ...ui.xxx }`).

## Coupes imprimables
Pages générées par `engine.coupeApi.coupeBuild(cfg)` (HTML/SVG A4), rendues via `dangerouslySetInnerHTML` dans `#print-area .cpages`. Le panneau est piloté par les définitions du moteur : `CP_GF_HEAD/LIT/LOOK` (champs globaux), `CP_TF` (champs par piste), `CP_FIGS` (figurés), `CP_DEF` (défauts). Les réglages d'en-tête sont **par sondage** (`Sondage.meta`, action `setMeta`). CSS d'impression dans `src/index.css` (`.cpage`, `@page` dynamique).

## Iso-valeurs et 3D
- Onglets Coupe / Plan / 3D, panneau de réglages `IsoCfg`.
- Coupe corrélée : `corr()` apparie la k-ième occurrence d'une couche entre sondages voisins ; couches non corrélées hachurées, en biseau ou masquées ; champ interpolé **couche par couche** avec les mesures de la couche seulement (`profFn`, portée `fdist`), linéaire ou IDW 1/d² sur 4 voisins ; mode « par couche » = moyenne du panneau.
- Plan : IDW 1/d² des moyennes par sondage + marching squares. 3D : volume, tubes, rideaux, plan de coupe, contours continus, courbes.
- Paramètres logarithmiques : interpoler en log10, filtrer les valeurs ≤ 0.

## Pièges connus
- shadcn CLI indisponible : écrire les composants à la main. TS 6 : pas de `baseUrl`, utiliser `paths` relatif.
- Garder les iframes montées (BrutsHost) : elles se rechargent si on les détache.
- Dans un SVG exporté, éviter `foreignObject` (PNG impossible) : légendes en SVG natif ; `resolveCssVars` convertit les `hsl(var(--x))`.
- Éléments React : clés explicites dans les listes (`<div className="contents" key>`).
- Playwright : sélecteurs ambigus → `exact: true` ou `.first()` ; lire le `<title>` SVG via `textContent`.

## Reste à porter (ancienne appli)
Film d'essai (schéma de l'outil dans le forage) ; fonds de carte et conversion de coordonnées (Lambert, WGS84) ; tracé libre de coupe et pinceau de lithologie ; volume d'eau, écoulement de la nappe, isopièzes.
