/**
 * Test d'équilibre sur 20 saisons, tous championnats, clubs gérés par l'ordinateur.
 * Lancement : npm run test:long (plusieurs minutes).
 */
import { describe, expect, it } from 'vitest';
import { simulerSaisons } from '../../src/index';
import { indicateurs, instantane, type IndicateursSaison } from '../../src/outils/rapport';
import { nouvellePartie } from '../aide';

describe('simulation longue (20 saisons)', () => {
  it('reste équilibrée', async () => {
    const etat = nouvellePartie({ graine: 'long-20', blessures: 'rares' });
    const joueursInitiaux = Object.keys(etat.joueurs).length;
    const saisons: IndicateursSaison[] = [];
    let avant = instantane(etat);
    // une saison à la fois, en rendant la main entre deux pour ne pas bloquer le worker de vitest
    for (let i = 0; i < 20; i++) {
      simulerSaisons(etat, 1, (e) => { saisons.push(indicateurs(e, avant)); avant = instantane(e); });
      await new Promise((r) => setImmediate(r));
    }
    expect(saisons.length).toBe(20);
    const premiere = saisons[0];
    for (const s of saisons) {
      // notes : pas d'effondrement ni d'inflation
      expect(Math.abs(s.noteMoyenneTitulairesD1 - premiere.noteMoyenneTitulairesD1)).toBeLessThan(2.5);
      expect(s.noteMax).toBeLessThanOrEqual(95);
      expect(s.joueurs90).toBeGreaterThanOrEqual(1);
      expect(s.joueurs90).toBeLessThanOrEqual(30);
      // blessures (réglage « rares »)
      expect(s.blessuresParTitulaire).toBeGreaterThan(0.2);
      expect(s.blessuresParTitulaire).toBeLessThan(0.5);
      expect(s.dureeMoyenneBlessure).toBeGreaterThan(6);
      expect(s.dureeMoyenneBlessure).toBeLessThan(16);
      // population stable, retraites cohérentes
      expect(Math.abs(s.joueurs - joueursInitiaux) / joueursInitiaux).toBeLessThan(0.2);
      if (s !== premiere) {
        expect(s.retraites / s.joueurs).toBeGreaterThan(0.03);
        expect(s.retraites / s.joueurs).toBeLessThan(0.12);
      }
      expect(s.tailleEffectifMin).toBeGreaterThanOrEqual(18);
      expect(s.tailleEffectifMax).toBeLessThanOrEqual(34);
      // budgets qui ne divergent pas
      expect(s.soldeMedianD1).toBeLessThan(premiere.soldeMedianD1 * 6);
      expect(s.soldeMedianD1).toBeGreaterThan(premiere.soldeMedianD1 * 0.2);
    }
  });
});
