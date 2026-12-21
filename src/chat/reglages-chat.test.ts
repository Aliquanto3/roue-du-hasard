// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { appliquerReglages, CLE_REGLAGES_CHAT, ecrireReglages, lireReglages, REGLAGES_VIDES } from './reglages-chat';
import type { OptionsEtages } from './types';

function stockage(): { acces: () => Storage; donnees: Map<string, string> } {
  const donnees = new Map<string, string>();
  const s = {
    getItem: (k: string) => donnees.get(k) ?? null,
    setItem: (k: string, v: string) => {
      donnees.set(k, v);
    },
  } as unknown as Storage;
  return { acces: () => s, donnees };
}

describe('réglages du chat', () => {
  it('modèles vides et réflexion active par défaut', () => {
    expect(lireReglages(stockage().acces)).toEqual({ modeleSlm: '', modeleDecision: '', reflexion: true });
    expect(REGLAGES_VIDES).toEqual({ modeleSlm: '', modeleDecision: '', reflexion: true });
  });

  it('écrit puis relit les deux modèles et la réflexion', () => {
    const s = stockage();
    expect(ecrireReglages(s.acces, { modeleSlm: 'qwen3:4b', modeleDecision: 'gemma3', reflexion: false })).toBe(true);
    expect(lireReglages(s.acces)).toEqual({ modeleSlm: 'qwen3:4b', modeleDecision: 'gemma3', reflexion: false });
  });

  it('réglage enregistré avant 5.11 (sans reflexion) ou reflexion invalide : la réflexion est active', () => {
    const s = stockage();
    s.donnees.set(CLE_REGLAGES_CHAT, '{"modeleSlm":"lfm3:1.7b","modeleDecision":""}');
    expect(lireReglages(s.acces)).toEqual({ modeleSlm: 'lfm3:1.7b', modeleDecision: '', reflexion: true });
    s.donnees.set(CLE_REGLAGES_CHAT, '{"modeleSlm":"m","reflexion":"non"}');
    expect(lireReglages(s.acces).reflexion).toBe(true);
    s.donnees.set(CLE_REGLAGES_CHAT, '{"modeleSlm":"m","reflexion":0}');
    expect(lireReglages(s.acces).reflexion).toBe(true);
  });

  it('tolère un stockage qui lève ou un contenu invalide', () => {
    const leve = (): Storage => {
      throw new Error('bloqué');
    };
    expect(lireReglages(leve)).toBe(REGLAGES_VIDES);
    expect(ecrireReglages(leve, REGLAGES_VIDES)).toBe(false);
    const s = stockage();
    s.donnees.set(CLE_REGLAGES_CHAT, '{pas du json');
    expect(lireReglages(s.acces)).toBe(REGLAGES_VIDES);
    s.donnees.set(CLE_REGLAGES_CHAT, '{"modeleSlm":42,"modeleDecision":" x "}');
    expect(lireReglages(s.acces)).toEqual({ modeleSlm: '', modeleDecision: 'x', reflexion: true });
    s.donnees.set(CLE_REGLAGES_CHAT, 'null');
    expect(lireReglages(s.acces)).toBe(REGLAGES_VIDES);
  });
});

describe('appliquerReglages', () => {
  it('modèle SLM donné : think suit la réflexion', () => {
    const o: { -readonly [K in keyof OptionsEtages]: OptionsEtages[K] } = {};
    appliquerReglages(o, { modeleSlm: 'lfm3:1.7b-q4_K_M', modeleDecision: '', reflexion: true });
    expect(o).toEqual({ modele: 'lfm3:1.7b-q4_K_M', think: true });
    appliquerReglages(o, { modeleSlm: 'lfm3:1.7b-q4_K_M', modeleDecision: 'tev1:0.8b', reflexion: false });
    expect(o).toEqual({ modele: 'lfm3:1.7b-q4_K_M', think: false, modeleDecision: 'tev1:0.8b' });
  });

  it('sans modèle SLM : ni modèle ni think ; les autres options sont gardées', () => {
    const o: { -readonly [K in keyof OptionsEtages]: OptionsEtages[K] } = { modele: 'm', think: true, modeleDecision: 'd', delaiMs: 8000 };
    appliquerReglages(o, REGLAGES_VIDES);
    expect(o).toEqual({ delaiMs: 8000 });
  });
});
