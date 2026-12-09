import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, avancerJusqua, avancerJusquAuProchainMatch, jourDe, messagesPour, nbNonLus, type EtatJeu, type MessageBoite } from '../src/index';
import { ajouterMessage } from '../src/boite';
import { blesser } from '../src/joueurs/blessures';
import { deposerOffre } from '../src/marche/offres';
import { rng } from '../src/rng';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
});

const parNote = (etat: EtatJeu) => etat.clubs[PSG].effectif.map((id) => etat.joueurs[id]).sort((a, b) => b.note - a.note);

/** Compo manuelle sans le joueur donné : il ne joue pas. */
function composerSans(etat: EtatJeu, id: string): void {
  const ids = parNote(etat).filter((j) => j.id !== id && !j.blessure).map((j) => j.id);
  appliquerCommande(etat, M, { type: 'compo', titulaires: ids.slice(0, 11), remplacants: ids.slice(11, 18) });
}

function messageTest(etat: EtatJeu, joueur: string, reponses: { id: string; texte: string }[]): MessageBoite {
  return ajouterMessage(etat, { manager: M, categorie: 'joueur', expediteur: 'X', joueur, sujet: 's', corps: 'c', reponses });
}

describe('boîte mail', () => {
  it("contient l'objectif de la direction au départ", () => {
    const msgs = messagesPour(base, M);
    expect(msgs.some((m) => m.categorie === 'direction' && m.sujet.includes('Objectif'))).toBe(true);
    expect(nbNonLus(base, M)).toBeGreaterThan(0);
  });

  it('lireMessage et toutLire marquent les messages comme lus', () => {
    const etat = cloner(base);
    const [premier] = messagesPour(etat, M);
    expect(appliquerCommande(etat, M, { type: 'lireMessage', message: premier.id }).ok).toBe(true);
    expect(premier.lu).toBe(true);
    expect(appliquerCommande(etat, M, { type: 'lireMessage', message: 'inconnu' }).ok).toBe(false);
    ajouterMessage(etat, { manager: M, categorie: 'direction', expediteur: 'D', sujet: 'a', corps: 'b' });
    expect(nbNonLus(etat, M)).toBe(1);
    appliquerCommande(etat, M, { type: 'toutLire' });
    expect(nbNonLus(etat, M)).toBe(0);
  });

  it('les réponses changent le moral, une seule fois', () => {
    const etat = cloner(base);
    const j = parNote(etat)[12];
    const REP = [{ id: 'bravo', texte: 'Bravo' }, { id: 'concentre', texte: 'Reste concentré' }, { id: 'nonprolong', texte: 'Non' }];
    const m = messageTest(etat, j.id, REP);
    j.moral = 50;
    expect(appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'bravo' }).ok).toBe(true);
    expect(j.moral).toBe(54);
    expect(m.reponseChoisie).toBe('bravo');
    expect(appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'concentre' }).ok).toBe(false);
    expect(j.moral).toBe(54);
    const m2 = messageTest(etat, j.id, REP);
    expect(appliquerCommande(etat, M, { type: 'repondreMessage', message: m2.id, reponse: 'nonprolong' }).ok).toBe(true);
    expect(j.moral).toBe(44);
    expect(appliquerCommande(etat, M, { type: 'repondreMessage', message: m2.id, reponse: 'nimporte' }).ok).toBe(false);
  });

  it('« liste des transferts » met le joueur en vente et fait baisser son moral', () => {
    const etat = cloner(base);
    const j = parNote(etat)[12];
    j.moral = 60;
    const m = messageTest(etat, j.id, [{ id: 'vente', texte: 'Liste' }, { id: 'entrainement', texte: 'Entraîne-toi' }]);
    appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'vente' });
    expect(j.moral).toBe(48);
    expect(j.enVente).toBe(true);
    expect(j.prixVente).toBe(Math.round(j.valeur));
  });

  it('une promesse non tenue sur 3 matchs entraîne un rappel et −15 de moral', () => {
    const etat = cloner(base);
    const j = parNote(etat)[12];
    const m = messageTest(etat, j.id, [{ id: 'chance', texte: 'Ta chance' }]);
    j.moral = 60;
    appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'chance' });
    expect(j.moral).toBe(68);
    expect(m.suite?.type).toBe('promesse-temps');
    composerSans(etat, j.id);
    let rappel: MessageBoite | undefined;
    for (let i = 0; i < 3 && !rappel; i++) {
      const avant = j.moral;
      avancerJusquAuProchainMatch(etat, PSG);
      rappel = messagesPour(etat, M).find((x) => x.sujet.startsWith("Tu m'avais promis"));
      if (i < 2) expect(rappel).toBeUndefined();
      else expect(j.moral).toBeLessThan(avant - 10);
    }
    expect(rappel?.joueur).toBe(j.id);
    expect(m.suite).toBeUndefined();
  });

  it("une promesse tenue n'entraîne pas de rappel", () => {
    const etat = cloner(base);
    const j = parNote(etat)[0];
    const m = messageTest(etat, j.id, [{ id: 'chance', texte: 'Ta chance' }]);
    appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'chance' });
    avancerJusquAuProchainMatch(etat, PSG);
    expect(m.suite).toBeUndefined();
    expect(messagesPour(etat, M).some((x) => x.sujet.startsWith("Tu m'avais promis"))).toBe(false);
  });

  it('un joueur laissé sur le banc réclame du temps de jeu, sans doublon sous 40 jours', () => {
    const etat = cloner(base);
    const j = parNote(etat)[12];
    composerSans(etat, j.id);
    for (let i = 0; i < 25; i++) {
      j.tempsJeu = 0; j.moisBanc = 2; j.moral = 40;
      avancerJusquAuProchainMatch(etat, PSG);
    }
    const demandes = messagesPour(etat, M).filter((m) => m.cle === `temps:${j.id}`).reverse();
    expect(demandes.length).toBeGreaterThan(0);
    expect(demandes[0].reponses?.map((r) => r.id)).toEqual(['titulariser', 'chance', 'entrainement', 'vente']);
    for (let i = 1; i < demandes.length; i++) expect(demandes[i].jour - demandes[i - 1].jour).toBeGreaterThanOrEqual(40);
  });

  it("l'état est déterministe et les identifiants sont uniques", () => {
    const a = cloner(base), b = cloner(base);
    const j = parNote(a)[12];
    for (const e of [a, b]) {
      composerSans(e, j.id);
      avancerJusqua(e, 40);
    }
    expect(JSON.stringify(a.boite)).toBe(JSON.stringify(b.boite));
    const ids = a.boite.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('prévient des contrats qui se terminent en juin (1er janvier et 1er avril)', () => {
    const etat = cloner(base);
    const finissants = etat.clubs[PSG].effectif.map((id) => etat.joueurs[id]).filter((j) => j.contrat?.fin === etat.saison && !j.pret);
    expect(finissants.length).toBeGreaterThan(0);
    avancerJusqua(etat, jourDe(2026, 1, 1) + 1);
    // un seul récapitulatif en début de saison, puis un message par joueur
    expect(messagesPour(etat, M).filter((m) => m.cle === `fins:${etat.saison}`).length).toBe(1);
    const contrats = messagesPour(etat, M).filter((m) => m.categorie === 'contrat' && m.joueur);
    expect(contrats.length).toBeGreaterThan(0);
    expect(contrats.every((m) => m.lien === `joueur/${m.joueur}` && m.reponses?.length === 2)).toBe(true);
    const concernes = new Set(contrats.map((m) => m.joueur));
    expect(concernes.size).toBe(contrats.length); // pas de doublon en janvier
    for (const id of concernes) expect(etat.joueurs[id!].contrat?.fin === etat.saison || etat.joueurs[id!].clubId !== PSG).toBe(true);
    avancerJusqua(etat, jourDe(2026, 4, 1) + 1);
    expect(messagesPour(etat, M).filter((m) => m.categorie === 'contrat' && m.joueur).length).toBeGreaterThan(contrats.length);
  });

  it("des joueurs proposent de rejoindre le club pendant le mercato", () => {
    const etat = cloner(base);
    avancerJusqua(etat, 60);
    const recrut = messagesPour(etat, M).filter((m) => m.categorie === 'recrutement');
    expect(recrut.length).toBeGreaterThan(0);
    for (const m of recrut) {
      expect(m.expediteur.startsWith('Agent de')).toBe(true);
      expect(m.lien).toBe(`joueur/${m.joueur}`);
      expect(etat.joueurs[m.joueur!].clubId).not.toBe(PSG);
    }
  });

  it("une offre reçue pour un joueur du club crée un message « transfert »", () => {
    const etat = cloner(base);
    const j = parNote(etat)[3];
    etat.clubs['olympique-de-marseille'].finances.solde = 1e10;
    const o = deposerOffre(etat, 'olympique-de-marseille', { joueur: j.id, type: 'transfert', montant: j.valeur, salaire: 1e6, duree: 3 });
    expect(o).not.toBeTypeOf('string');
    const m = messagesPour(etat, M).find((x) => x.categorie === 'transfert');
    expect(m?.lien).toBe('mercato/recues');
    expect(m?.joueur).toBe(j.id);
    expect(m?.reponses).toBeUndefined();
  });

  it('une blessure envoie un message du staff médical', () => {
    const etat = cloner(base);
    const j = parNote(etat)[0];
    blesser(etat, j, rng(etat.graine, 'test-blessure'), 'entrainement');
    const m = messagesPour(etat, M).find((x) => x.categorie === 'medical');
    expect(m?.expediteur).toBe('Staff médical');
    expect(m?.joueur).toBe(j.id);
    expect(m?.corps).toContain(j.blessure!.libelle);
  });

  it('la direction alerte quand la confiance est basse, au plus une fois par mois', () => {
    const etat = cloner(base);
    etat.managers[M].confiance = 20;
    avancerJusqua(etat, jourDe(2025, 9, 20));
    const alertes = messagesPour(etat, M).filter((m) => m.cle === 'confiance');
    expect(alertes.length).toBeGreaterThan(0);
    expect(alertes.length).toBeLessThanOrEqual(3);
    const jours = alertes.map((m) => m.jour).reverse();
    for (let i = 1; i < jours.length; i++) expect(jours[i] - jours[i - 1]).toBeGreaterThanOrEqual(28);
  });

  it('garde au plus 150 messages par manager', () => {
    const etat = cloner(base);
    for (let i = 0; i < 200; i++) ajouterMessage(etat, { manager: M, categorie: 'direction', expediteur: 'D', sujet: `s${i}`, corps: 'c' });
    expect(messagesPour(etat, M).length).toBe(201); // objectif + 200 ; aucun message lu : rien n'est supprimé
    appliquerCommande(etat, M, { type: 'toutLire' });
    ajouterMessage(etat, { manager: M, categorie: 'direction', expediteur: 'D', sujet: 'dernier', corps: 'c' });
    expect(messagesPour(etat, M).length).toBe(150);
    expect(messagesPour(etat, M)[0].sujet).toBe('dernier');
  });
});
