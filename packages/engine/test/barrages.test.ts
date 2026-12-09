import { describe, expect, it } from 'vitest';
import { avancerJour } from '../src/index';
import { jourFinSaison } from '../src/competitions/calendrier';
import { debutSaison } from '../src/dates';
import { nouvellePartie } from './aide';

const PAIRES = [['L1', 'L2'], ['PL', 'CH'], ['LIGA', 'LIGA2'], ['SA', 'SB'], ['BL', 'BL2']] as const;

describe('barrages au format réel', () => {
  it('play-offs créés après le championnat, joués avant la fin de saison, montées et descentes équilibrées', () => {
    const etat = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'T', club: 'paris-saint-germain' }] });
    const s = etat.saison;
    const taille = (l: string) => Object.values(etat.clubs).filter((c) => c.ligue === l).length;
    const avant = Object.fromEntries(PAIRES.flat().map((l) => [l, taille(l)]));
    const ligue = Object.fromEntries(Object.values(etat.clubs).map((c) => [c.id, c.ligue]));
    while (etat.jour < jourFinSaison(s)) avancerJour(etat);

    // France : 1er tour (4e-5e), 2e tour (chez le 3e), puis barrage contre le 16e de Ligue 1
    const poL2 = etat.competitions['PO-L2'];
    expect(poL2.tours.map((t) => t.confrontations.length)).toEqual([1, 1]);
    expect(poL2.termine).toBe(true);
    expect(etat.competitions['BAR-L1'].tours[0].confrontations[0].b).toBe(poL2.vainqueur);
    // Angleterre et Espagne : demi-finales puis finale
    for (const id of ['PO-CH', 'PO-LIGA2']) {
      expect(etat.competitions[id].tours.map((t) => t.confrontations.length)).toEqual([2, 1]);
      expect(etat.competitions[id].termine).toBe(true);
    }
    expect(etat.competitions['PO-CH'].tours[1].confrontations[0].matchs).toHaveLength(1); // finale sur un match
    expect(etat.competitions['PO-LIGA2'].tours[1].confrontations[0].matchs).toHaveLength(2);
    // Italie : tour préliminaire, demies, finale (sauf 15 points d'écart entre le 3e et le 4e)
    const sb = etat.competitions['PO-SB'];
    if (sb) { expect(sb.tours.map((t) => t.confrontations.length)).toEqual([2, 2, 1]); expect(sb.termine).toBe(true); }
    expect(etat.competitions['BAR-BL'].termine).toBe(true);
    // tous les matchs de barrage avant la fin de saison
    for (const id of Object.keys(etat.competitions).filter((c) => c.startsWith('PO-') || c.startsWith('BAR-'))) {
      for (const m of etat.competitions[id].matchs) { expect(etat.matchs[m].joue).toBe(true); expect(etat.matchs[m].jour).toBeLessThan(jourFinSaison(s)); }
    }

    while (etat.jour < debutSaison(s + 1)) avancerJour(etat);
    for (const l of PAIRES.flat()) expect(taille(l)).toBe(avant[l]);
    for (const [d1, d2] of PAIRES) {
      const montes = Object.values(etat.clubs).filter((c) => c.ligue === d1 && ligue[c.id] === d2).length;
      const bar = etat.competitions['BAR-' + d1];
      // France, Allemagne : 2 montées directes, plus le barragiste de D2 s'il bat le 16e
      expect(montes, d1).toBe(bar ? 2 + Number(ligue[bar.vainqueur!] === d2) : 3);
    }
    // le vainqueur des play-offs anglais est monté
    expect(etat.clubs[etat.competitions['PO-CH'].vainqueur!].ligue).toBe('PL');
  });
});
