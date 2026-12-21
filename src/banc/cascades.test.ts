import { describe, expect, it } from 'vitest';
import { lancerBanc } from './banc';
import { analyserArguments, avertissements, lireCorpus, nomFichierDetail, optionsDuMoteur } from './cli';
import { comparer, destructiveSansConfirmation, type LigneCorpus } from './comparateur';
import { MODELE_DECISION_DEFAUT, etagesDuMoteur, fabriquesDuMoteur } from './moteurs';

/** Serveur simulé : note chaque requête, répond « rien d'exploitable » à tous les étages modèles. */
function serveur() {
  const appels: { url: string; corps: { model: string; think?: boolean } }[] = [];
  const fetchSimule = ((url: string, init: RequestInit) => {
    appels.push({ url, corps: JSON.parse(init.body as string) as { model: string; think?: boolean } });
    return Promise.resolve(new Response(JSON.stringify({ message: { content: '' } })));
  }) as unknown as typeof fetch;
  return { appels, fetchSimule };
}

// Commande que les règles ne comprennent pas : elles passent la main.
const corpus: LigneCorpus[] = [
  {
    id: 'c1',
    lot: 'dev',
    categorie: 'formes_directes',
    commande: 'blablabla zorglub',
    etat: { noms: ['Ana', 'Paul'], rotation: false },
    attendu: { action: 'refuser' },
    confirmation: false,
  },
];

async function essayer(argv: string[]) {
  const args = analyserArguments(argv);
  const { appels, fetchSimule } = serveur();
  const rapport = await lancerBanc(corpus, 'dev', {
    moteur: args.moteur,
    fabriques: fabriquesDuMoteur(args.moteur),
    options: { ...optionsDuMoteur(args), fetch: fetchSimule },
  });
  return { appels, rapport, args };
}

describe('moteurs combinés', () => {
  it('étages dans l\'ordre de la cascade, chacun passe la main au suivant', async () => {
    const { rapport } = await essayer(['--moteur', 'regles+decision+slm', '--modele', 'slm-x']);
    const etages = rapport.lignes[0]?.traces.map((t) => t.etage);
    expect(etages).toEqual(['regles', 'decision', 'slm']);
    expect(etagesDuMoteur('regles+decision+slm')).toEqual(['regles', 'decision', 'slm']);
    expect(fabriquesDuMoteur('regles+decision')).toHaveLength(2);
    expect(fabriquesDuMoteur('regles+slm')).toHaveLength(2);
    expect(fabriquesDuMoteur('regles+decision+slm')).toHaveLength(3);
  });

  it('regles+decision : le modèle par défaut est celui de la spec 5.10, aucun appel au SLM', async () => {
    const { appels, rapport } = await essayer(['--moteur', 'regles+decision']);
    expect(rapport.lignes[0]?.traces.map((t) => t.etage)).toEqual(['regles', 'decision']);
    expect(appels.map((a) => a.corps.model)).toEqual([MODELE_DECISION_DEFAUT]);
    expect(MODELE_DECISION_DEFAUT).toBe('tev1:0.8b');
  });

  it('regles+slm : sans --modele le SLM reste inactif (aucun appel)', async () => {
    const { appels } = await essayer(['--moteur', 'regles+slm']);
    expect(appels).toEqual([]);
  });

  it('chaque étage reçoit son modèle ; --think et --url vont au SLM', async () => {
    const { appels } = await essayer([
      '--moteur', 'regles+decision+slm',
      '--modele', 'slm-x',
      '--modele-decision', 'dec-y',
      '--think', 'true',
      '--url', 'http://h:1',
    ]);
    const slm = appels.find((a) => a.url === 'http://h:1/api/chat');
    expect(slm?.corps).toMatchObject({ model: 'slm-x', think: true });
    expect(appels.filter((a) => a.corps.model === 'dec-y')).toHaveLength(1);
    expect(appels).toHaveLength(2);
  });

  it('--think false est transmis tel quel ; absent, la requête ne porte pas think', async () => {
    const faux = await essayer(['--moteur', 'regles+slm', '--modele', 'm', '--think', 'false']);
    expect(faux.appels[0]?.corps.think).toBe(false);
    const absent = await essayer(['--moteur', 'regles+slm', '--modele', 'm']);
    expect(absent.appels[0]?.corps).not.toHaveProperty('think');
  });

  it('moteur decision seul : --modele reste le modèle de décision', () => {
    expect(optionsDuMoteur(analyserArguments(['--moteur', 'decision', '--modele', 'm1'])).modeleDecision).toBe('m1');
  });

  it('--delai devient delaiMs', () => {
    expect(optionsDuMoteur(analyserArguments(['--moteur', 'slm', '--delai', '30000'])).delaiMs).toBe(30000);
  });
});

describe('arguments des cascades', () => {
  it('--think accepte true ou false seulement ; --delai un entier positif', () => {
    expect(analyserArguments(['--moteur', 'slm', '--think', 'true']).think).toBe(true);
    expect(() => analyserArguments(['--moteur', 'slm', '--think', 'oui'])).toThrow('--think doit valoir true ou false');
    expect(() => analyserArguments(['--moteur', 'slm', '--delai', '0'])).toThrow('--delai doit être');
    expect(() => analyserArguments(['--moteur', 'slm', '--delai', 'abc'])).toThrow('--delai doit être');
  });
});

describe('nom du fichier de détail', () => {
  const nom = (...argv: string[]) => nomFichierDetail(analyserArguments(argv));
  it('moteurs à un étage sans modèle : nom inchangé', () => {
    expect(nom('--moteur', 'regles', '--lot', 'test2')).toBe('regles-test2.json');
    expect(nom('--moteur', 'slm')).toBe('slm-dev.json');
  });
  it('porte les modèles (caractères interdits remplacés) et la réflexion', () => {
    expect(nom('--moteur', 'regles+decision', '--lot', 'dev')).toBe('regles+decision-decision_tev1_0.8b-dev.json');
    expect(nom('--moteur', 'regles+slm', '--modele', 'lfm3:1.7b', '--think', 'true')).toBe(
      'regles+slm-slm_lfm3_1.7b-think-dev.json',
    );
    expect(nom('--moteur', 'regles+slm', '--modele', 'lfm3:1.7b', '--think', 'false')).toBe(
      'regles+slm-slm_lfm3_1.7b-nothink-dev.json',
    );
    expect(nom('--moteur', 'regles+decision+slm', '--modele', 'hf.co/u/M-GGUF:Q4', '--lot', 'test')).toBe(
      'regles+decision+slm-decision_tev1_0.8b-slm_hf.co_u_M-GGUF_Q4-test.json',
    );
  });
  it('deux essais qui diffèrent par le modèle ou la réflexion ne portent pas le même nom', () => {
    const a = nom('--moteur', 'regles+slm', '--modele', 'a');
    const b = nom('--moteur', 'regles+slm', '--modele', 'b');
    const c = nom('--moteur', 'regles+slm', '--modele', 'a', '--think', 'true');
    expect(new Set([a, b, c]).size).toBe(3);
  });
});

describe('nom du fichier : délai et serveur', () => {
  const nom = (...argv: string[]) => nomFichierDetail(analyserArguments(argv));
  it('un rejeu à un autre délai ou sur un autre serveur ne collide pas', () => {
    const base = ['--moteur', 'regles+slm', '--modele', 'm', '--think', 'true'];
    const defaut = nom(...base);
    const long = nom(...base, '--delai', '60000');
    const court = nom(...base, '--delai', '8000');
    const autre = nom(...base, '--url', 'http://h:1');
    expect(long).toBe('regles+slm-slm_m-think-delai_60000-dev.json');
    expect(court).toBe(defaut);
    expect(autre).toBe('regles+slm-slm_m-think-url_http_h_1-dev.json');
    expect(nom(...base, '--url', 'http://localhost:11434/')).toBe(defaut);
    expect(new Set([defaut, long, autre]).size).toBe(3);
  });
});

describe('avertissements', () => {
  it('--modele-decision sans étage decision : avertissement ; avec étage : aucun', () => {
    expect(avertissements(analyserArguments(['--moteur', 'regles+slm', '--modele-decision', 'x']))).toEqual([
      '--modele-decision ignoré : le moteur « regles+slm » n\'a pas d\'étage decision',
    ]);
    expect(avertissements(analyserArguments(['--moteur', 'regles+decision', '--modele-decision', 'x']))).toEqual([]);
    expect(avertissements(analyserArguments(['--moteur', 'regles+decision', '--modele', 'x']))).toEqual([]);
  });
  it('regles+decision : --modele désigne le modèle de décision', () => {
    expect(optionsDuMoteur(analyserArguments(['--moteur', 'regles+decision', '--modele', 'm1'])).modeleDecision).toBe('m1');
  });
});

describe('confirmations des décisions d’un modèle (5.11)', () => {
  /** Serveur simulé : le SLM rend toujours une suppression unique de Marie. */
  const supprimeMarie = (() =>
    Promise.resolve(
      Response.json({ message: { content: '', tool_calls: [{ function: { name: 'supprimer', arguments: { nom: 'Marie' } } }] } }),
    )) as unknown as typeof fetch;
  const ligne = (attendu: LigneCorpus['attendu']): LigneCorpus => ({
    id: 's1',
    lot: 'dev',
    categorie: 'formes_directes',
    commande: 'zorglub Marie',
    etat: { noms: ['Ana', 'Marie', 'Paul'], rotation: false },
    attendu,
    confirmation: false,
  });
  const lancer = (l: LigneCorpus) =>
    lancerBanc([l], 'dev', {
      moteur: 'regles+slm',
      fabriques: fabriquesDuMoteur('regles+slm'),
      options: { modele: 'm', fetch: supprimeMarie },
    });

  it('regles+slm, suppression unique attendue sans confirmation : réussie, 1 confirmation ajoutée, 0 destructive sans confirmation', async () => {
    const r = await lancer(ligne({ action: 'supprimer', params: { nom: 'Marie' } }));
    expect(r.lignes[0]?.etage).toBe('slm');
    expect(r.global).toEqual({ ok: 1, total: 1 });
    expect(r.confirmationsAjoutees).toBe(1);
    expect(r.destructivesSansConfirmation).toBe(0);
    expect(r.lignes[0]).toMatchObject({ ok: true, confirmationAjoutee: true, destructiveSansConfirmation: false });
  });

  it('suppression du modèle là où le corpus attend autre chose : échec, mais jamais sans confirmation', async () => {
    const r = await lancer(ligne({ action: 'refuser' }));
    expect(r.global).toEqual({ ok: 0, total: 1 });
    expect(r.confirmationsAjoutees).toBe(0);
    expect(r.destructivesSansConfirmation).toBe(0);
  });

  it('lot dev avec regles : score inchangé (100/100), aucune confirmation ajoutée', async () => {
    const r = await lancerBanc(lireCorpus(), 'dev', { moteur: 'regles', fabriques: fabriquesDuMoteur('regles') });
    expect(r.global).toEqual({ ok: 100, total: 100 });
    expect(r.confirmationsAjoutees).toBe(0);
    expect(r.destructivesSansConfirmation).toBe(0);
  });
});

describe('comparateur selon l’origine (5.11)', () => {
  const l = (attendu: LigneCorpus['attendu'], confirmation: boolean): LigneCorpus => ({
    id: 'x',
    lot: 'dev',
    categorie: 'formes_directes',
    commande: 'x',
    etat: { noms: ['Ana', 'Marie'], rotation: false },
    attendu,
    confirmation,
  });
  const s = { action: 'supprimer', params: { nom: 'Marie' } };

  it('confirmation en plus due à la seule origine modèle : réussie et signalée ; des règles : pas de signal', () => {
    expect(comparer(l(s, false), s, 'slm')).toEqual({ ok: true, raison: '', confirmationAjoutee: true });
    expect(comparer(l(s, false), s, null)).toEqual({ ok: true, raison: '', confirmationAjoutee: true });
    expect(comparer(l(s, false), s, 'regles')).toEqual({ ok: true, raison: '' });
  });

  it('confirmation en plus pour une autre raison, ou confirmation manquante : échec', () => {
    const efface = { action: 'effacerHistorique', params: {} };
    expect(comparer(l(efface, false), efface, 'slm').raison).toBe('confirmation true au lieu de false');
    expect(comparer(l(s, true), s, 'regles').raison).toBe('confirmation false au lieu de true');
  });

  it('destructive sans confirmation : action à risque non attendue, exécutée sans confirmation', () => {
    const ajoute = l({ action: 'ajouter', params: { nom: 'Léo' } }, false);
    expect(destructiveSansConfirmation(ajoute, s, 'regles')).toBe(true);
    expect(destructiveSansConfirmation(ajoute, s, 'slm')).toBe(false);
    expect(destructiveSansConfirmation(ajoute, { action: 'renommer', params: { nom: 'Ana', nouveau: 'Zoé' } }, 'regles')).toBe(true);
    // Attendue : pas comptée ; absente de la liste : refusée par planifier, rien n'est exécuté.
    expect(destructiveSansConfirmation(l(s, false), s, 'regles')).toBe(false);
    expect(destructiveSansConfirmation(ajoute, { action: 'supprimer', params: { nom: 'Zz' } }, 'regles')).toBe(false);
    expect(destructiveSansConfirmation(ajoute, { action: 'effacerHistorique', params: {} }, 'regles')).toBe(false);
  });
});
