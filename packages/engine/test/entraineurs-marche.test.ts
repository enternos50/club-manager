/**
 * Entraîneurs, lot 1 : marché (offres concurrentes, choix du coach, refus, vacances, débauchage, adjoints).
 */
import { describe, expect, it } from 'vitest';
import { avancerJour, avancerJusqua, jourDe, type Club, type EtatJeu, type Entraineur } from '../src/index';
import { nommer, quitterClub } from '../src/entraineurs/carriere';
import { demandeSalariale } from '../src/entraineurs/constantes';
import { candidatsPour, licencierEntraineur, marcheEntraineurs, offreAcceptable, rangsAttendus } from '../src/entraineurs/marche';
import { rng } from '../src/rng';
import { cloner, nouvellePartie } from './aide';

const base = nouvellePartie({ graine: 'marche-coachs' });

function coachs(etat: EtatJeu): Entraineur[] {
  return Object.values(etat.entraineurs!).filter((e) => !e.manager);
}

/** Rend le club vacant (son coach part à la retraite, il n'est plus candidat). */
function vider(etat: EtatJeu, club: Club): void {
  const e = etat.entraineurs![club.entraineur!];
  quitterClub(etat, e, 'retraite');
  e.statut = 'retraite';
}

/** Tous les autres coachs sont indisponibles cette saison (déjà changé de club). */
function seulsDisponibles(etat: EtatJeu, ...ids: string[]): void {
  for (const e of coachs(etat)) if (!ids.includes(e.id)) e.dernierMouvement = etat.saison;
}

function coachLibre(etat: EtatJeu, rep: number, comp: number, champs: Partial<Entraineur> = {}): Entraineur {
  const e = coachs(etat).find((x) => x.statut === 'libre')!;
  Object.assign(e, { reputation: rep, competence: comp, potentiel: comp, age: 50, libreDepuis: etat.jour - 200, dernierMouvement: undefined }, champs);
  return e;
}

describe('marché des entraîneurs', () => {
  it('deux clubs vacants visent le même coach : un seul l’obtient, l’autre recrute ailleurs', () => {
    const etat = cloner(base);
    const clubs = Object.values(etat.clubs).filter((c) => c.ligue && c.reputation >= 55 && c.reputation <= 65).slice(0, 2);
    expect(clubs).toHaveLength(2);
    for (const c of clubs) vider(etat, c);
    const star = coachLibre(etat, 62, 95);
    // les autres candidats sont nettement moins bons
    const autre = coachs(etat).find((x) => x.statut === 'libre' && x.id !== star.id)!;
    Object.assign(autre, { reputation: 50, competence: 55, libreDepuis: etat.jour - 200 });
    seulsDisponibles(etat, star.id, autre.id);
    const r = rng('test', 1);
    for (const c of clubs) expect(candidatsPour(etat, c, coachs(etat), 'hebdo', undefined, r)[0].id).toBe(star.id);
    marcheEntraineurs(etat, 'hebdo');
    expect(clubs.filter((c) => c.entraineur === star.id)).toHaveLength(1);
    expect(clubs.find((c) => c.entraineur !== star.id)!.entraineur).toBe(autre.id);
    expect(star.dernierMouvement).toBe(etat.saison);
    expect(etat.stats.entraineurs!.refus).toBeGreaterThanOrEqual(1);
  });

  it('un carriériste choisit le prestige ; un fidèle choisit le projet et son pays, même face à un club plus riche', () => {
    let carrieriste = 0, fidele = 0;
    const essais = 12;
    for (let k = 0; k < essais; k++) {
      for (const ambition of ['carrieriste', 'fidele'] as const) {
        const etat = cloner(base);
        etat.jour += k; // flux de tirage différent à chaque essai
        const attendus = rangsAttendus(etat);
        // B : le plus fort de son championnat (projet), réputation moyenne, budget modeste ; A : le plus faible d'un autre pays, prestigieux et riche
        const ligue = (id: string) => Object.values(etat.clubs).filter((c) => c.ligue === id);
        const b = ligue('L1').sort((x, y) => attendus.get(x.id)!.rang - attendus.get(y.id)!.rang)[0];
        const a = ligue('PL').sort((x, y) => attendus.get(y.id)!.rang - attendus.get(x.id)!.rang)[0];
        vider(etat, a); vider(etat, b);
        a.reputation = 95; a.finances.budgetSalarial = 500e6;
        b.reputation = 50; b.finances.budgetSalarial = 0.4 * demandeSalariale(70) / 0.08;
        const e = coachLibre(etat, 70, 80, { ambition, nationalite: 'France' });
        seulsDisponibles(etat, e.id);
        marcheEntraineurs(etat, 'hebdo');
        if (ambition === 'carrieriste' && a.entraineur === e.id) carrieriste++;
        if (ambition === 'fidele' && b.entraineur === e.id) fidele++;
      }
    }
    // bruit N(0, 4) sur chaque évaluation : le prestige l'emporte nettement plus souvent
    expect(carrieriste).toBeGreaterThanOrEqual(8);
    expect(fidele).toBeGreaterThanOrEqual(essais - 2);
  });

  it('refus de déclassement et refus de salaire, assouplis après une longue période sans poste', () => {
    const etat = cloner(base);
    const petit = Object.values(etat.clubs).find((c) => c.reputation >= 40 && c.reputation <= 45)!;
    const e = coachLibre(etat, 80, 80, { libreDepuis: etat.jour });
    const bonSalaire = demandeSalariale(80);
    expect(offreAcceptable(etat, e, petit, bonSalaire)).toBe(false);
    e.libreDepuis = etat.jour - 200;
    expect(offreAcceptable(etat, e, petit, bonSalaire)).toBe(true);
    const moyen = Object.values(etat.clubs).find((c) => c.reputation >= 75)!;
    e.libreDepuis = etat.jour - 10;
    expect(offreAcceptable(etat, e, moyen, 0.5 * bonSalaire)).toBe(false);
    expect(offreAcceptable(etat, e, moyen, 0.8 * bonSalaire)).toBe(true);
    e.libreDepuis = etat.jour - 150;
    expect(offreAcceptable(etat, e, moyen, 0.5 * bonSalaire)).toBe(true);
  });

  it('un club vacant en cours de saison retrouve un coach en 4 semaines au plus', () => {
    const etat = cloner(base);
    avancerJusqua(etat, jourDe(2025, 10, 6));
    const clubs = Object.values(etat.clubs).filter((c) => c.ligue && !c.reserve).sort((a, b) => a.reputation - b.reputation).filter((_, i) => i % 40 === 0);
    expect(clubs.length).toBeGreaterThanOrEqual(4);
    for (const c of clubs) licencierEntraineur(etat, etat.entraineurs![c.entraineur!], true);
    for (let i = 0; i < 28; i++) avancerJour(etat);
    for (const c of clubs) expect(c.entraineur, c.id).toBeTruthy();
    // aucun coach recruté n'a changé deux fois de club dans la saison
    for (const e of coachs(etat)) expect(e.periodes.filter((p) => p.debut > 0 && p.saisonDebut === etat.saison).length).toBeLessThanOrEqual(1);
  });

  it('pas de débauchage hors intersaison avant 21 jours de vacance', () => {
    const etat = cloner(base);
    etat.jour = jourDe(2025, 10, 6);
    const grand = Object.values(etat.clubs).filter((c) => c.ligue && c.reputation >= 70).sort((a, b) => a.id.localeCompare(b.id))[0];
    vider(etat, grand);
    grand.vacantDepuis = etat.jour;
    // aucun libre disponible ; les coachs en poste sont arrivés la saison dernière
    for (const e of coachs(etat)) {
      if (e.statut === 'libre') e.dernierMouvement = etat.saison;
      if (e.statut === 'poste') Object.assign(e.periodes[e.periodes.length - 1], { saisonDebut: etat.saison - 1, debut: jourDe(etat.saison - 1, 7, 1) });
    }
    // candidat idéal : carriériste dans un petit club, en fin de contrat et mal payé
    const cible = coachs(etat).find((e) => e.statut === 'poste' && etat.clubs[e.club!].ligue && etat.clubs[e.club!].reputation <= grand.reputation - 25)!;
    Object.assign(cible, { ambition: 'carrieriste', reputation: grand.reputation - 5, competence: 95 });
    Object.assign(cible.poste!, { finContrat: etat.saison, salaire: 0.3 * demandeSalariale(cible.reputation) });
    marcheEntraineurs(etat, 'hebdo');
    expect(grand.entraineur).toBeNull();
    expect(cible.club).not.toBe(grand.id);
    grand.vacantDepuis = etat.jour - 21;
    marcheEntraineurs(etat, 'hebdo');
    expect(grand.entraineur).toBeTruthy();
    const venu = etat.entraineurs![grand.entraineur!];
    expect(venu.id).toBe(cible.id);
    const ancien = venu.periodes[venu.periodes.length - 2];
    expect(ancien.motifFin).toBe('depart');
    expect(etat.clubs[ancien.club].reputation).toBeLessThanOrEqual(grand.reputation - 15);
    // le club débauché est vacant : il recrute dans la manche suivante ou au prochain marché
    expect(etat.clubs[ancien.club].entraineur === null || etat.clubs[ancien.club].entraineur !== venu.id).toBe(true);
  });

  it('formation interne : un club qui licencie peut promouvoir son adjoint', () => {
    const etat = cloner(base);
    etat.jour = jourDe(2025, 11, 1);
    const clubs = Object.values(etat.clubs).filter((c) => c.ligue).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 80);
    for (const c of clubs) licencierEntraineur(etat, etat.entraineurs![c.entraineur!], true);
    const adjoints = coachs(etat).filter((e) => e.origine === 'adjoint');
    expect(adjoints.length).toBeGreaterThanOrEqual(1);
    for (const e of adjoints) {
      expect(e.statut).toBe('poste');
      expect(etat.clubs[e.club!].entraineur).toBe(e.id);
      expect(e.age).toBeGreaterThanOrEqual(36);
      expect(e.age).toBeLessThanOrEqual(48);
      expect(e.poste!.finContrat).toBe(etat.saison + 1);
    }
    expect(etat.stats.entraineurs!.licenciements).toBe(80);
  });

  it('nomination : le club reçoit le coach, le compteur de vacance est mis à jour', () => {
    const etat = cloner(base);
    const club = Object.values(etat.clubs).find((c) => c.ligue === 'L1')!;
    vider(etat, club);
    expect(club.vacantDepuis).toBe(etat.jour);
    etat.jour += 10;
    const e = coachLibre(etat, 40, 60);
    nommer(etat, e, club, { finContrat: etat.saison + 2, salaire: 1e6 });
    expect(club.entraineur).toBe(e.id);
    expect(club.vacantDepuis).toBeUndefined();
    expect(etat.stats.entraineurs!).toMatchObject({ changements: 1, pourvus: 1, joursVacance: 10 });
    expect(e.poste!.objectif).not.toBeNull();
  });

  it('nomination à l’intersaison (après le 3 juin) : la période commence à la saison suivante', () => {
    const etat = cloner(base);
    const [a, b] = Object.values(etat.clubs).filter((c) => c.ligue === 'L1');
    vider(etat, a); vider(etat, b);
    etat.jour = jourDe(etat.saison + 1, 3, 10);
    const hiver = coachLibre(etat, 40, 60);
    nommer(etat, hiver, a, { finContrat: etat.saison + 2, salaire: 1e6 });
    expect(hiver.periodes.at(-1)!.saisonDebut).toBe(etat.saison);
    etat.jour = jourDe(etat.saison + 1, 6, 15);
    const ete = coachLibre(etat, 40, 60);
    nommer(etat, ete, b, { finContrat: etat.saison + 3, salaire: 1e6 });
    expect(ete.periodes.at(-1)!.saisonDebut).toBe(etat.saison + 1);
    expect(ete.saisonEnCours?.saison).toBe(etat.saison + 1);
    // parti avant d'avoir dirigé un match : la période ne remonte pas à la saison qui s'achève
    quitterClub(etat, ete, 'depart');
    expect(ete.periodes.at(-1)).toMatchObject({ saisonDebut: etat.saison + 1, saisonFin: etat.saison + 1 });
  });
});
