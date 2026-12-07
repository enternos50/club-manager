import { beforeAll, describe, expect, it } from 'vitest';
import { lignePoste } from '../src/club/compo';
import { CHAMPIONNATS } from '../src/competitions/creation';
import { EFFECTIF } from '../src/reglages';
import type { EtatJeu, Ligne } from '../src/types';
import { base2025, nouvellePartie } from './aide';

let etat: EtatJeu;
beforeAll(() => { etat = nouvellePartie(); });

const clubsDe = (ligue: string) => Object.values(etat.clubs).filter((c) => c.ligue === ligue);

describe('Données de base 2025-26', () => {
  it.each([['L1', 18], ['PL', 20], ['LIGA', 20], ['SA', 20], ['BL', 18]])('%s compte %i clubs', (ligue, n) => {
    expect(clubsDe(ligue)).toHaveLength(n);
  });

  it.each([['L2', 18], ['CH', 24], ['LIGA2', 22], ['SB', 20], ['BL2', 18]])('%s (D2) compte %i clubs', (ligue, n) => {
    expect(clubsDe(ligue)).toHaveLength(n);
  });

  it('les championnats des 10 ligues sont créés avec tous leurs clubs', () => {
    for (const id of Object.keys(CHAMPIONNATS)) {
      expect(etat.competitions[id].clubs.length).toBe(clubsDe(id).length);
    }
  });

  it('aucun club ukrainien, équatorien ou autrichien dans un championnat du top 5', () => {
    const top5 = Object.values(etat.clubs).filter((c) => c.ligue !== null);
    for (const c of top5) {
      expect(['UKR', 'ECU', 'AUT']).not.toContain(c.pays);
      expect(c.id).not.toMatch(/chakhtar|shakhtar|dynamo-ki|salzb|sturm|rapid-vienne|ldu|independiente-del-valle/);
    }
    // les invités européens existent bien, mais hors championnat
    expect(etat.clubs['chakhtar-donetsk']?.ligue ?? null).toBeNull();
    expect(etat.clubs['dynamo-kiev']?.ligue ?? null).toBeNull();
  });

  it('chaque club a au moins 2 G, 6 D, 5 M, 4 A', () => {
    for (const c of Object.values(etat.clubs)) {
      const parLigne: Record<Ligne, number> = { G: 0, D: 0, M: 0, A: 0 };
      for (const id of c.effectif) parLigne[etat.joueurs[id].ligne]++;
      for (const l of ['G', 'D', 'M', 'A'] as Ligne[]) {
        expect(parLigne[l], `${c.id} ${l}`).toBeGreaterThanOrEqual(EFFECTIF.minParLigne[l]);
      }
    }
  });

  it('environ 24 joueurs par club', () => {
    const tailles = Object.values(etat.clubs).map((c) => c.effectif.length);
    const m = tailles.reduce((a, b) => a + b, 0) / tailles.length;
    expect(m).toBeGreaterThan(22);
    expect(m).toBeLessThan(26);
    expect(Math.min(...tailles)).toBeGreaterThanOrEqual(19);
    expect(Math.max(...tailles)).toBeLessThanOrEqual(30);
  });

  it('correspondance poste → ligne', () => {
    expect(lignePoste('GK')).toBe('G');
    for (const p of ['CB', 'LB', 'RB', 'LWB', 'RWB']) expect(lignePoste(p)).toBe('D');
    for (const p of ['CDM', 'CM', 'CAM', 'LM', 'RM']) expect(lignePoste(p)).toBe('M');
    for (const p of ['ST', 'CF', 'LW', 'RW']) expect(lignePoste(p)).toBe('A');
  });

  it('dans les données, les gardiens sont exactement les GK et les attaquants de pointe sont en A', () => {
    for (const j of base2025().joueurs) {
      expect(j.postes[0] === 'GK', `${j.nom} ${j.postes[0]} ${j.ligne}`).toBe(j.ligne === 'G');
      if (['ST', 'CF', 'LW', 'RW'].includes(j.postes[0])) expect(j.ligne === 'A' || j.ligne === 'M').toBe(true);
      if (['CB', 'LB', 'RB'].includes(j.postes[0])) expect(j.ligne).toBe('D');
      // la ligne vient du poste principal, ou d'un poste secondaire (réaffectation pour combler un manque)
      expect(j.postes.map(lignePoste)).toContain(j.ligne);
    }
  });

  it('chaque joueur sous contrat a un club existant et figure dans son effectif', () => {
    for (const j of Object.values(etat.joueurs)) {
      if (!j.clubId) continue;
      expect(etat.clubs[j.clubId].effectif).toContain(j.id);
      expect(j.contrat).not.toBeNull();
      expect(j.plafond).toBeGreaterThanOrEqual(j.note);
    }
  });
});
