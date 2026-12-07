import { beforeAll, describe, expect, it } from 'vitest';
import { blesser, dureeBlessure, facteurRisque, probaBlessureJour, probaBlessureMatch } from '../src/joueurs/blessures';
import { BLESSURES } from '../src/reglages';
import { rng } from '../src/rng';
import type { EtatJeu, Joueur, NiveauBlessures } from '../src/types';
import { cloner, moyenne, nouvellePartie } from './aide';

const N = 20000;
function tirages(niveau: NiveauBlessures): number[] {
  const r = rng('blessures-test', niveau);
  return Array.from({ length: N }, () => dureeBlessure(r, niveau));
}

describe('durée des blessures', () => {
  it('rares : moyenne de 1 à 2 semaines, jamais plus de 6 semaines', () => {
    const xs = tirages('rares');
    expect(moyenne(xs)).toBeGreaterThanOrEqual(7);
    expect(moyenne(xs)).toBeLessThanOrEqual(14);
    expect(Math.max(...xs)).toBeLessThanOrEqual(42);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1);
  });

  it('réalistes : moyenne ≈ 3 semaines, quelques blessures de 50 à 100 jours', () => {
    const xs = tirages('realistes');
    expect(moyenne(xs)).toBeGreaterThan(16);
    expect(moyenne(xs)).toBeLessThan(28);
    const longues = xs.filter((x) => x >= 50 && x <= 100).length / N;
    expect(longues).toBeGreaterThan(0.03);
    expect(longues).toBeLessThan(0.2);
    expect(Math.max(...xs)).toBeLessThanOrEqual(100);
  });

  it('régulières : moyenne ≈ 5 semaines, rares blessures de 150 jours et plus', () => {
    const xs = tirages('regulieres');
    expect(moyenne(xs)).toBeGreaterThan(28);
    expect(moyenne(xs)).toBeLessThan(45);
    const tresLongues = xs.filter((x) => x >= 150).length / N;
    expect(tresLongues).toBeGreaterThan(0.005);
    expect(tresLongues).toBeLessThan(0.07);
  });

  it('les niveaux sont ordonnés (durées et probabilités)', () => {
    expect(moyenne(tirages('rares'))).toBeLessThan(moyenne(tirages('realistes')));
    expect(moyenne(tirages('realistes'))).toBeLessThan(moyenne(tirages('regulieres')));
    expect(BLESSURES.rares.parMatch).toBeLessThan(BLESSURES.realistes.parMatch);
    expect(BLESSURES.realistes.parMatch).toBeLessThan(BLESSURES.regulieres.parMatch);
    expect(BLESSURES.rares.parJour).toBeLessThan(BLESSURES.regulieres.parJour);
  });
});

describe('facteur de risque', () => {
  let etat: EtatJeu;
  let j: Joueur;
  beforeAll(() => {
    etat = nouvellePartie();
  });
  const frais = () => {
    const e = cloner(etat);
    const club = e.clubs['paris-saint-germain'];
    const x = e.joueurs[club.effectif[3]];
    Object.assign(x, { energie: 100, age: 25, historiqueBlessures: [], blessure: null });
    x.traits.fragilite = 1;
    club.installations.medical = 1;
    club.tactique.entrainement = 'normal';
    return { e, x, club };
  };

  it('augmente quand l\'énergie baisse', () => {
    const { e, x } = frais();
    const base = facteurRisque(e, x);
    x.energie = 40;
    expect(facteurRisque(e, x)).toBeGreaterThan(base);
  });

  it('augmente avec l\'âge (après 30 ans)', () => {
    const { e, x } = frais();
    const base = facteurRisque(e, x);
    x.age = 34;
    expect(facteurRisque(e, x)).toBeGreaterThan(base);
  });

  it('augmente avec l\'historique récent de blessures', () => {
    const { e, x } = frais();
    const base = facteurRisque(e, x);
    x.historiqueBlessures = [e.jour - 30, e.jour - 100];
    expect(facteurRisque(e, x)).toBeGreaterThan(base);
    // les blessures anciennes (plus d'un an) ne comptent plus
    x.historiqueBlessures = [e.jour - 400];
    expect(facteurRisque(e, x)).toBeCloseTo(base, 9);
  });

  it('diminue avec le niveau du centre médical, augmente avec l\'entraînement intensif', () => {
    const { e, x, club } = frais();
    const base = facteurRisque(e, x);
    club.installations.medical = 5;
    expect(facteurRisque(e, x)).toBeLessThan(base);
    club.installations.medical = 1;
    club.tactique.entrainement = 'intensif';
    expect(facteurRisque(e, x)).toBeGreaterThan(base);
  });

  it('probabilités proportionnelles au niveau et aux minutes', () => {
    const { e, x } = frais();
    e.config.blessures = 'realistes';
    expect(probaBlessureMatch(e, x, 90)).toBeCloseTo(BLESSURES.realistes.parMatch * facteurRisque(e, x), 12);
    expect(probaBlessureMatch(e, x, 45)).toBeCloseTo(probaBlessureMatch(e, x, 90) / 2, 12);
    expect(probaBlessureJour(e, x)).toBeCloseTo(BLESSURES.realistes.parJour * facteurRisque(e, x), 12);
  });

  it('blesser : enregistre la blessure, les statistiques, et le centre médical réduit la durée', () => {
    const { e, x, club } = frais();
    blesser(e, x, rng('b', 1), 'match');
    expect(x.blessure).not.toBeNull();
    expect(x.blessure!.jusqua - x.blessure!.debut).toBe(x.blessure!.jours);
    expect(x.historiqueBlessures).toContain(e.jour);
    expect(e.stats.blessures).toBe(etat.stats.blessures + 1);
    const d1 = x.blessure!.jours;
    const { e: e2, x: x2, club: c2 } = frais();
    c2.installations.medical = 5;
    blesser(e2, x2, rng('b', 1), 'match');
    expect(x2.blessure!.jours).toBeLessThanOrEqual(d1);
    void club;
  });
});
