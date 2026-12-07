import { describe, expect, it } from 'vitest';
import { borner, hacher, rng, Rng } from '../src/rng';
import { ecartType, moyenne } from './aide';

const suite = (r: Rng, n = 20) => Array.from({ length: n }, () => r.suivant());

describe('Rng déterministe', () => {
  it('même graine et mêmes clés → même suite', () => {
    expect(suite(rng('g', 'match', 12))).toEqual(suite(rng('g', 'match', 12)));
    expect(suite(new Rng(42, 'a'))).toEqual(suite(rng(42, 'a')));
  });

  it('clés ou graines différentes → suites différentes', () => {
    expect(suite(rng('g', 'match', 12))).not.toEqual(suite(rng('g', 'match', 13)));
    expect(suite(rng('g', 'a'))).not.toEqual(suite(rng('h', 'a')));
    expect(hacher('a', 1)).toBe(hacher('a', 1));
    expect(hacher('a', 1)).not.toBe(hacher('a', 2));
  });

  it('suivant dans [0, 1[ et à peu près uniforme', () => {
    const xs = suite(rng('u'), 20000);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    expect(moyenne(xs)).toBeCloseTo(0.5, 1);
  });

  it('entier respecte les bornes incluses et les atteint', () => {
    const r = rng('entier');
    const vus = new Set<number>();
    for (let i = 0; i < 5000; i++) {
      const x = r.entier(3, 7);
      expect(Number.isInteger(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(3);
      expect(x).toBeLessThanOrEqual(7);
      vus.add(x);
    }
    expect([...vus].sort()).toEqual([3, 4, 5, 6, 7]);
  });

  it.each([0.5, 1.5, 3])('poisson : moyenne ≈ lambda (%s)', (lambda) => {
    const r = rng('poisson', lambda);
    const xs = Array.from({ length: 20000 }, () => r.poisson(lambda));
    expect(moyenne(xs)).toBeGreaterThan(lambda * 0.96);
    expect(moyenne(xs)).toBeLessThan(lambda * 1.04);
    // variance ≈ lambda
    expect(ecartType(xs) ** 2).toBeGreaterThan(lambda * 0.9);
    expect(ecartType(xs) ** 2).toBeLessThan(lambda * 1.1);
  });

  it('normal : moyenne et écart-type', () => {
    const r = rng('normal');
    const xs = Array.from({ length: 20000 }, () => r.normal(10, 2));
    expect(moyenne(xs)).toBeCloseTo(10, 1);
    expect(ecartType(xs)).toBeGreaterThan(1.94);
    expect(ecartType(xs)).toBeLessThan(2.06);
  });

  it('logNormale : médiane ≈ paramètre', () => {
    const r = rng('ln');
    const xs = Array.from({ length: 10001 }, () => r.logNormale(9, 0.5)).sort((a, b) => a - b);
    expect(xs[5000]).toBeGreaterThan(8.5);
    expect(xs[5000]).toBeLessThan(9.5);
  });

  it('indicePondere respecte les poids, melanger garde les éléments', () => {
    const r = rng('pondere');
    const compte = [0, 0, 0];
    for (let i = 0; i < 10000; i++) compte[r.indicePondere([1, 0, 3])]++;
    expect(compte[1]).toBe(0);
    expect(compte[2] / compte[0]).toBeGreaterThan(2.6);
    expect(compte[2] / compte[0]).toBeLessThan(3.4);
    const l = [1, 2, 3, 4, 5, 6];
    expect([...rng('m').melanger([...l])].sort()).toEqual(l);
  });

  it('borner', () => {
    expect(borner(5, 0, 3)).toBe(3);
    expect(borner(-1, 0, 3)).toBe(0);
    expect(borner(2, 0, 3)).toBe(2);
  });
});
