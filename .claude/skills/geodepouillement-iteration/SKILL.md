---
name: geodepouillement-iteration
description: Faire évoluer l'appli web GéoDépouillement (React + Vite + shadcn + zustand, dépouillement d'essais géotechniques, coupes imprimables, iso-valeurs/3D, Guide ISO 22476) à partir des remarques de l'utilisateur : localiser le code, modifier nativement, tester (vitest + navigateur intégré), committer, répondre en français.
---

# GéoDépouillement : itérer sur l'appli

Dépôt local `/Users/fabrice/geodepouillement` (branche `main`). Stack : Vite 8, React 18, TypeScript strict, Tailwind 3, composants shadcn/Radix, zustand + immer, three (lazy), vitest (+ `fake-indexeddb`). L'utilisateur est ingénieur géotechnicien francophone : libellés, messages, commits et réponses **en français**. Voir aussi les skills `geodepouillement-metier` (règles normatives et où elles vivent) et `geodepouillement-perf-tests` (performance, tests, jeux de démo).

## Boucle de travail
1. **Localiser** : `grep -rn` sur un libellé visible de l'écran (les captures de l'utilisateur donnent les textes exacts). Lire avant de modifier ; une même vue existe parfois en deux versions (ex. bandes d'interprétation : `features/raw/VProfile.tsx` pour les profils continus ET `features/raw/PressioBody.tsx` pour le profil pressiométrique) : corriger **toutes** les occurrences (`grep` du motif).
2. **Modifier** avec une UI épurée (vue centrale + panneau de réglages en sections repliables), `Dialog` pour les saisies ponctuelles, `toast` (sonner) pour confirmer, actions annulables via `useProject.getState().edit(...)` (Ctrl+Z).
3. `npx tsc --noEmit` et `npx vitest run` doivent être propres avant de rendre la main.
4. **Vérifier dans le navigateur intégré** (`mcp__Claude_Browser__*`) sur le serveur déjà lancé `http://localhost:5173` (ne pas en démarrer un second : verrou Vite). Voir `geodepouillement-perf-tests` pour charger une démo et piloter l'état.
5. **Commit** quand l'utilisateur le demande ou valide (`git add -A && git commit`), message en français, terminé par la ligne `Co-Authored-By` demandée par le harnais. Pas de push ni de PR sans demande explicite.
6. Réponse : ce qui est fait, ce qui n'est pas vérifié, une seule question de décision si elle est vraiment nécessaire.

## Architecture (état actuel)
- `src/core/` : `types.ts` (Project/Layer/Stratum/Sondage/Profile), `geocore.ts` (σv0, u0, p0…), `catalog.ts` + `catalog.data.ts` (types d'essais, paramètres dérivés, `pv`), `calc.ts` (stats, `groupsOf`), `normalize.ts` (`normalizeProject` / `toLegacyJson`, **l'export doit rester réimportable**), `qc.ts` (contrôle qualité), `refplan.ts` (cohérence avec le plan d'implantation), `applyProfile.ts` (profil de sol → strates), `demoCavites.ts`.
- `src/core/raw/engine.js` : ancien moteur conservé pour le calcul (dépouillement des essais, GEOCORE, grilles `GD_GRID`, seuils, générateur de coupes `coupeApi`). Accès par `api.ts` (`useEngineFor`, `computeEssai`, `depOf`, `engine.coupeApi`). **Plus d'iframe** : imports d'appareils/PV natifs (`devices.ts`, `devImport.ts`, `labPv.ts`).
- `src/store/` : `project.ts` (données + historique + persistance IndexedDB `lib/persist.ts`, copie légère en localStorage), `raw.ts` (essais bruts), `ui.ts` (page, préférences `cp` coupes imprimables, `iso`, `seuils`…).
- `src/features/pages/` : une page par écran, chargées à la demande (`React.lazy` dans `App.tsx`). `features/raw/` essais bruts, `features/iso/` iso-valeurs, `features/guide/guide.ts` Guide ISO 22476.
- Ajouter une préférence : interface `Prefs`/`CoupeCfg` + valeur initiale (`CP_INIT`) + fusion `{ ...INIT, ...ui.xxx }`.

## Fonctions ajoutées au fil des sessions (où les retrouver)
- Plan d'implantation de référence : `RefPlanDialog.tsx`, `core/refplan.ts` (sondages prévus/annulés, manquants, hors plan, sans mesure).
- Lithologies : colonnes Toit/Base par couche et « Appliquer aux sondages… » (`Referentiel.tsx`, `core/applyProfile.ts`).
- Coupes imprimables (`pages/Print.tsx`, `PrintInteract.tsx`, `PrintFigs.tsx`) : « Ajuster sur une page » par coupe (`cfg.scales[sdId]`, recherche dichotomique, le moteur lit `C.scales`) ; recopie de l'en-tête vers d'autres sondages (`actions.copyMeta`, composant `HeadApply`) ; clic dans l'aperçu : colonne « Nom de la couche » (`data-nm`) → saisie du nom, colonne Lithologie → figuré (`LithPop`).
- Profils de sondage (`PressioBody.tsx` `ProfilCard`, kinds `pressio` | `spt` | `hyd`) : graduations denses, profil hydrique (w + wL/wP).
- Liaison des essais d'un même sondage (`features/raw/liaison.ts`, `LiensCard.tsx`) : voisin à ±1,5 m sinon même couche ; alimente la GTR (`gtr.ts`) et propose ρs.
- Démo « forages avec cavités » : `lib/actions.ts` `loadDemoCavites`, palette de commandes.

## Pièges connus
- shadcn CLI indisponible : écrire les composants à la main. TS : pas de `baseUrl`, `paths` relatif.
- Un `confirm()` applicatif (ex. « Charger la démo ? ») bloque les scripts du navigateur : charger via le store (voir `geodepouillement-perf-tests`).
- Dans un SVG exporté, pas de `foreignObject` ; `resolveCssVars` convertit les `hsl(var(--x))`.
- Listes React : clés explicites. Playwright/DOM : sélecteurs ambigus → `.first()`.
- Les libellés SVG longs ne sont pas coupés : réduire la police (`fitProps` / `bandFit`, plancher 6,5 px) puis `textLength`.
- macOS : `sed -i` exige un suffixe ; préférer un petit script Python pour les remplacements multi-lignes.
