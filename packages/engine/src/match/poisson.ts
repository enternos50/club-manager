/**
 * Modèle de buts du match : intensités (loi de Poisson) d'après les forces, cotes exactes.
 * Séparé de la simulation pour servir aussi aux entraîneurs de l'ordinateur (évaluation de leurs options).
 */
import type { Force } from '../club/compo';
import { MATCH } from '../reglages';
import { borner } from '../rng';

/** Buts attendus sur un match entier : [domicile, extérieur]. */
export function lambdas(fd: Force, fe: Force, neutre: boolean): [number, number] {
  const bd = neutre ? MATCH.baseNeutre : MATCH.baseDomicile;
  const be = neutre ? MATCH.baseNeutre : MATCH.baseExterieur;
  const ld = bd * Math.exp((fd.att - fe.def) / MATCH.diviseur);
  const le = be * Math.exp((fe.att - fd.def) / MATCH.diviseur);
  return [borner(ld, MATCH.lambdaMin, MATCH.lambdaMax), borner(le, MATCH.lambdaMin, MATCH.lambdaMax)];
}

export function poissonPmf(l: number, k: number): number {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
}

/** Probabilités exactes victoire / nul / défaite du club à domicile. */
export function cotes(ld: number, le: number): [number, number, number] {
  let v = 0, n = 0, d = 0;
  for (let a = 0; a <= 12; a++) {
    const pa = poissonPmf(ld, a);
    for (let b = 0; b <= 12; b++) {
      const p = pa * poissonPmf(le, b);
      if (a > b) v += p; else if (a === b) n += p; else d += p;
    }
  }
  const t = v + n + d;
  return [v / t, n / t, d / t];
}
