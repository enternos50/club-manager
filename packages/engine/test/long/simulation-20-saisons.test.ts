/**
 * Test d'équilibre sur 20 saisons, tous championnats, clubs gérés par l'ordinateur.
 * Lancement : npm run test:long (plusieurs minutes).
 */
import { describe, expect, it } from 'vitest';
import { simulerSaisons } from '../../src/index';
import { partDuPasse } from '../../src/entraineurs/pantheon';
import { indicateurs, indicateursEntraineurs, instantane, instantaneEntraineurs, ligneEntraineurs, type IndicateursEntraineurs, type IndicateursSaison } from '../../src/outils/rapport';
import { nouvellePartie } from '../aide';

describe('simulation longue (20 saisons)', () => {
  it('reste équilibrée', async () => {
    const etat = nouvellePartie({ graine: 'long-20', blessures: 'rares' });
    const joueursInitiaux = Object.keys(etat.joueurs).length;
    const saisons: IndicateursSaison[] = [];
    const coachs: IndicateursEntraineurs[] = [];
    const durees: number[] = [];
    let avant = instantane(etat);
    let avantCoachs = instantaneEntraineurs(etat);
    const populationInitiale = indicateursEntraineurs(etat, avantCoachs).population;
    // une saison à la fois, en rendant la main entre deux pour ne pas bloquer le worker de vitest
    for (let i = 0; i < 20; i++) {
      const t0 = Date.now();
      simulerSaisons(etat, 1, (e) => {
        saisons.push(indicateurs(e, avant)); avant = instantane(e);
        coachs.push(indicateursEntraineurs(e, avantCoachs)); avantCoachs = instantaneEntraineurs(e);
      });
      durees.push(Date.now() - t0);
      // journal : une ligne par saison, rapport détaillé à 10, 15 et 20 saisons
      console.log(`${ligneEntraineurs(coachs[i])} | ${(durees[i] / 1000).toFixed(1)} s`);
      if (i === 4 || i === 9 || i === 14 || i === 19) {
        const membres = (etat.pantheon ?? []).map((id) => etat.entraineurs![id]).map((e) =>
          `${e.nomComplet} (${e.reel ? 'réel' : e.origine}, entré ${e.pantheon!.saison}, score ${e.pantheon!.score}, passé ${Math.round(partDuPasse(e))}, ${e.titres.length} titres en jeu)`);
        console.log(`── Panthéon après ${i + 1} saisons : ${membres.length} ──\n${membres.join('\n')}`);
      }
      if (i === 9 || i === 14 || i === 19) console.log(`── Entraîneurs après ${i + 1} saisons ──\n${JSON.stringify(coachs[i], null, 1)}\ndurée moyenne par saison : ${(durees.reduce((a, b) => a + b, 0) / durees.length / 1000).toFixed(1)} s`);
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
    // entraîneurs (relevé du 30 juin, après le carrousel du 15 juin)
    const c0 = coachs[0];
    coachs.forEach((c, i) => {
      const m = `saison ${c.saison}`;
      expect(c.libres, m).toBeGreaterThanOrEqual(30);
      expect(c.libres, m).toBeLessThanOrEqual(110);
      expect(c.vacants, m).toBeLessThanOrEqual(6);
      expect(c.dureeVacance, m).toBeLessThanOrEqual(28);
      expect(c.changements, m).toBeGreaterThanOrEqual(25);
      expect(c.changements, m).toBeLessThanOrEqual(80);
      expect(c.licenciements, m).toBeGreaterThanOrEqual(10);
      expect(c.licenciements, m).toBeLessThanOrEqual(50);
      expect(c.retraites, m).toBeGreaterThanOrEqual(6);
      expect(c.retraites, m).toBeLessThanOrEqual(30);
      expect(c.reconversions, m).toBeGreaterThanOrEqual(10);
      expect(c.reconversions, m).toBeLessThanOrEqual(30);
      expect(c.inventes, m).toBeLessThanOrEqual(20);
      expect(Math.abs(c.population - populationInitiale) / populationInitiale, m).toBeLessThanOrEqual(0.2);
      expect(c.competenceMoyenneD1, m).toBeGreaterThanOrEqual(55);
      expect(c.competenceMoyenneD1, m).toBeLessThanOrEqual(72);
      expect(Math.abs(c.competenceMoyenneD1 - c0.competenceMoyenneD1), m).toBeLessThanOrEqual(6);
      expect(c.competence85, m).toBeGreaterThanOrEqual(3);
      expect(c.competence85, m).toBeLessThanOrEqual(30);
      expect(c.reputation85, m).toBeGreaterThanOrEqual(2);
      expect(c.reputation85, m).toBeLessThanOrEqual(25);
      expect(c.reputationMax, m).toBeLessThanOrEqual(99);
      expect(c.doubleChangement, m).toBe(0);
      expect(c.actualites, m).toBeLessThanOrEqual(60);
      expect(c.taille, m).toBeLessThan(1.2e6);
      expect(c.conflitsHumain, m).toBe(0);
      if (i === 9) expect(c.pantheon, m).toBeLessThanOrEqual(6);
    });
    const fin = coachs[19];
    expect(fin.pantheon).toBeGreaterThanOrEqual(1);
    // Panthéon très sélectif (score ≥ 130, ou ≥ 80 avec 3 exploits). La vraie carrière d'avant 2025 compte à 50 %
    // (data/entraineurs-2025-26.json, champ « avant ») : les plus grands réels entrent à leur retraite, d'où des
    // entrées plus tôt qu'avant (0 après 10 saisons, 7 après 20 sans le passé). Borne : 12 après 20 saisons.
    expect(fin.pantheon).toBeLessThanOrEqual(12);
    // les anciens joueurs prennent peu à peu les postes
    expect(fin.partAnciensJoueurs).toBeGreaterThan(coachs[4].partAnciensJoueurs);
    expect(fin.partAnciensJoueurs).toBeGreaterThanOrEqual(0.15);
    expect(fin.partAnciensJoueurs).toBeLessThanOrEqual(0.5);
  });
});
