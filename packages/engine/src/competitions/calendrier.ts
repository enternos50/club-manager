/**
 * Dates d'une saison : week-ends de championnat, semaines européennes, tours de coupe.
 */
import { jourDe, prochainJourSemaine } from '../dates';
import type { Rng } from '../rng';
import type { ClubId } from '../types';

const SAMEDI = 6, MARDI = 2, MERCREDI = 3, JEUDI = 4;

export function weekEndsSaison(s: number): number[] {
  const debut = prochainJourSemaine(jourDe(s, 8, 9), SAMEDI);
  const fin = jourDe(s + 1, 5, 23);
  const treves = [
    prochainJourSemaine(jourDe(s, 9, 6), SAMEDI),
    prochainJourSemaine(jourDe(s, 10, 11), SAMEDI),
    prochainJourSemaine(jourDe(s, 11, 15), SAMEDI),
    prochainJourSemaine(jourDe(s + 1, 3, 21), SAMEDI),
  ];
  const res: number[] = [];
  for (let j = debut; j <= fin; j += 7) if (!treves.includes(j)) res.push(j);
  return res;
}

const MILIEUX_SEMAINE: [number, number, number][] = [
  [0, 8, 26], [0, 9, 16], [0, 9, 30], [0, 10, 21], [0, 11, 4], [0, 11, 25], [0, 12, 9], [0, 12, 30],
  [1, 1, 20], [1, 2, 17], [1, 3, 10], [1, 4, 7], [1, 4, 14], [1, 2, 10],
];

/** Dates des journées d'un championnat de `n` journées. */
export function datesChampionnat(s: number, n: number): number[] {
  const we = weekEndsSaison(s);
  if (n <= we.length) {
    if (n === we.length) return we;
    // On répartit les journées sur les week-ends disponibles.
    return Array.from({ length: n }, (_, i) => we[Math.round((i * (we.length - 1)) / (n - 1))]);
  }
  const extra = n - we.length;
  const choisis = MILIEUX_SEMAINE.slice(0, extra).map(([a, m, d]) => prochainJourSemaine(jourDe(s + a, m, d), MARDI));
  return [...we, ...choisis].sort((a, b) => a - b);
}

const sem = (s: number, a: number, m: number, d: number, js: number) => prochainJourSemaine(jourDe(s + a, m, d), js);

export function datesEurope(s: number, comp: 'LDC' | 'LE' | 'LC') {
  const js = comp === 'LDC' ? MARDI : JEUDI;
  const phase = comp === 'LC'
    ? [[0, 10, 1], [0, 10, 22], [0, 11, 5], [0, 11, 26], [0, 12, 10], [0, 12, 17]]
    : [[0, 9, 15], [0, 9, 29], [0, 10, 20], [0, 11, 3], [0, 11, 24], [0, 12, 8], [1, 1, 19], [1, 1, 26]];
  return {
    phase: phase.map(([a, m, d]) => sem(s, a, m, d, js)),
    barrages: [sem(s, 1, 2, 16, js), sem(s, 1, 2, 23, js)],
    huitiemes: [sem(s, 1, 3, 9, js), sem(s, 1, 3, 16, js)],
    quarts: [sem(s, 1, 4, 6, js), sem(s, 1, 4, 13, js)],
    demies: [sem(s, 1, 4, 27, js), sem(s, 1, 5, 4, js)],
    finale: comp === 'LDC' ? jourDe(s + 1, 5, 30) : comp === 'LE' ? jourDe(s + 1, 5, 20) : jourDe(s + 1, 5, 27),
  };
}

export function datesCoupeNationale(s: number): number[] {
  return [
    sem(s, 0, 9, 22, MERCREDI), sem(s, 0, 10, 27, MERCREDI), sem(s, 1, 1, 12, MERCREDI),
    sem(s, 1, 2, 2, MERCREDI), sem(s, 1, 3, 2, MERCREDI), sem(s, 1, 4, 20, MERCREDI),
  ];
}

export function datesBarrage(s: number): [number, number] {
  return [jourDe(s + 1, 5, 28), jourDe(s + 1, 5, 31)];
}

export function jourFinSaison(s: number): number {
  return jourDe(s + 1, 6, 3);
}

/**
 * Calendrier aller-retour par la méthode du cercle.
 * Renvoie la liste des journées ; chaque journée est une liste de [domicile, extérieur].
 */
export function rondes(clubs: ClubId[], r: Rng): [ClubId, ClubId][][] {
  const equipes = r.melanger([...clubs]);
  if (equipes.length % 2) equipes.push('__exempt__');
  const n = equipes.length;
  const aller: [ClubId, ClubId][][] = [];
  const liste = [...equipes];
  for (let k = 0; k < n - 1; k++) {
    const journee: [ClubId, ClubId][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = liste[i], b = liste[n - 1 - i];
      if (a === '__exempt__' || b === '__exempt__') continue;
      const inverser = i === 0 ? k % 2 === 1 : i % 2 === 1;
      journee.push(inverser ? [b, a] : [a, b]);
    }
    aller.push(journee);
    liste.splice(1, 0, liste.pop()!);
  }
  const retour = aller.map((j) => j.map(([a, b]) => [b, a] as [ClubId, ClubId]));
  return [...aller, ...retour];
}
