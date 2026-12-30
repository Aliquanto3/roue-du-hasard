# REVIEW.md

Points vérifiés à chaque revue (humaine ou agent) sur `roue-du-hasard`.

## 1. Invariants non négociables

- **Hors ligne et taille (`roue.html`)** : aucune requête réseau ni ressource externe, `connect-src 'none'`, `src/main.ts` n'importe jamais `src/chat/` ; `dist/roue.html` et `dist/roue-chat.html` ≤ 200 Ko (`npm run check:size`).
- **Tirage équitable** : `crypto.getRandomValues` uniquement (`src/domain/tirage.ts`), jamais `Math.random` ; le gagnant est tiré avant l'animation ; un modèle ne désigne jamais le gagnant.
- **XSS / injection** : noms et sorties de modèles rendus en texte uniquement (`textContent`, jamais `innerHTML`) ; les noms restent des données balisées dans les invites SLM.
- **Confirmations et actions du chat** : toute décision passe par `planifier(decision, etat, origine)` (`src/chat/outils.ts`) puis `executerPlan` → `Actions.executer` (`src/actions.ts`), jamais d'écriture directe dans l'état. `confirmationRequise` calcule la confirmation (jamais fournie par un modèle) ; toute `supprimer` ou `renommer` issue d'un modèle (`origine !== 'regles'`, y compris après clarification d'un modèle) est confirmée.
- **Serveur local et STT** : `scripts/serveur-chat.mjs` écoute sur `127.0.0.1` seulement, n'accepte que `Host: localhost:<port>` (302 depuis `127.0.0.1`), et relaie uniquement `POST /stt` (`Origin` contrôlé, taille bornée).
- **Intégrité du corpus `test2`** : aucune règle de `src/chat/regles.ts` écrite d'après `docs/v1.1/corpus-test2.jsonl` ; `src/banc/fuite-base-test2.json` figé (`src/banc/fuite.test.ts`).

## 2. Points d'accroche partagés

| Quand on modifie ou ajoute… | Vérifier aussi… |
|---|---|
| Une action dans `src/actions.ts` | `OUTILS` (`src/chat/outils.ts`), `src/texts.ts`, `src/chat/textes.ts`, `src/chat/regles.ts`, `docs/v1.1/` |
| Un étage ou un réglage du chat | `ETAGES_ENREGISTRES` (`src/chat/cascade.ts`), `OptionsEtages` (`src/chat/types.ts`), `reglages-chat.ts`, `panneau-chat.ts`, `main-chat.ts`, `src/banc/moteurs.ts` |
| Un contrôle ou bouton d'interface | Ordre de tabulation (`panneau.spec.ts`, `chat-panneau.spec.ts`), `--roue-libre` / `--tiroir-max` (320×568 et 568×480), `check:size` (budget 200 Ko) |
| Une route locale ou directive CSP | `vite.csp.ts`, `scripts/check-size.mjs`, `scripts/serveur-chat.mjs`, `tests/e2e/edition-chat.spec.ts` |

## 3. Tests exclus de la boucle rapide

Les E2E Playwright (`tests/e2e/*.spec.ts`, matrice 3 OS × 3 moteurs) et le banc GPU (`npm run banc:chat`) ne tournent pas dans `npm test`. Quand un contrat partagé, le panneau, le focus ou la CSP change :

- `git grep` des symboles touchés dans `src/`, `tests/` et `scripts/` ;
- lancer `uv run --no-project python .claude/cost-kit/controle_rapide.py`, `npm run build`, `npm run check:size` et le fichier E2E ciblé (`npx playwright test --project=chromium tests/e2e/<fichier>.spec.ts`) ;
- réaligner les tests qui supposent l'ancien comportement dans le même commit.

## 4. Concurrence et état partagé

- Verrouillage F8 (édition impossible en rotation) garanti dans `src/actions.ts`, pas seulement côté boutons.
- `planifier` rejoué à la confirmation si l'état a changé entre-temps (empreinte d'état dans `src/chat/controleur.ts`).
- `AbortSignal` vérifié avant et après chaque étage asynchrone de la cascade (`src/chat/cascade.ts`).
- Persistance `localStorage` tolérante aux pannes (`file://`, navigation privée).

## 5. Hygiène des tests

- Zéro mock de modules internes (`src/domain/`, `src/actions.ts`, `src/chat/outils.ts`) : on les exécute.
- Ne doubler que les frontières externes (`fetch` Ollama/STT, horloge, générateur aléatoire, micro) ; aucun test CI ne dépend d'Ollama ni d'un GPU.
- Oracles explicites (valeurs en dur, codes de refus, messages), pas de recalcul par la formule du code.
