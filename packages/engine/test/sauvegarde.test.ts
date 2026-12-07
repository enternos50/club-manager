import { describe, expect, it } from 'vitest';
import { avancerJour, deserialiser, serialiser } from '../src/index';
import { nouvellePartie } from './aide';

describe('sauvegarde et déterminisme', () => {
  it('une partie rechargée continue exactement comme l’originale', () => {
    const etat = nouvellePartie({ graine: 'sauvegarde' });
    for (let i = 0; i < 50; i++) avancerJour(etat); // mi-août : mercato et premiers matchs
    const copie = deserialiser(serialiser(etat));
    for (let i = 0; i < 40; i++) { avancerJour(etat); avancerJour(copie); }
    expect(serialiser(copie)).toBe(serialiser(etat));
    expect(Object.values(etat.matchs).filter((m) => m.joue).length).toBeGreaterThan(100);
  });

  it('même graine = même partie ; graine différente = partie différente', () => {
    const a = nouvellePartie({ graine: 'x' }), b = nouvellePartie({ graine: 'x' }), c = nouvellePartie({ graine: 'y' });
    for (let i = 0; i < 60; i++) { avancerJour(a); avancerJour(b); avancerJour(c); }
    expect(serialiser(a)).toBe(serialiser(b));
    expect(serialiser(a)).not.toBe(serialiser(c));
  });

  it('refuse une sauvegarde invalide', () => {
    expect(() => deserialiser('{"pas":"une partie"}')).toThrow();
  });
});
