---
name: geodepouillement-perf-tests
description: Performance et vérification de GéoDépouillement : leçons d'optimisation (SVG, mémoïsation, lazy), tests vitest, jeux de démo, pilotage du navigateur intégré (charger une démo, sélectionner un essai, lire l'état du store), mesures en build de production.
---

# GéoDépouillement : performance, tests, vérification

## Commandes
```bash
npx tsc --noEmit        # types (aussi: --noUnusedLocals pour le code mort)
npx vitest run          # ~73 tests (parité de calcul, QC, persistance IDB, guide, liaison…)
npm run build           # puis `npx vite preview --port 4173` pour mesurer en prod (l'arrêter ensuite)
```
Le serveur de dev tourne déjà sur `http://localhost:5173` : ne pas en lancer un second (erreur de verrou Vite). Ne pas laisser de `.claude/launch.json` temporaire.

## Leçons de performance (mesurées)
- **Ne pas multiplier les nœuds SVG** : regrouper les points par couleur dans un seul `<path>` (Iso-valeurs : 9 600 → 1 800 nœuds), pas de rendu avant que la boîte soit mesurée.
- **Stabiliser les props + `React.memo`** sur les vues lourdes (`StratiView`, `PiezoView`) ; `cfg` mémoïsé.
- **Fenêtre glissante** avec médianes sur listes triées (insertion/suppression par dichotomie) au lieu de re-trier les voisins de chaque mesure (`anomOf` : 1,3 s → 0,15 s avec 84 000 mesures MWD). Garder un test de référence (`catalog.anom.test.ts` compare à l'ancienne version).
- **Chargement à la demande** : pages en `React.lazy` + `Suspense` (bundle d'entrée 1,6 → 0,74 Mo), `xlsx` en `import()` dynamique.
- **Persistance** : IndexedDB (`lib/persist.ts`) pour les gros projets (14 Mo vérifiés), localStorage seulement en copie légère ; historique dans `lib/history.ts`.
- Recherches « la plus grande échelle qui tient » : **dichotomie** (nombre de pages monotone), avec `await` entre les itérations pour ne pas figer l'écran (« Ajuster sur une page »).
- Mesurer en **build de production** : le mode dev gonfle les temps (~×5–10).

## Jeux de démo
- `public/demo-project.json` : 20 sondages, 5 ouvrages, 177 essais (SP01…SP20 + MWD).
- « Forages avec cavités » : `loadDemoCavites()` (`lib/actions.ts`, palette Ctrl K, lien d'accueil) ; contenu `core/demoCavites.ts` (5 forages MWD synthétiques) et test qui prouve que le détecteur retrouve les scénarios.

## Piloter le navigateur intégré (outils `mcp__Claude_Browser__*`)
- Le panneau doit être visible (`mcp__ccd_view__show_pane` pane `preview`), viewport « desktop » (`resize_window` preset desktop) : une émulation mobile restée active déforme tout.
- `loadDemo()` / `newProject()` ouvrent un `confirm` applicatif qui **bloque** le script : charger via le store :
  ```js
  const {useProject}=await import('/src/store/project.ts'); const {normalizeProject}=await import('/src/core/normalize.ts');
  useProject.getState().load(normalizeProject(await (await fetch('/demo-project.json')).json()))
  ```
  (si le dialogue est déjà ouvert, cliquer « Charger »).
- Naviguer : `useUI.getState().setPage('bruts')` puis `set({ rawSel: essaiId })` ; essais : `depOf(project).essais` (`/src/core/raw/api.ts`). Cliquer un onglet Radix : `dispatchEvent(new MouseEvent('mousedown'))` puis `.click()`.
- Éviter les `await` de plus de ~40 s dans un seul `javascript_exec` (timeout) ; relire l'état au coup suivant.
- Lire le DOM plutôt que des captures quand c'est possible (ex. `font-size` / `textLength` des libellés SVG).

## Écrire un test
- Modèle projet : `blankProject()` (`core/normalize`) + sondages minimaux ; pour les essais, charger `public/demo-project.json` avec `normalizeProject(JSON.parse(readFileSync(...)))` (voir `features/raw/liaison.test.ts`).
- Piège unicode : `\bà\b` ne marche pas en JS → `\s+à\s+` ; comparer des noms **exacts** (`SD9` vs `SD99`).
- Vérifier une valeur d'un essai de la démo avant d'écrire l'assertion (ex. `w[0].par.rhos` est déjà renseigné).
