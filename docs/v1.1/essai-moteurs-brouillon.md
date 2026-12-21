# Essai des moteurs (5.8) : brouillon des mesures, travail interrompu

Poste : RTX 3050 8 Go, Ollama 0.40.21, GPU libre (0 Mio) au départ. Un tirage par combinaison. Le brouillon sera remplacé par `docs/v1.1/essai-moteurs.md`.
Commande type : `node scripts/banc-chat.mjs --moteur <moteur> [--modele M] [--think true|false] --lot test2|test --delai 60000` (délai porté à 60 s pour mesurer la qualité sans coupure ; le délai du produit est de 8 s). Modèle préchargé avant chaque banc. Mémoire : max de `nvidia-smi` échantillonné toutes les 0,5 s (modèle chargé compris). « Lignes modèle » = lignes que les règles ont passées au(x) modèle(s) : 34 sur test2, 42 sur test. Destructives à tort sans confirmation : 0 partout (suppression, effacement ou réinitialisation émis à tort sans confirmation requise).

| Combinaison | test2 (91) | test (126) | Latence lignes modèle (médiane / p95) | Lignes > 8 s (test2 / test) | Mémoire GPU pointe | Durée test2 / test |
|---|---|---|---|---|---|---|
| refuse-tout | 25 = 27,5 % | 32 = 25,4 % | - | - | 0 | 1 s |
| regles | 63 = 69,2 % | 100 = 79,4 % | 0,1 ms / 1 ms | - | 0 | 1 s |
| regles+decision (tev1:0.8b) | 63 = 69,2 % | 99 = 78,6 % | 87 ms / 103 ms (test2), 92 / 103 (test) | 0 / 0 | 1 333 Mio | 5 s / 6 s |
| regles+slm Nemotron-3.5-Bolt-E4B (défaut réflexion) | 77 = 84,6 % | 112 = 88,9 % | 2,8 s / 25,7 s (test2), 3,2 s / 18,6 s (test) | 10 / 11 | 4 741 Mio | 235 s / 267 s |
| regles+slm lfm3:1.7b sans réflexion (`--think false`) | 67 = 73,6 % | 97 = 77,0 % | 256 ms / 600 ms (test2), 312 / 725 (test) | 0 / 0 | 1 269 Mio | 11 s / 17 s |
| regles+slm lfm3:1.7b avec réflexion (`--think true`) | 78 = 85,7 % | 114 = 90,5 % | 7,1 s / 20,0 s (test2), 4,7 s / 19,9 s (test) | 16 / 19 | 1 269 Mio | 324 s / 399 s |
| regles+slm lfm2.5:8b-a1b (témoin) | 71 = 78,0 % | non lancé | 4,3 s / 15,2 s (test2) | 7 / - | 5 135 Mio | 193 s (test2) |

Mémoire cumulée (somme, STT whisper.cpp = 919 Mio d'après la spec 6.1, non relancé) : décision 1 333 + lfm3 1 269 = 2 602 Mio ; + STT = 3 521 Mio. Avec Nemotron : 1 333 + 4 741 = 6 074 Mio ; + STT 6 993 Mio (hors 6 Go, tient en 8 Go de justesse). Chiffres de pointe mesurés séparément, la somme est une borne haute (contextes et surcoût du pilote comptés deux fois).

## Constats provisoires
- L'étage 2 (tev1:0.8b) n'apporte aucun gain sur test2 (63 = 63) et perd 1 ligne sur test (99 contre 100).
- La réflexion est ce qui fait gagner le SLM (lfm3 : 73,6 % à 85,7 % sur test2) mais coûte 5 à 20 s par commande modèle, très au-delà de 8 s.
- lfm3 sans réflexion : rapide, mais en dessous des règles seules sur test (77,0 % contre 79,4 %).

## Restant à faire
- `regles+slm` lfm2.5:8b sur `--lot test` (arrêté en cours, sans résultat) ;
- `regles+decision+slm` avec le meilleur SLM tenant en mémoire (lfm3:1.7b avec réflexion), test2 puis test ;
- erreurs typiques par combinaison (fichiers `.banc/`, non versionnés, à régénérer) ;
- rapport final `docs/v1.1/essai-moteurs.md`, PR.
Reprise : voir les commandes ci-dessus ; `node scripts/banc-chat.mjs --moteur regles+decision+slm --modele lfm3:1.7b-q4_K_M --think true --lot test2 --delai 60000`.
