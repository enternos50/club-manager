import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creerPartie } from '../src/index';
import { genererOffresEmploi } from '../src/club/board';

const base = readFileSync('data/base-2025-26.json', 'utf8');

/** Offres reçues par l'entraîneur du PSG (très apprécié, ou renvoyé) sur 400 tirages indépendants. */
function offres(reussites: number, renvoye = false) {
  const e = creerPartie(JSON.parse(base), { mode: 'solo', managers: [{ id: 'moi', nom: 'Moi', club: 'paris-saint-germain' }] });
  const man = e.managers.moi;
  man.confiance = 100;
  man.historique = Array.from({ length: reussites }, (_, i) => ({ saison: 2025 + i, club: man.club!, comp: 'L1', rang: 1, objectif: '', atteint: true }));
  if (renvoye) { e.clubs[man.club!].manager = null; man.club = null; man.reputation -= 8; }
  const recues: number[] = [];
  for (let i = 0; i < 400; i++) {
    e.jour += 31;
    genererOffresEmploi(e, renvoye);
    for (const o of e.offresEmploi) recues.push(e.clubs[o.club].reputation);
    e.offresEmploi = [];
  }
  return recues;
}

describe("offres d'emploi", () => {
  it('première saison : rares et jamais d’un grand club', () => {
    const r = offres(0);
    expect(r.length).toBeLessThan(40);
    expect(Math.max(0, ...r)).toBeLessThanOrEqual(60);
    expect(Math.min(...r)).toBeLessThan(35);
  });

  it('renvoyé tôt : des offres jusqu’aux petits clubs, sans géant', () => {
    const r = offres(0, true);
    expect(r.length).toBeGreaterThan(100);
    expect(Math.min(...r)).toBeLessThan(35);
    expect(Math.max(...r)).toBeLessThanOrEqual(60);
  });

  it('après plusieurs saisons réussies, les grands clubs appellent', () => {
    expect(Math.max(...offres(4))).toBeGreaterThan(85);
  });
});
