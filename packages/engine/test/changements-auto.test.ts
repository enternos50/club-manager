import { describe, expect, it } from 'vitest';
import { appliquerCommande, avancerJour, type EtatJeu, type EvenementMatch } from '../src/index';
import { nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';

/** Remplacements du club qui ne suivent pas une blessure, sur les premiers matchs joués. */
function changementsDeFatigue(auto: boolean): { fatigue: number; matchs: number } {
  const etat: EtatJeu = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'Test', club: PSG }] });
  if (!auto) expect(appliquerCommande(etat, 'm1', { type: 'tactique', changementsAuto: false }).ok).toBe(true);
  for (let i = 0; i < 100; i++) avancerJour(etat);
  const matchs = Object.values(etat.matchs).filter((m) => m.joue && (m.dom === PSG || m.ext === PSG));
  const fatigue = matchs.flatMap((m) => m.evenements.filter((e: EvenementMatch) => e.type === 'remplacement' && e.club === PSG
    && !m.evenements.some((b) => b.type === 'blessure' && b.joueur === e.remplace))).length;
  return { fatigue, matchs: matchs.length };
}

describe('changements automatiques', () => {
  it("l'adjoint remplace les fatigués par défaut, et plus du tout quand on le désactive", () => {
    const avec = changementsDeFatigue(true);
    const sans = changementsDeFatigue(false);
    expect(avec.matchs).toBeGreaterThan(3);
    expect(sans.matchs).toBeGreaterThan(3);
    expect(avec.fatigue).toBeGreaterThan(0);
    expect(sans.fatigue).toBe(0);
  });
});
