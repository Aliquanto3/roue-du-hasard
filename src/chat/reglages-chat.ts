/**
 * Réglages du chat (modèles SLM et décision, réflexion du SLM), mémorisés en `localStorage`.
 * Modèles vides par défaut (règles seules) ; réflexion active par défaut (5.11).
 */
import type { OptionsEtages } from './types';

export interface ReglagesChat {
  readonly modeleSlm: string;
  readonly modeleDecision: string;
  /** Envoie `think` au SLM ; sans effet tant qu'aucun modèle SLM n'est donné. */
  readonly reflexion: boolean;
}

export const CLE_REGLAGES_CHAT = 'roue-du-hasard:chat:reglages';
export const REGLAGES_VIDES: ReglagesChat = {
  modeleSlm: '',
  modeleDecision: '',
  reflexion: true,
};

type Stockage = Pick<Storage, 'getItem' | 'setItem'>;

/** `acces` peut lever (stockage bloqué, `file://`) : on retombe alors sur les réglages vides. */
export function lireReglages(acces: () => Stockage): ReglagesChat {
  try {
    const brut = acces().getItem(CLE_REGLAGES_CHAT);
    if (brut === null) return REGLAGES_VIDES;
    const v: unknown = JSON.parse(brut);
    if (typeof v !== 'object' || v === null) return REGLAGES_VIDES;
    const { modeleSlm, modeleDecision, reflexion } = v as Record<string, unknown>;
    return {
      modeleSlm: typeof modeleSlm === 'string' ? modeleSlm.trim() : '',
      modeleDecision: typeof modeleDecision === 'string' ? modeleDecision.trim() : '',
      // Réglage enregistré avant 5.11 (clé absente) ou invalide : la réflexion reste active.
      reflexion: typeof reflexion === 'boolean' ? reflexion : true,
    };
  } catch {
    return REGLAGES_VIDES;
  }
}

/** Rend `true` si l'écriture a réussi. */
export function ecrireReglages(acces: () => Stockage, reglages: ReglagesChat): boolean {
  try {
    acces().setItem(CLE_REGLAGES_CHAT, JSON.stringify(reglages));
    return true;
  } catch {
    return false;
  }
}

type Modifiable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Reporte les réglages dans les options des étages, en place (la cascade les lit à chaque commande).
 * Un modèle vide laisse son étage inactif ; `think` n'est envoyé que si un modèle SLM est donné.
 */
export function appliquerReglages(options: Modifiable<OptionsEtages>, r: ReglagesChat): void {
  if (r.modeleSlm === '') {
    delete options.modele;
    delete options.think;
  } else {
    options.modele = r.modeleSlm;
    options.think = r.reflexion;
  }
  if (r.modeleDecision === '') delete options.modeleDecision;
  else options.modeleDecision = r.modeleDecision;
}
