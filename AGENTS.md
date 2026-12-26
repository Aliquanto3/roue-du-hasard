# Roue du hasard

Application web en un seul fichier HTML : une roue désigne qui reçoit un cadeau. Spécification : `docs/spec.md`. Stories : `docs/stories.md`. Run : `_bmad-output/implementation-artifacts/run-autonome.md`.

## Invariants
- Aucune requête réseau ni dépendance d'exécution ; tout tient dans `roue.html` (moins de 200 Ko).
- Tirage par `crypto.getRandomValues`, décidé avant l'animation, jamais `Math.random`.
- Noms rendus en texte seulement, jamais `innerHTML`.
- Fonctionne en `file://`, même sans stockage.

## Commandes
- Lint : `npm run lint` ; types : `npm run typecheck` ; tests unitaires : `npm test` (ciblé : `npx vitest run src/<fichier>.test.ts`).
- Construction : `npm run build` (produit `dist/roue.html` et `dist/roue-chat.html`) ; taille et ressources externes : `npm run check:size`.
- E2E (construit `dist/` et `dist-harnais/`) : `npm run test:e2e:chromium`, seul moteur installé en local. Sous PowerShell, `npm.ps1` retire le `--` de `npm run test:e2e -- --project=…` : le filtre serait perdu.
- Recette automatisée (bout en bout, `dist/roue.html` en `file://`) : `npm run build` puis `npx playwright test --project=chromium tests/e2e/recette.spec.ts`.
- Harnais de la roue, hors livraison : `npm run harnais` (`http://localhost:5199/?n=10`) ; `npm run build:harnais` construit `dist-harnais/`.
- Banc du corpus du chat (`docs/v1.1`) : `npm run banc:chat -- --moteur <refuse-tout|regles|slm|decision|regles+decision|regles+slm|regles+decision+slm> [--lot dev|test|test2] [--modele m (SLM)] [--modele-decision m (étage 2, tev1:0.8b par défaut ; sans SLM, `--modele` désigne le modèle de décision, y compris pour `regles+decision`)] [--think true|false] [--delai ms] [--url u]` ; `dev` par défaut, `test` et `test2` seulement avec `--lot` explicite. Détail dans `.banc/` (ignoré), nommé d'après moteur, modèles et réflexion. Sous PowerShell, si `--` est retiré : `node scripts/banc-chat.mjs --moteur …`.
Contrôle rapide avant chaque rapport : `uv run --no-project python .claude/cost-kit/controle_rapide.py` (ESLint et `tsc --noEmit`).
