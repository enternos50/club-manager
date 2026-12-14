/** Garde-fous du mercato et des finances d'un manager humain. */
import { beforeAll, describe, expect, it } from 'vitest';
import { demandeProlongation, reponseProlongation, salaireDemande } from '../src/marche/negociation';
import { plancherOption, primeAttendue } from '../src/marche/gardes';
import { discuter } from '../src/marche/direct';
import { conclure, deposerOffre, finDesContrats, finDesPrets, passerAuJoueur, type ParamsOffre } from '../src/marche/offres';
import { avancerJour } from '../src/jeu';
import { appliquerCommande } from '../src/commandes';
import { mettreAJourPartie } from '../src/partie';
import { enregistrerMouvement } from '../src/util';
import type { Club, EtatJeu, Joueur, Offre } from '../src/types';
import { cloner, nouvellePartie } from './aide';

let base: EtatJeu;
let moi: string;

beforeAll(() => {
  const tmp = nouvellePartie();
  moi = Object.values(tmp.clubs).find((c) => c.ligue === 'L1' && c.nom.includes('Lyon'))?.id ?? Object.values(tmp.clubs).find((c) => c.ligue === 'L1')!.id;
  base = nouvellePartie({ mode: 'solo', licenciement: false, managers: [{ id: 'moi', nom: 'Test', club: moi }] });
});

/** Partie au premier jour du mercato, avec de la marge salariale. */
function partie(solde = 50e6, marge = 100e6): { etat: EtatJeu; club: Club } {
  const etat = cloner(base);
  const club = etat.clubs[moi];
  club.finances.solde = solde;
  club.finances.budgetSalarial += marge;
  return { etat, club };
}

const cibles = (etat: EtatJeu, n: number): Joueur[] => Object.values(etat.joueurs)
  .filter((j) => j.clubId && j.clubId !== moi && !j.pret && !etat.clubs[j.clubId].manager && j.note >= 70)
  .sort((a, b) => a.id.localeCompare(b.id)).slice(0, n);

const offre = (j: Joueur, montant: number, plus: Partial<ParamsOffre> = {}): ParamsOffre =>
  ({ joueur: j.id, type: 'transfert', montant, salaire: 1e6, duree: 3, ...plus });

describe('trésorerie, effectif et salaires cumulés', () => {
  it('cinq offres à 45 M€ avec 50 M€ : une seule passe', () => {
    const { etat, club } = partie(50e6);
    const res = cibles(etat, 5).map((j) => deposerOffre(etat, club.id, offre(j, 45e6)));
    expect(res.filter((r) => typeof r !== 'string')).toHaveLength(1);
    expect(res[1]).toMatch(/Trésorerie insuffisante.*déjà engagés/);
  });

  it('cinq offres déjà en cours (ancienne sauvegarde) : le solde ne passe jamais sous zéro', () => {
    const { etat, club } = partie(1000e6);
    const offres = cibles(etat, 5).map((j) => deposerOffre(etat, club.id, offre(j, 45e6)) as Offre);
    club.finances.solde = 50e6;
    for (const o of offres) { passerAuJoueur(etat, o, 0); conclure(etat, o); }
    expect(offres.filter((o) => o.statut === 'conclue')).toHaveLength(1);
    expect(club.finances.solde).toBeGreaterThanOrEqual(0);
    expect(offres[1].raison).toMatch(/Trésorerie insuffisante/);
  });

  it('salaires au-delà du budget et effectif plein : refusés avec la raison', () => {
    const a = partie(500e6, 0);
    a.club.finances.budgetSalarial = 0;
    expect(deposerOffre(a.etat, a.club.id, offre(cibles(a.etat, 1)[0], 1e6))).toMatch(/Budget salarial dépassé/);
    const b = partie(500e6);
    while (b.club.effectif.length < 33) b.club.effectif.push(b.club.effectif[0]);
    const [j1, j2] = cibles(b.etat, 2);
    expect(typeof deposerOffre(b.etat, b.club.id, offre(j1, 1e6))).toBe('object');
    expect(deposerOffre(b.etat, b.club.id, offre(j2, 1e6))).toMatch(/Effectif complet/);
  });

  it('accepter une contre-proposition au-dessus du solde est bloqué et la discussion reste ouverte', () => {
    const { etat, club } = partie(10e6);
    const o = deposerOffre(etat, club.id, offre(cibles(etat, 1)[0], 5e6)) as Offre;
    o.statut = 'contre_club'; o.contreMontant = 40e6;
    expect(discuter(etat, club.id, o.id, { action: 'accepter' })).toMatch(/Trésorerie insuffisante/);
    expect(o.statut).toBe('contre_club');
  });
});

describe("option d'achat", () => {
  it("prêt avec option à 100 k€ : refusé, quel que soit le statut du joueur", () => {
    const { etat, club } = partie();
    for (const j of cibles(etat, 8).filter((x) => x.valeur > 1e6)) {
      const r = deposerOffre(etat, club.id, offre(j, 0, { type: 'pret', pret: { partSalaire: 1, optionAchat: 1e5, obligationAchat: false } }));
      expect(r).toMatch(/Option d'achat trop basse/);
    }
    const j = cibles(etat, 1)[0];
    const r = deposerOffre(etat, club.id, offre(j, 0, { type: 'pret', pret: { partSalaire: 1, optionAchat: plancherOption(j), obligationAchat: false } }));
    expect(typeof r).toBe('object');
  });

  it('option levée alors que le contrat finissait : le joueur reste sous contrat', () => {
    const { etat, club } = partie(100e6);
    const j = cibles(etat, 1)[0];
    const preteur = etat.clubs[j.clubId!];
    j.contrat!.fin = etat.saison;
    preteur.effectif = preteur.effectif.filter((id) => id !== j.id);
    club.effectif.push(j.id);
    j.clubId = club.id;
    j.pret = { clubPreteur: preteur.id, fin: etat.jour, partSalaire: 1, optionAchat: 5e6, obligationAchat: true, minutesDebut: 0, noteDebut: j.note };
    etat.saison += 1;
    finDesPrets(etat, () => true);
    finDesContrats(etat);
    expect(j.clubId).toBe(club.id);
    expect(j.contrat!.fin).toBeGreaterThanOrEqual(etat.saison);
  });
});

describe('joueur libre de renom', () => {
  const libre = (etat: EtatJeu): Joueur => {
    const j = cibles(etat, 40).find((x) => x.valeur > 5e6 && x.note >= 75)!;
    etat.clubs[j.clubId!].effectif = etat.clubs[j.clubId!].effectif.filter((id) => id !== j.id);
    Object.assign(j, { clubId: null, contrat: null, libreDepuis: etat.jour });
    // il est emballé : seuls la prime et le délai le retiennent
    etat.clubs[moi].reputation = 99;
    return j;
  };

  it('un vétéran attend au moins un an de salaire, un jeune une part de sa valeur', () => {
    const { etat, club } = partie(300e6, 500e6);
    const j = libre(etat);
    Object.assign(j, { age: 36, valeur: 1e6 });
    expect(primeAttendue(etat, j, club)).toBeGreaterThanOrEqual(salaireDemande(etat, j, club));
    j.age = 25;
    expect(primeAttendue(etat, j, club)).toBeLessThan(salaireDemande(etat, j, club));
  });

  it('sans prime, pas de signature ; avec la prime, il réfléchit plusieurs jours face à un concurrent', () => {
    const { etat, club } = partie(300e6, 500e6);
    const j = libre(etat);
    const prime = primeAttendue(etat, j, club);
    expect(prime).toBeGreaterThan(0);
    const salaire = 30e6;
    const demande = deposerOffre(etat, club.id, { joueur: j.id, type: 'libre', montant: 0, salaire: 1e5, duree: 3, tempsDeJeu: 'titulaire' }) as Offre;
    discuter(etat, club.id, demande.id, { action: 'proposer', salaire: 1e5, duree: 3, primeSignature: 0 });
    expect(demande.statut).not.toBe('conclue');
    demande.patience = 4;
    j.refusNegociationJusqua = 0;
    if (demande.statut === 'refusee_joueur') demande.statut = 'attente_joueur';
    expect(discuter(etat, club.id, demande.id, { action: 'proposer', salaire, duree: 3, primeSignature: prime })).toBeNull();
    expect(demande.statut).toBe('attente_joueur');
    expect(demande.decision - etat.jour).toBeGreaterThanOrEqual(5);
    expect(etat.offres.some((o) => o.joueur === j.id && o.acheteur !== club.id)).toBe(true);
    for (let i = 0; i < 12; i++) avancerJour(etat);
    // il signe chez nous, ou choisit un concurrent (notre offre expire ou est refusée)
    expect(['conclue', 'refusee_joueur', 'expiree']).toContain(etat.offres.find((o) => o.id === demande.id)?.statut ?? 'conclue');
  });

  it('une offre libre jamais discutée et sans prime ne conclut pas toute seule', () => {
    const { etat, club } = partie(300e6, 500e6);
    const j = libre(etat);
    const o = deposerOffre(etat, club.id, { joueur: j.id, type: 'libre', montant: 0, salaire: 1e5, duree: 3 }) as Offre;
    expect(o.decision - etat.jour).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < 11; i++) avancerJour(etat);
    expect(j.clubId).not.toBe(club.id);
  });
});

describe('prolongation et journal', () => {
  it("l'estimation suffit à faire signer un joueur qui veut rester", () => {
    const { etat, club } = partie();
    for (const id of club.effectif.slice(0, 12)) {
      const j = etat.joueurs[id];
      const rep = reponseProlongation(etat, j, club, demandeProlongation(etat, j, club, 3), 3);
      expect(rep.type).not.toBe('contre');
    }
  });

  it('les gros mouvements sont datés, les primes annoncées', () => {
    const { etat, club } = partie();
    enregistrerMouvement(etat, club, 'recettes', 'primes UEFA', 18e6);
    enregistrerMouvement(etat, club, 'recettes', 'droits TV', 2e6);
    expect(club.finances.journal).toContainEqual({ jour: etat.jour, poste: 'primes UEFA', montant: 18e6 });
    expect(club.finances.journal!.some((m) => m.poste === 'droits TV')).toBe(false);
    expect(etat.actualites.some((a) => a.type === 'finance' && a.prive === 'moi')).toBe(true);
  });
});

describe('budget salarial, libération et anciennes options', () => {
  /** Un joueur d'un autre club, prêté chez nous avec option. */
  const prete = (etat: EtatJeu, club: Club, option: number): Joueur => {
    const j = cibles(etat, 1)[0];
    const preteur = etat.clubs[j.clubId!];
    preteur.effectif = preteur.effectif.filter((id) => id !== j.id);
    club.effectif.push(j.id);
    j.clubId = club.id;
    j.contrat!.fin = etat.saison;
    j.pret = { clubPreteur: preteur.id, fin: etat.jour + 300, partSalaire: 0, optionAchat: option, obligationAchat: false, minutesDebut: 0, noteDebut: j.note };
    return j;
  };

  it('prolongation : une hausse hors budget est refusée, garder le même salaire reste possible', () => {
    const { etat, club } = partie(100e6, 0);
    club.finances.budgetSalarial = 0;
    const j = etat.joueurs[club.effectif[0]];
    const prolonger = (salaire: number) => appliquerCommande(etat, 'moi', { type: 'prolonger', joueur: j.id, salaire, duree: 5 });
    expect(prolonger(j.contrat!.salaire + 1e6).message).toMatch(/Budget salarial dépassé/);
    expect(prolonger(j.contrat!.salaire).message).not.toMatch(/Budget salarial/);
  });

  it("option : impossible à lever sans la trésorerie ni la marge salariale", () => {
    const a = partie(1e6);
    const ja = prete(a.etat, a.club, 20e6);
    const lever = (e: EtatJeu, id: string) => appliquerCommande(e, 'moi', { type: 'leverOption', joueur: id, lever: true });
    expect(lever(a.etat, ja.id).message).toMatch(/Trésorerie insuffisante/);
    const b = partie(100e6, 0);
    const jb = prete(b.etat, b.club, 20e6);
    b.club.finances.budgetSalarial = 0;
    expect(lever(b.etat, jb.id).message).toMatch(/Budget salarial dépassé/);
    expect(jb.pret!.optionLevee).toBeFalsy();
  });

  it('libération impossible si elle mettrait la trésorerie dans le rouge', () => {
    const { etat, club } = partie(0);
    const j = etat.joueurs[club.effectif[0]];
    expect(appliquerCommande(etat, 'moi', { type: 'liberer', joueur: j.id }).message).toMatch(/Trésorerie insuffisante/);
    expect(club.effectif).toContain(j.id);
  });

  it('ancienne sauvegarde : une option bradée est relevée au plancher, une seule fois', () => {
    const { etat, club } = partie();
    const j = prete(etat, club, 1e5);
    j.pret!.optionLevee = true;
    mettreAJourPartie(etat);
    expect(j.pret!.optionAchat).toBe(plancherOption(j));
    expect(j.pret!.optionLevee).toBeUndefined();
    j.valeur *= 2;
    mettreAJourPartie(etat);
    expect(j.pret!.optionAchat).toBeLessThan(plancherOption(j));
  });
});
