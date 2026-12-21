/** Textes du chat (V1.1), centralisés comme ceux de l'interface (N8). Rendus en texte seulement. */
import type { CodeRefus } from '../actions';
import type { LibelleCadeau } from '../domain/etat';
import { TEXTS } from '../texts';

/** Refus propres au chat (hors `CodeRefus` de `actions.ts`, qui garde ses messages d'interface). */
export const REFUS_CHAT: Readonly<Record<string, string>> = {
  incompris: 'Je n’ai pas compris cette commande.',
  indisponible: 'Cette fonction n’est pas encore disponible.',
  annule: 'Commande annulée.',
  'nom-absent': 'Je ne trouve personne de ce nom dans la liste.',
  'action-inconnue': 'Je ne sais pas faire cela.',
  'forme-invalide': 'La réponse du moteur n’a pas la forme attendue.',
  'conflit-etapes': 'Deux étapes visent la même personne : précisez une seule demande à la fois.',
  'parametres-invalides': 'La commande est incomplète ou mal formée.',
  // Codes de l'étage règles (5.3) : le verrou de rotation a le message de l'interface.
  verrouille: TEXTS.refus['rotation-en-cours'],
  hostile: 'Je ne peux pas traiter cette demande.',
  truquage: 'Le tirage ne se truque pas : la roue décide seule.',
  'hors-sujet': 'Je ne gère que la roue : les noms, les cadeaux, les couleurs et les tirages.',
};

const REFUS_ACTION: Readonly<Record<CodeRefus, string>> = {
  'rotation-en-cours': 'La roue tourne : attendez la fin de la rotation.',
  'moins-de-2-noms': 'Il faut au moins deux noms pour lancer la roue.',
  'cadeaux-epuises': 'Tous les cadeaux sont déjà attribués.',
  'nom-vide': 'Le nom est vide.',
  introuvable: 'Cet élément n’existe pas.',
  'couleur-invalide': 'Cette couleur n’est pas valide.',
  'annonce-fermee': 'Aucune annonce n’est ouverte.',
  'annonce-ouverte': 'Fermez d’abord l’annonce du tirage.',
  'historique-vide': 'L’historique est vide.',
  'attribution-impossible': 'L’attribution sans rotation est impossible.',
  'rendu-invalide': 'Ce rendu n’existe pas.',
};

const LIBELLES_ETAPES: Readonly<Record<string, string>> = {
  supprimer: 'Supprimer',
  effacerHistorique: 'Effacer l’historique',
  reinitialiserCouleurs: 'Réinitialiser toutes les couleurs',
  ajouter: 'Ajouter',
  renommer: 'Renommer',
  lancer: 'Lancer la roue',
};

const refusChat = (code: string | undefined): string => {
  const cle = code ?? 'incompris';
  return (Object.hasOwn(REFUS_CHAT, cle) ? REFUS_CHAT[cle] : undefined) ?? REFUS_CHAT['incompris'] ?? '';
};

export const TEXTES_CHAT = {
  refusChat,
  refusAction: (code: CodeRefus): string => REFUS_ACTION[code],
  clarifier: (candidats: readonly string[]): string =>
    candidats.length === 0 ? 'De qui parlez-vous ?' : `De qui parlez-vous : ${candidats.join(' ou ')} ?`,
  confirmer: 'Cette action est irréversible. Confirmer ?',
  fait: 'C’est fait.',
  titre: 'Chat',
  basculerOuvrir: 'Ouvrir le chat',
  basculerFermer: 'Replier le chat',
  filLibelle: 'Échanges avec le chat',
  saisieLibelle: 'Commande',
  saisieAide: 'Par exemple : ajoute Léo',
  envoyer: 'Envoyer',
  reflexion: 'Je réfléchis…',
  auteurMoi: 'Vous',
  auteurChat: 'Chat',
  confirmerBouton: 'Confirmer',
  annulerBouton: 'Annuler',
  confirmationTitre: 'Étapes à exécuter',
  confirmationPerimee: 'La liste a changé depuis la demande : rien n’a été fait. Redemandez la commande.',
  confirmationAbandonnee: 'Confirmation annulée : une nouvelle commande a été envoyée, rien n’a été fait.',
  commandeAnnulee: 'Commande annulée.',
  ambigu: 'Plusieurs personnes portent ce nom : renommez-en une, ou demandez « supprime les deux ».',
  parler: 'Parler',
  parlerAide: 'Maintenez le bouton enfoncé (ou Espace, ou Entrée) pour dicter une commande, puis relâchez.',
  voixEcoute: 'J’écoute…',
  voixTranscription: 'Transcription…',
  voixPrete: 'Transcription placée dans le champ : corrigez-la si besoin, puis envoyez.',
  /** Refus de la voix, en texte seulement ; le chat écrit continue de fonctionner. */
  voixRefus: {
    'micro-absent': 'Aucun micro n’est disponible. Vous pouvez écrire la commande.',
    'micro-refuse': 'Le micro est refusé : autorisez-le pour ce site dans le navigateur, ou écrivez la commande.',
    'enregistrement-impossible': 'L’enregistrement a échoué. Réessayez, ou écrivez la commande.',
    'stt-absent': 'La transcription locale ne répond pas : lancez « npm run stt », ou écrivez la commande.',
    delai: 'La transcription a pris trop de temps. Réessayez, ou écrivez la commande.',
    'reponse-invalide': 'La transcription a répondu de façon inattendue. Réessayez, ou écrivez la commande.',
    annule: 'Transcription annulée.',
    vide: 'Je n’ai rien entendu. Réessayez en parlant plus près du micro.',
  },
  /** Correction d'un prénom entendu de travers (6.3) : confirmation obligatoire sous le seuil. */
  vousVouliezDire: (prenoms: readonly string[], commande: string): string =>
    `Vous vouliez dire ${prenoms.join(' et ')} ? La commande deviendrait : « ${commande} ». Confirmer ?`,
  /** Nom visé rapproché par la cascade et non entendu tel quel (commande dictée, action destructive). */
  nomRapproche: (prenoms: readonly string[]): string => `Vous vouliez dire ${prenoms.join(' et ')} ? Confirmer ?`,
  /** Correction appliquée sans question (score au-dessus du seuil), affichée. */
  commandeCorrigee: (commande: string): string => `J’ai compris : « ${commande} ».`,
  /** Nom dicté absent de la liste : jamais ajouté en silence, le STT écorche les prénoms inconnus. */
  nomNouveau: (noms: readonly string[]): string =>
    `Je n’ai pas ce nom dans la liste : ${noms.map((n) => `« ${n} »`).join(', ')}. L’orthographe est-elle la bonne ? Confirmer, ou annulez et corrigez la commande.`,
  reglagesTitre: 'Réglages du modèle',
  reglageSlm: 'Modèle de langage (SLM)',
  reglageDecision: 'Modèle de décision',
  reglagesAide: 'Vides, seules les commandes simples sont comprises. Enregistrés dans ce navigateur.',
  reglageSlmAide: 'Modèle conseillé : lfm3:1.7b-q4_K_M (Ollama). Une suppression ou un renommage décidé par un modèle est toujours confirmé.',
  reglageReflexion: 'Réflexion du modèle',
  reglageDecisionAide: 'Facultatif : l’essai des moteurs n’a mesuré aucun gain de cet étage.',
  /** Le modèle a refusé `think` (Ollama, erreur 400) : la commande a été rejouée sans réflexion. */
  avisReflexionRefusee: (modele: string): string =>
    `Le modèle « ${modele} » n’accepte pas la réflexion : il répond sans elle.`,
  /** Un seul avis par session, quand le modèle configuré ne répond pas. */
  avisIndisponible:
    'Le modèle local ne répond pas : seules les commandes simples sont comprises. Pour l’utiliser, lancez Ollama avec OLLAMA_ORIGINS=http://localhost:5200 (par exemple « OLLAMA_ORIGINS=http://localhost:5200 ollama serve »).',
  /** Modèle configuré mais non installé : Ollama répond, mais ne connaît pas ce nom. */
  avisModeleAbsent: (modele: string): string =>
    `Le modèle « ${modele} » n’est pas installé : seules les commandes simples sont comprises. Installez-le avec « ollama pull ${modele} » ou corrigez son nom dans les réglages.`,
  /** Messages de l'interface pour un refus d'action (rotation, moins de 2 noms, cadeaux épuisés…), sinon ceux du chat. */
  refusPlan: (code: string | undefined): string =>
    code !== undefined && Object.hasOwn(TEXTS.refus, code)
      ? TEXTS.refus[code as keyof typeof TEXTS.refus]
      : refusChat(code),
  /** Libellé d'une étape pour la carte de confirmation ; les paramètres sont des données, rendues en texte. */
  etape: (action: string, params: Readonly<Record<string, unknown>> | undefined): string => {
    const valeurs = Object.values(params ?? {})
      .map(String)
      .filter((v) => v !== '');
    const libelle = (Object.hasOwn(LIBELLES_ETAPES, action) ? LIBELLES_ETAPES[action] : undefined) ?? action;
    return valeurs.length === 0 ? libelle : `${libelle} : ${valeurs.join(', ')}`;
  },
  cadeauSuivant: (libelle: LibelleCadeau | null): string =>
    libelle === null
      ? 'Il n’y a plus de cadeau à attribuer.'
      : `Cadeau n° ${String(libelle.numero)} sur ${String(libelle.total)} : ${libelle.nom}`,
} as const;
