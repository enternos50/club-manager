import { beforeAll, describe, expect, it } from 'vitest';
import { avancerJour, CHAMPIONNATS, dateDe, type EtatJeu } from '../src/index';
import { EFFECTIF } from '../src/reglages';
import { nouvellePartie } from './aide';

let etat: EtatJeu;
let avantFin: EtatJeu;
const agesDepart: Record<string, number> = {};

beforeAll(() => {
  etat = nouvellePartie({ graine: 'saison' });
  for (const j of Object.values(etat.joueurs)) agesDepart[j.id] = j.age;
  // On joue jusqu'au 30 juin (dernier jour de la saison), on garde une copie, puis on passe au 1er juillet.
  while (!(dateDe(etat.jour).mois === 7 && dateDe(etat.jour).jour === 1 && etat.jour > 0)) avancerJour(etat);
  avantFin = JSON.parse(JSON.stringify(etat));
  avancerJour(etat);
}, 120_000);

describe('une saison complète', () => {
  it('tous les matchs sont joués', () => {
    expect(Object.values(avantFin.matchs).every((m) => m.joue)).toBe(true);
  });

  it('champions, coupes nationales et coupes d’Europe ont un vainqueur', () => {
    const comps = avantFin.palmares.filter((p) => p.saison === 2025).map((p) => p.comp);
    for (const id of Object.keys(CHAMPIONNATS)) expect(comps).toContain(id);
    for (const id of ['CDF', 'FAC', 'CDR', 'CI', 'DFB', 'LDC', 'LE', 'LC']) expect(comps).toContain(id);
  });

  it('montées et descentes appliquées, tailles des championnats conservées', () => {
    const taille = (e: EtatJeu, l: string) => Object.values(e.clubs).filter((c) => c.ligue === l).length;
    for (const l of Object.keys(CHAMPIONNATS)) expect(taille(etat, l)).toBe(taille(avantFin, l));
    const d1 = avantFin.competitions.PL.classement;
    const relegues = d1.slice(-3).map((l) => l.club);
    for (const c of relegues) expect(etat.clubs[c].ligue).toBe('CH');
    const bundes = avantFin.competitions.BL.classement;
    for (const c of bundes.slice(-2).map((l) => l.club)) expect(etat.clubs[c].ligue).toBe('BL2');
    expect(avantFin.competitions['BAR-L1']).toBeDefined();
    expect(avantFin.competitions['BAR-BL']?.vainqueur).toBeTruthy();
  });

  it('qualifiés européens pour la saison suivante (36 par coupe)', () => {
    for (const id of ['LDC', 'LE', 'LC']) expect(etat.competitions[id].clubs.length).toBe(36);
    expect(etat.competitions.LDC.clubs).toContain(avantFin.competitions.L1.classement[0].club);
  });

  it('les âges augmentent, les jeunes sont arrivés', () => {
    const j = Object.values(etat.joueurs).find((x) => agesDepart[x.id] !== undefined)!;
    expect(j.age).toBe(agesDepart[j.id] + 1);
    expect(etat.stats.jeunes).toBeGreaterThan(300);
    expect(etat.stats.retraites).toBeGreaterThan(50);
  });

  it('aucun club sous le minimum par ligne', () => {
    for (const c of Object.values(etat.clubs)) {
      for (const l of ['G', 'D', 'M', 'A'] as const) {
        expect(c.effectif.filter((id) => etat.joueurs[id]?.ligne === l).length).toBeGreaterThanOrEqual(EFFECTIF.minParLigne[l]);
      }
    }
  });
});
