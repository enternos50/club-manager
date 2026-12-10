import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTE, difficulte, prixDemande, salaireDemande, serialiser, type Difficulte, type EtatJeu, type Match } from '../src/index';
import { confianceApresMatch, objectifPour } from '../src/club/board';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';
const parties = {} as Record<Difficulte | 'absent', EtatJeu>;

function partie(d?: Difficulte): EtatJeu {
  return nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }], ...(d ? { difficulte: d } : {}) });
}

/** Un autre club de Ligue 1 géré par l'ordinateur, et son meilleur joueur. */
function cible(etat: EtatJeu) {
  const vendeur = Object.values(etat.clubs).find((c) => c.ligue === 'L1' && c.id !== PSG && !c.manager && c.effectif.length > 15)!;
  const j = vendeur.effectif.map((id) => etat.joueurs[id]).sort((a, b) => b.note - a.note)[0];
  return { vendeur, j };
}

function matchPerdu(etat: EtatJeu, score: [number, number]): Match {
  const autre = cible(etat).vendeur.id;
  return {
    id: 'test', comp: 'L1', tour: 'J1', jour: etat.jour, dom: PSG, ext: autre, neutre: false, joue: true, score, prolongation: false,
    tab: null, aller: null, elimination: false, evenements: [], compos: null, notes: null, cotes: [0.6, 0.25, 0.15],
  };
}

beforeAll(() => {
  parties.absent = partie();
  for (const d of ['debutant', 'moyen', 'difficile'] as Difficulte[]) parties[d] = partie(d);
});

describe('difficulté « moyen » ou absente : comportement inchangé', () => {
  it('une partie sans difficulté est identique à une partie « moyen »', () => {
    expect(serialiser(parties.absent)).toBe(serialiser(parties.moyen));
  });

  it('une ancienne sauvegarde sans le champ est lue comme « moyen »', () => {
    const ancienne = cloner(parties.moyen);
    delete ancienne.config.difficulte;
    expect(difficulte(ancienne)).toBe(DIFFICULTE.moyen);
    const { vendeur, j } = cible(ancienne);
    const psg = ancienne.clubs[PSG];
    expect(prixDemande(ancienne, j, vendeur, psg)).toBe(prixDemande(parties.moyen, parties.moyen.joueurs[j.id], parties.moyen.clubs[vendeur.id], parties.moyen.clubs[PSG]));
    expect(objectifPour(ancienne, psg)).toEqual(objectifPour(parties.moyen, parties.moyen.clubs[PSG]));
  });

  it("le coefficient « moyen » est neutre", () => {
    const c = DIFFICULTE.moyen;
    expect([c.argent, c.prix, c.salaire, c.seuilClub, c.plafondAcheteur, c.pertesConfiance, c.objectif, c.patience]).toEqual([1, 1, 1, 1, 1, 1, 0, 4]);
  });
});

describe('Débutant et Difficile', () => {
  it("l'argent de départ du club humain change, pas celui de l'ordinateur", () => {
    const solde = (d: Difficulte) => parties[d].clubs[PSG].finances.solde;
    expect(solde('debutant')).toBeGreaterThan(solde('moyen'));
    expect(solde('difficile')).toBeLessThan(solde('moyen'));
    expect(solde('debutant') / solde('moyen')).toBeCloseTo(1.5, 1);
    const autre = cible(parties.moyen).vendeur.id;
    expect(parties.debutant.clubs[autre].finances.solde).toBe(parties.moyen.clubs[autre].finances.solde);
    expect(parties.difficile.clubs[autre].finances.solde).toBe(parties.moyen.clubs[autre].finances.solde);
  });

  it("le prix demandé à l'humain change (pas la valeur, pas le prix entre clubs de l'ordinateur)", () => {
    const prix = (d: Difficulte) => {
      const e = parties[d];
      const { vendeur, j } = cible(e);
      return prixDemande(e, j, vendeur, e.clubs[PSG]);
    };
    expect(prix('debutant')).toBeLessThan(prix('moyen'));
    expect(prix('difficile')).toBeGreaterThan(prix('moyen'));
    expect(prix('debutant') / prix('moyen')).toBeCloseTo(0.85, 1);
    for (const d of ['debutant', 'difficile'] as Difficulte[]) {
      const e = parties[d];
      const { vendeur, j } = cible(e);
      expect(j.valeur).toBe(parties.moyen.joueurs[j.id].valeur);
      const ia = Object.values(e.clubs).find((c) => c.ligue === 'PL' && !c.manager)!;
      const m = parties.moyen;
      expect(prixDemande(e, j, vendeur, ia)).toBe(prixDemande(m, m.joueurs[j.id], m.clubs[vendeur.id], m.clubs[ia.id]));
    }
  });

  it('les joueurs demandent moins en Débutant, plus en Difficile', () => {
    const salaire = (d: Difficulte) => {
      const e = parties[d];
      return salaireDemande(e, cible(e).j, e.clubs[PSG]);
    };
    expect(salaire('debutant')).toBeLessThan(salaire('moyen'));
    expect(salaire('difficile')).toBeGreaterThan(salaire('moyen'));
  });

  it('la confiance baisse moins vite en Débutant, plus vite en Difficile ; les gains ne changent pas', () => {
    const variation = (d: Difficulte, score: [number, number]) => {
      const e = cloner(parties[d]);
      e.managers[M].confiance = 50;
      confianceApresMatch(e, matchPerdu(e, score));
      return e.managers[M].confiance - 50;
    };
    const perte = { debutant: variation('debutant', [0, 2]), moyen: variation('moyen', [0, 2]), difficile: variation('difficile', [0, 2]) };
    expect(perte.moyen).toBeLessThan(0);
    expect(perte.debutant).toBeCloseTo(perte.moyen * 0.6, 6);
    expect(perte.difficile).toBeCloseTo(perte.moyen * 1.4, 6);
    expect(variation('debutant', [2, 0])).toBeCloseTo(variation('moyen', [2, 0]), 6);
    expect(variation('difficile', [2, 0])).toBeCloseTo(variation('moyen', [2, 0]), 6);
  });

  it("l'objectif de saison est décalé d'un cran quand l'échelle le permet", () => {
    const e = parties.moyen;
    // un club de milieu de tableau : les deux décalages sont possibles
    const club = Object.values(e.clubs).find((c) => c.ligue === 'L1' && objectifPour(e, c, 0).type === 'europe')!;
    expect(objectifPour(e, club, -1).type).toBe('milieu');
    expect(objectifPour(e, club, 1).type).toBe('ldc');
    // le club humain suit la difficulté de la partie
    const cibleRang = (d: Difficulte) => parties[d].managers[M].objectif!.rangCible;
    expect(cibleRang('debutant')).toBeGreaterThanOrEqual(cibleRang('moyen'));
    expect(cibleRang('difficile')).toBeLessThanOrEqual(cibleRang('moyen'));
  });
});
