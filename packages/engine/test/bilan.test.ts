import { describe, expect, it } from 'vitest';
import { avancerJour, bilanFinSaison, enIntersaison, jourFinSaison, messagesPour } from '../src/index';
import { debutSaison } from '../src/dates';
import { nouvellePartie } from './aide';

describe('bilan de fin de saison', () => {
  it('après le dernier jour du championnat : classement, résumé, jeunes ; puis récapitulatif de l\'académie fin août', () => {
    const etat = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'T', club: 'paris-saint-germain' }] });
    const saison = etat.saison;
    while (etat.jour <= jourFinSaison(saison)) {
      expect(enIntersaison(etat)).toBe(false);
      avancerJour(etat);
    }
    expect(enIntersaison(etat)).toBe(true);
    const b = bilanFinSaison(etat, 'm1')!;
    expect(b.saison).toBe(saison);
    expect(b.comp).toBe('L1');
    expect(b.rang).toBeGreaterThan(0);
    expect(b.classement.length).toBe(b.nbClubs);
    expect(b.matchs.joues).toBeGreaterThanOrEqual(34);
    expect(b.matchs.v + b.matchs.n + b.matchs.d).toBe(b.matchs.joues);
    expect(b.objectif).toBeTruthy();
    expect(b.buteur?.buts).toBeGreaterThan(0);
    for (const y of b.jeunes) expect(y.devenir === 'reste').toBe(!y.finFormation);

    // jusqu'à fin août : les jeunes en fin de formation sont fixés, un seul message récapitulatif
    while (etat.jour < debutSaison(saison + 1) + 62) avancerJour(etat);
    expect(enIntersaison(etat)).toBe(false);
    const recap = messagesPour(etat, 'm1').filter((m) => m.cle === `academie-bilan:${saison + 1}`);
    expect(recap.length).toBeLessThanOrEqual(1);
    expect(messagesPour(etat, 'm1').some((m) => m.sujet.endsWith('quitte le centre') || m.sujet.endsWith("intègre l'équipe première"))).toBe(false);
  });
});
