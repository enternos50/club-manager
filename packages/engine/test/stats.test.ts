import { describe, expect, it } from 'vitest';
import { avancerJusqua, avisJeune, classementsJoueurs, jourDe, saisonsDuManager } from '../src/index';
import { nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';

describe('statistiques et historique', () => {
  it('compte les buts de la saison à partir des feuilles de match et garde la saison au palmarès', () => {
    const etat = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }], licenciement: false });
    avancerJusqua(etat, jourDe(etat.saison, 11, 1));

    const ligue = classementsJoueurs(etat, { comp: 'L1' }, 1000);
    const butsMarques = etat.competitions.L1.classement.reduce((s, l) => s + l.bp, 0);
    expect(ligue.buteurs.reduce((s, x) => s + x.buts, 0)).toBe(butsMarques);
    expect(ligue.notes.every((x) => x.matchs >= ligue.matchsMin && x.note >= 3 && x.note <= 10)).toBe(true);
    const club = classementsJoueurs(etat, { club: PSG, comp: 'L1' }, 1000);
    expect(club.buteurs.reduce((s, x) => s + x.buts, 0)).toBe(etat.competitions.L1.classement.find((l) => l.club === PSG)!.bp);
    expect(club.buteurs.every((x) => x.club === PSG)).toBe(true);

    expect(saisonsDuManager(etat, M)).toMatchObject([{ enCours: true, club: PSG, comp: 'L1' }]);
    const saison = etat.saison;
    avancerJusqua(etat, jourDe(saison + 1, 7, 2));
    const [enCours, passee] = saisonsDuManager(etat, M);
    expect(enCours).toMatchObject({ saison: saison + 1, enCours: true, rang: null });
    expect(passee).toMatchObject({ saison, enCours: false, club: PSG });
    expect(passee.rang).toBeGreaterThan(0);
    expect(passee.trophees.every((p) => p.vainqueur === PSG)).toBe(true);
  }, 120_000);
});

describe('avis sur un jeune', () => {
  it('ne dépend que de ce que le manager voit', () => {
    expect(avisJeune({ note: 55, age: 16, min: 74, max: 86 }, 80)).toBe('garder');
    expect(avisJeune({ note: 55, age: 16, min: 68, max: 80 }, 80)).toBe('suivre');
    expect(avisJeune({ note: 50, age: 16, min: 58, max: 70 }, 80)).toBe('limite');
    expect(avisJeune({ note: 66, age: 19, min: 70, max: 74 }, 80)).toBe('limite');
    expect(avisJeune({ note: 75, age: 18, min: 75, max: 77 }, 80)).toBe('garder');
  });
});
