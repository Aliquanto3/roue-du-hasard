/**
 * Contrôleur du panneau de chat (5.5), sans DOM : il enchaîne `cascade.decider`, `planifier` puis
 * `executerPlan`, tient le fil des messages et l'éventuelle attente d'une réponse (clarification ou
 * confirmation). Il n'écrit jamais dans l'état autrement que par `Actions` (via `executerPlan`).
 * Tout texte est une donnée : la vue le rend avec `textContent`.
 */
import type { Actions } from '../actions';
import type { Cascade } from './cascade';
import { SEUIL_DECISION_DEFAUT } from './decision';
import { construireEntree, decrirePlan, type Execution, type Inspection, type TranscriptionInspectee } from './inspection';
import { ACTIONS_DESTRUCTIVES, correctionsAConfirmer, estNomNouveau, nomsNonEntendus, rapprocher, type Rapprochement } from './oral';
import { executerPlan, OUTILS, planifier, type Etape, type Plan } from './outils';
import { cle, extraireNoms } from './regles';
import { TEXTES_CHAT } from './textes';
import { estClarifier, estEtapes, type Decision, type DecisionAction, type EtatChat, type Etage,
  type NomEtage,
  type RaisonIndisponible,
  type ResultatCascade,
} from './types';

export type Auteur = 'moi' | 'chat';

export interface Message {
  readonly id: number;
  readonly auteur: Auteur;
  readonly texte: string;
}

export type Attente =
  | { readonly genre: 'clarifier'; readonly candidats: readonly string[] }
  | { readonly genre: 'confirmer'; readonly recapitulatif: readonly string[] };

export interface EtatPanneau {
  readonly messages: readonly Message[];
  /** Vrai pendant la décision : la saisie est désactivée. */
  readonly occupe: boolean;
  readonly attente: Attente | null;
  /** Avis discret sur l'indisponibilité du modèle, affiché une seule fois ; `null` sinon. */
  readonly avis: string | null;
}

export interface DepsControleur {
  readonly cascade: Pick<Cascade, 'etages' | 'decider'>;
  readonly actions: Actions;
  readonly enRotation: () => boolean;
  /** Fenêtre d'inspection (5.7) : une entrée par commande décidée. Absente, rien n'est enregistré. */
  readonly inspection?: Pick<Inspection, 'ajouter' | 'mettreAJour' | 'corriger'>;
  /** Seuil de l'étage décision, rapporté dans la validation de l'inspection. */
  readonly seuilDecision?: number;
}

/** Commande dictée (6.2) : transcription brute et latence du STT, pour l'inspection. */
export interface OrigineCommande {
  readonly transcription?: TranscriptionInspectee;
}

export interface Controleur {
  etat(): EtatPanneau;
  abonner(fn: () => void): () => void;
  /** Envoie une commande ; annule celle qui est en cours. Résolu quand la commande est traitée. */
  envoyer(texte: string, origine?: OrigineCommande): Promise<void>;
  /** Réponse à une clarification : le candidat choisi remplace le nom ambigu de la décision. */
  choisir(candidat: string): void;
  confirmer(): void;
  annuler(): void;
  /** Ferme le panneau : annule la commande en cours et l'attente. */
  fermer(): void;
}

/** Nombre d'échanges transmis comme historique (le SLM n'en garde que `MAX_ECHANGES`). */
const ECHANGES_HISTORIQUE = 3;

interface Echange {
  readonly commande: string;
  readonly reponse: string;
}

interface Suite {
  readonly decision: Decision;
  /** Étage qui a rendu la décision (`null` : inconnu, traité comme un modèle). */
  readonly origine: NomEtage | null;
  /** Empreinte de l'état au moment de la carte : si elle change, la carte est périmée. */
  readonly empreinte: string;
}

const CLE_ETAGE_DISPONIBILITE = ['slm', 'decision'] as const;

type EtageAvecEtat = Etage & { etat(): string };
const aUnEtat = (e: Etage): e is EtageAvecEtat => typeof (e as { etat?: unknown }).etat === 'function';

/** Vrai si un étage SLM ou décision se déclare `indisponible` (garde de type propre : les autres étages n'ont pas d'`etat`). */
export function modeleIndisponible(etages: readonly Etage[]): boolean {
  return etagesIndisponibles(etages).length > 0;
}

const etagesIndisponibles = (etages: readonly Etage[]): EtageAvecEtat[] =>
  etages.filter(
    (e): e is EtageAvecEtat =>
      (CLE_ETAGE_DISPONIBILITE as readonly string[]).includes(e.nom) && aUnEtat(e) && e.etat() === 'indisponible',
  );

/** Avis adapté à la raison de l'étage (`raisonIndisponible()` de `slm.ts`) : modèle absent, sinon Ollama injoignable ou refusé. */
export function avisIndisponibilite(etages: readonly Etage[]): string | null {
  const [premier] = etagesIndisponibles(etages);
  if (premier === undefined) return null;
  const raison = (premier as { raisonIndisponible?: () => RaisonIndisponible | null }).raisonIndisponible?.() ?? null;
  return raison?.code === 'modele-absent' && raison.modele !== undefined
    ? TEXTES_CHAT.avisModeleAbsent(raison.modele)
    : TEXTES_CHAT.avisIndisponible;
}

/** Modèle de l'étage SLM qui a refusé la réflexion, `null` sinon. */
function modeleSansReflexion(etages: readonly Etage[]): string | null {
  for (const e of etages) {
    const f = (e as { reflexionRefusee?: () => string | null }).reflexionRefusee;
    if (e.nom === 'slm' && typeof f === 'function') {
      const modele = f.call(e);
      if (modele !== null) return modele;
    }
  }
  return null;
}

export function creerControleur(deps: DepsControleur): Controleur {
  let messages: readonly Message[] = [];
  let attente: Attente | null = null;
  let occupe = false;
  let avis: string | null = null;
  let avisDonne = false;
  /** Modèle pour lequel l'avis « réflexion non acceptée » a été donné. */
  let avisReflexionPour: string | null = null;
  let prochainId = 1;
  let courant: AbortController | null = null;
  let suite: Suite | null = null;
  /** Décision à corriger quand une clarification est en attente, avec l'étage qui l'a rendue. */
  let aClarifier: { readonly decision: Decision; readonly origine: NomEtage | null } | null = null;
  /** Entrée d'inspection de la commande qui attend une réponse (précision ou confirmation). */
  let entreeAttente: string | null = null;
  const echanges: Echange[] = [];
  const abonnes = new Set<() => void>();

  const notifier = (): void => {
    for (const fn of [...abonnes]) fn();
  };
  const dire = (auteur: Auteur, texte: string): void => {
    messages = [...messages, { id: prochainId++, auteur, texte }];
  };
  const repondre = (commande: string, texte: string): void => {
    dire('chat', texte);
    echanges.push({ commande, reponse: texte });
  };
  const majInspection = (id: string | null, execution: Execution): void => {
    if (id !== null) deps.inspection?.mettreAJour(id, execution);
  };
  const oublierAttente = (): void => {
    entreeAttente = null;
    attente = null;
    suite = null;
    aClarifier = null;
  };

  const etatChat = (): EtatChat => {
    const domaine = deps.actions.magasin.lire();
    const prochain = domaine.cadeaux[domaine.attribues];
    return {
      noms: domaine.participants.map((p) => p.nom),
      cadeaux: domaine.cadeaux,
      rotation: deps.enRotation(),
      ...(prochain === undefined ? {} : { prochainCadeau: prochain }),
      historique: echanges.slice(-ECHANGES_HISTORIQUE),
    };
  };

  const empreinte = (): string => {
    const d = deps.actions.magasin.lire();
    return JSON.stringify([
      deps.enRotation(),
      d.participants.map((p) => [p.id, p.nom]),
      d.cadeaux,
      d.attribues,
      d.historique.length,
    ]);
  };

  /** Rend `true` si les étapes ont été exécutées. */
  const executer = (commande: string, etapes: readonly Etape[]): boolean => {
    const { resultats, refus } = executerPlan(etapes, deps.actions);
    if (refus !== null) {
      repondre(commande, TEXTES_CHAT.refusPlan(refus));
      return false;
    }
    const lecture = [...resultats].reverse().find((r) => r.ok && r.cadeauSuivant !== undefined);
    repondre(
      commande,
      lecture?.ok === true && lecture.cadeauSuivant !== undefined
        ? TEXTES_CHAT.cadeauSuivant(lecture.cadeauSuivant)
        : TEXTES_CHAT.fait,
    );
    return true;
  };

  const appels = (decision: Decision): readonly DecisionAction[] =>
    estEtapes(decision) ? decision.actions : [decision as DecisionAction];

  /**
   * Noms à ajouter ou à donner qui ne sont pas dans la liste (commande dictée : le STT écorche les prénoms
   * inconnus). Jugés sur la commande brute : un nom que le rapprochement aurait ramené à un nom existant
   * (`avant` d'une correction non exacte) reste un nom nouveau, donc confirmé.
   */
  const nomsNouveaux = (decision: Decision, noms: readonly string[], rapproche: Rapprochement): string[] => {
    const bruts: string[] = [];
    for (const a of appels(decision)) {
      const p = a.params ?? {};
      if (a.action === 'ajouter' && typeof p['nom'] === 'string') bruts.push(p['nom']);
      else if (a.action === 'renommer' && typeof p['nouveau'] === 'string') bruts.push(p['nouveau']);
      else if (a.action === 'coller' && typeof p['texte'] === 'string') bruts.push(...extraireNoms(p['texte']));
    }
    const entendus = bruts.map(
      (n) => rapproche.corrections.find((c) => c.methode !== 'exact' && cle(c.apres) === cle(n))?.avant ?? n,
    );
    return entendus.filter((n) => n.trim() !== '' && estNomNouveau(n, noms));
  };

  /** Question à poser avant d'exécuter une commande dictée, ou `null` : nom nouveau, puis correction à confirmer. */
  const questionDictee = (rapproche: Rapprochement, decision: Decision, noms: readonly string[]): string | null => {
    const nouveaux = nomsNouveaux(decision, noms, rapproche);
    if (nouveaux.length > 0) return TEXTES_CHAT.nomNouveau(nouveaux);
    const actions = appels(decision);
    const aConfirmer = correctionsAConfirmer(rapproche, actions.map((a) => a.action));
    if (aConfirmer.length > 0) return TEXTES_CHAT.vousVouliezDire([...new Set(aConfirmer.map((c) => c.apres))], rapproche.texte);
    // Filet : sur une action destructive, un nom visé absent de la commande corrigée a été rapproché par la
    // cascade elle-même, sans score ; il est confirmé comme une correction orale.
    const vises = actions
      .filter((a) => ACTIONS_DESTRUCTIVES.has(a.action))
      .flatMap((a) => OUTILS.find((o) => o.nom === a.action)?.noms(a.params ?? {}) ?? []);
    const nonEntendus = nomsNonEntendus(rapproche.texte, vises);
    return nonEntendus.length === 0 ? null : TEXTES_CHAT.nomRapproche(nonEntendus);
  };

  const suivre = (
    commande: string,
    decision: Decision,
    plan: Plan,
    origine: NomEtage | null,
    id: string | null,
    question: string | null = null,
  ): Execution => {
    if (plan.genre === 'refuser') {
      // Les règles refusent « lancer » avec moins de 2 noms par `indisponible` : on donne le message de l'interface.
      const moinsDeDeux =
        plan.code === 'indisponible' &&
        deps.actions.magasin.lire().participants.length < 2 &&
        /\b(?:lanc|tourn)/iu.test(commande);
      repondre(commande, TEXTES_CHAT.refusPlan(moinsDeDeux ? 'moins-de-2-noms' : plan.code));
      majInspection(id, 'non-execute');
      return 'non-execute';
    } else if (plan.genre === 'clarifier') {
      const candidats = [...new Set(plan.candidats)];
      aClarifier = { decision, origine };
      attente = { genre: 'clarifier', candidats };
      repondre(commande, TEXTES_CHAT.clarifier(candidats));
      entreeAttente = id;
      majInspection(id, 'attente-precision');
      return 'attente-precision';
    } else if (plan.confirmation || question !== null) {
      suite = { decision, origine, empreinte: empreinte() };
      attente = {
        genre: 'confirmer',
        recapitulatif: appels(decision).map((a) => TEXTES_CHAT.etape(a.action, a.params)),
      };
      repondre(commande, question ?? TEXTES_CHAT.confirmer);
      entreeAttente = id;
      majInspection(id, 'attente-confirmation');
      return 'attente-confirmation';
    }
    const execution: Execution = executer(commande, plan.etapes) ? 'execute' : 'non-execute';
    majInspection(id, execution);
    return execution;
  };

  const verifierAvis = (): void => {
    // Modèle qui refuse la réflexion (5.11) : un avis par modèle, la commande a été rejouée sans `think`.
    const refuse = modeleSansReflexion(deps.cascade.etages);
    if (refuse !== null && refuse !== avisReflexionPour) {
      avisReflexionPour = refuse;
      avis = TEXTES_CHAT.avisReflexionRefusee(refuse);
      return;
    }
    if (avisDonne) return;
    const texte = avisIndisponibilite(deps.cascade.etages);
    if (texte === null) return;
    avisDonne = true;
    avis = texte;
  };

  /** Commande derrière l'attente en cours (dernier message de l'utilisateur). */
  const derniereCommande = (): string => [...messages].reverse().find((m) => m.auteur === 'moi')?.texte ?? '';

  /**
   * Traite une commande ; `herite` est l'origine de la clarification dont elle est la précision
   * (`undefined` pour une commande tapée ou dictée).
   */
  const traiter = async (
    texte: string,
    origine: OrigineCommande | undefined,
    herite: NomEtage | null | undefined,
  ): Promise<void> => {
    const commande = texte.trim();
    if (commande === '') return;
    if (attente !== null) majInspection(entreeAttente, 'annule');
    if (attente?.genre === 'confirmer') dire('chat', TEXTES_CHAT.confirmationAbandonnee);
    courant?.abort();
    const controle = new AbortController();
    courant = controle;
    oublierAttente();
    dire('moi', commande);
    occupe = true;
    notifier();
    let decision: Decision;
    let resultat: ResultatCascade | null = null;
    const etatEnvoye = etatChat();
    // Commande dictée : prénoms rapprochés de la liste avant la cascade (6.3).
    const rapproche = origine?.transcription === undefined ? null : rapprocher(commande, etatEnvoye.noms);
    const aDecider = rapproche?.texte ?? commande;
    try {
      resultat = await deps.cascade.decider(aDecider, etatEnvoye, controle.signal);
      decision = resultat.decision;
    } catch {
      decision = { action: 'refuser', code: 'incompris' };
    }
    // Remplacée par une commande plus récente, ou panneau fermé : le résultat est ignoré.
    if (courant !== controle || controle.signal.aborted) return;
    courant = null;
    occupe = false;
    verifierAvis();
    // Précision après une clarification venue d'un modèle : la décision reste « modèle » même si les
    // règles résolvent la relance (une chaîne qui a touché un modèle est confirmée comme telle).
    const origineDecision: NomEtage | null =
      herite !== undefined && herite !== 'regles' ? herite : (resultat?.etage ?? null);
    const plan = planifier(decision, deps.actions.magasin.lire(), origineDecision);
    const id =
      resultat === null || deps.inspection === undefined
        ? null
        : deps.inspection.ajouter(
            construireEntree({
              commande,
              etat: etatEnvoye,
              resultat,
              etages: deps.cascade.etages,
              plan,
              execution: 'non-execute',
              seuilDecision: deps.seuilDecision ?? SEUIL_DECISION_DEFAUT,
              ...(origine?.transcription === undefined
                ? {}
                : {
                    transcription: {
                      ...origine.transcription,
                      ...(rapproche === null || rapproche.corrections.length === 0
                        ? {}
                        : { corrections: rapproche.corrections, corrigee: rapproche.texte }),
                    },
                  }),
            }),
          );
    const question = rapproche === null ? null : questionDictee(rapproche, decision, etatEnvoye.noms);
    if (
      question === null &&
      rapproche !== null &&
      plan.genre !== 'refuser' &&
      rapproche.corrections.some((c) => c.methode !== 'exact')
    ) {
      repondre(commande, TEXTES_CHAT.commandeCorrigee(rapproche.texte));
    }
    suivre(commande, decision, plan, origineDecision, id, question);
    notifier();
  };

  const controleur: Controleur = {
    etat: () => ({ messages, occupe, attente, avis }),
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    envoyer: (texte, origine) => traiter(texte, origine, undefined),
    choisir(candidat) {
      if (attente?.genre !== 'clarifier' || aClarifier === null) return;
      const commande = derniereCommande();
      const { decision, origine } = aClarifier;
      const attenteCandidats = attente.candidats;
      const id = entreeAttente;
      oublierAttente();
      // Clarification venue d'un étage (aucun paramètre à corriger) : la commande est reprise avec le nom choisi.
      if (estClarifier(decision)) {
        // Un seul nom possible (homonymes identiques) : le reprendre ne lèverait pas l'ambiguïté.
        if (attenteCandidats.length <= 1) {
          repondre(commande, TEXTES_CHAT.ambigu);
          majInspection(id, 'non-execute');
          notifier();
          return;
        }
        majInspection(id, 'non-execute');
        void traiter(`${commande} ${candidat}`, undefined, origine);
        return;
      }
      const corrigee = substituer(decision, candidat, deps.actions, origine);
      if (corrigee === null) {
        repondre(commande, TEXTES_CHAT.ambigu);
        majInspection(id, 'non-execute');
      } else {
        // L'entrée porte la décision réellement exécutée ; la clarification initiale est gardée à part.
        if (id !== null) deps.inspection?.corriger(id, corrigee.decision, decrirePlan(corrigee.plan));
        suivre(commande, corrigee.decision, corrigee.plan, origine, id);
      }
      notifier();
    },
    confirmer() {
      if (attente?.genre !== 'confirmer' || suite === null) return;
      const { decision, origine, empreinte: avant } = suite;
      const commande = derniereCommande();
      const id = entreeAttente;
      oublierAttente();
      // La carte date : on rejoue le plan sur l'état courant, rien n'est exécuté si l'état a changé.
      const plan = planifier(decision, deps.actions.magasin.lire(), origine);
      if (empreinte() !== avant || plan.genre !== 'etapes') {
        repondre(commande, TEXTES_CHAT.confirmationPerimee);
        majInspection(id, 'perime');
      } else majInspection(id, executer(commande, plan.etapes) ? 'execute' : 'non-execute');
      notifier();
    },
    annuler() {
      if (attente?.genre !== 'confirmer') return;
      const commande = derniereCommande();
      majInspection(entreeAttente, 'annule');
      oublierAttente();
      repondre(commande, TEXTES_CHAT.commandeAnnulee);
      notifier();
    },
    fermer() {
      if (attente !== null) majInspection(entreeAttente, 'annule');
      courant?.abort();
      courant = null;
      occupe = false;
      oublierAttente();
      notifier();
    },
  };
  return controleur;
}

/**
 * Remplace un nom de la décision par le candidat choisi : la première valeur texte dont la
 * substitution donne un plan sans nouvelle clarification ni refus. `null` si aucune (homonymes
 * identiques : un nom ne les distingue pas).
 */
function substituer(
  decision: Decision,
  candidat: string,
  actions: Actions,
  origine: NomEtage | null,
): { readonly decision: Decision; readonly plan: Plan } | null {
  const etapes = estClarifier(decision) ? [] : estEtapes(decision) ? decision.actions : [decision as DecisionAction];
  for (let i = 0; i < etapes.length; i++) {
    const etape = etapes[i];
    if (etape === undefined) continue;
    for (const [cle, valeur] of Object.entries(etape.params ?? {})) {
      if (typeof valeur !== 'string') continue;
      const nouvelles = etapes.map((e, j) => (j === i ? { ...e, params: { ...e.params, [cle]: candidat } } : e));
      const essai: Decision = estEtapes(decision) ? { actions: nouvelles } : (nouvelles[0] as DecisionAction);
      const plan = planifier(essai, actions.magasin.lire(), origine);
      if (plan.genre === 'etapes') return { decision: essai, plan };
    }
  }
  return null;
}
