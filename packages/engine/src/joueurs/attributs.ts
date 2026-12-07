/**
 * Attributs « de carte » d'un joueur (vitesse, tir, passe, dribble, défense, physique).
 *
 * Ils sont déduits de la note globale et du poste, de façon stable pour un joueur donné (même joueur =
 * mêmes attributs), avec l'âge et une part individuelle. Ils comptent dans les résultats : le profil d'un
 * joueur pour la ligne où il joue (bonusProfil) s'ajoute à sa note effective, le tir pèse dans le choix
 * des buteurs et la passe dans celui des passeurs.
 */
import { borner, rng } from '../rng';
import type { Joueur, Ligne } from '../types';

export type CleAttribut = 'VIT' | 'TIR' | 'PAS' | 'DRI' | 'DEF' | 'PHY';
export type CleAttributGardien = 'PLO' | 'MAI' | 'PIE' | 'REF' | 'VIT' | 'PLA';

export interface AttributsCarte {
  gardien: boolean;
  /** six attributs dans l'ordre d'affichage */
  valeurs: [string, number][];
}

/** Écart de chaque attribut par rapport à la note, selon le poste principal. */
const PROFILS: Record<string, Record<CleAttribut, number>> = {
  CB: { VIT: -8, TIR: -25, PAS: -8, DRI: -14, DEF: 4, PHY: 3 },
  LB: { VIT: 3, TIR: -18, PAS: -3, DRI: -4, DEF: 0, PHY: -3 },
  RB: { VIT: 3, TIR: -18, PAS: -3, DRI: -4, DEF: 0, PHY: -3 },
  LWB: { VIT: 5, TIR: -15, PAS: -2, DRI: -2, DEF: -3, PHY: -3 },
  RWB: { VIT: 5, TIR: -15, PAS: -2, DRI: -2, DEF: -3, PHY: -3 },
  CDM: { VIT: -8, TIR: -12, PAS: 0, DRI: -5, DEF: 1, PHY: 2 },
  CM: { VIT: -5, TIR: -6, PAS: 3, DRI: 0, DEF: -8, PHY: -3 },
  CAM: { VIT: -2, TIR: -2, PAS: 3, DRI: 3, DEF: -28, PHY: -10 },
  LM: { VIT: 5, TIR: -6, PAS: 0, DRI: 2, DEF: -22, PHY: -10 },
  RM: { VIT: 5, TIR: -6, PAS: 0, DRI: 2, DEF: -22, PHY: -10 },
  LW: { VIT: 7, TIR: -3, PAS: -2, DRI: 4, DEF: -32, PHY: -12 },
  RW: { VIT: 7, TIR: -3, PAS: -2, DRI: 4, DEF: -32, PHY: -12 },
  ST: { VIT: 2, TIR: 3, PAS: -8, DRI: -1, DEF: -35, PHY: 2 },
  CF: { VIT: 0, TIR: 2, PAS: -2, DRI: 2, DEF: -32, PHY: -4 },
};
const PROFIL_GARDIEN: Record<CleAttributGardien, number> = { PLO: 1, MAI: -1, PIE: -8, REF: 2, VIT: -18, PLA: 0 };

const ORDRE: CleAttribut[] = ['VIT', 'TIR', 'PAS', 'DRI', 'DEF', 'PHY'];
const ORDRE_GARDIEN: CleAttributGardien[] = ['PLO', 'MAI', 'PIE', 'REF', 'VIT', 'PLA'];

const cache = new Map<string, AttributsCarte>();

export function attributsCarte(j: Joueur): AttributsCarte {
  const cle = `${j.id}|${j.note}|${j.age}|${j.ligne}|${j.postes[0]}`;
  let a = cache.get(cle);
  if (!a) {
    if (cache.size > 20000) cache.clear();
    a = calculerAttributs(j);
    cache.set(cle, a);
  }
  return a;
}

function calculerAttributs(j: Joueur): AttributsCarte {
  const r = rng('attributs', j.id);
  const note = j.note;
  // la vitesse baisse avec l'âge, le physique monte jusqu'à 30 ans
  const age = j.age;
  const ajustAge = (cle: string) =>
    cle === 'VIT' ? -Math.max(0, age - 28) * 1.2 + Math.max(0, 22 - age) * 0.6 : cle === 'PHY' ? (age < 21 ? -(21 - age) * 1.5 : age <= 31 ? 1 : 0) : 0;
  const borne = (x: number) => Math.round(borner(x, 20, 99));
  if (j.ligne === 'G') {
    return { gardien: true, valeurs: ORDRE_GARDIEN.map((c) => [c, borne(note + PROFIL_GARDIEN[c] + ajustAge(c) + r.normal(0, 2.5))]) };
  }
  const profil = PROFILS[j.postes[0]] ?? PROFILS.CM;
  return { gardien: false, valeurs: ORDRE.map((c) => [c, borne(note + profil[c] + ajustAge(c) + r.normal(0, 3))]) };
}

/** Accès direct à un attribut (0-99), utile à la mise en scène du match. */
export function attribut(j: Joueur, cle: CleAttribut): number {
  const a = attributsCarte(j);
  return a.valeurs.find(([c]) => c === cle)?.[1] ?? j.note;
}

/** Poids des attributs selon la ligne jouée. */
const POIDS_LIGNE: Record<Exclude<Ligne, 'G'>, Partial<Record<CleAttribut, number>>> = {
  D: { DEF: 0.45, PHY: 0.25, VIT: 0.15, PAS: 0.15 },
  M: { PAS: 0.4, DRI: 0.2, DEF: 0.15, PHY: 0.15, VIT: 0.1 },
  A: { TIR: 0.4, DRI: 0.2, VIT: 0.2, PHY: 0.1, PAS: 0.1 },
};
/** Poste de référence de chaque ligne : un joueur « type » à ce poste a un bonus nul. */
const REFERENCE: Record<Exclude<Ligne, 'G'>, string> = { D: 'CB', M: 'CM', A: 'ST' };
const BONUS_MAX = 4;

/**
 * Bonus (ou malus) de profil d'un joueur pour une ligne : écart entre ses attributs pondérés pour cette
 * ligne et ceux d'un joueur type de même note, borné à ±4. Un buteur au tir supérieur à sa note, un
 * défenseur rapide et costaud, un gardien aux grands réflexes : bonus ; un joueur vieillissant et lent : malus.
 */
export function bonusProfil(j: Joueur, ligne: Ligne = j.ligne): number {
  const a = attributsCarte(j);
  const v = (c: string) => a.valeurs.find(([k]) => k === c)?.[1] ?? j.note;
  if (ligne === 'G') {
    if (!a.gardien) return 0;
    const score = 0.35 * v('REF') + 0.25 * v('PLO') + 0.25 * v('PLA') + 0.15 * v('MAI');
    const attendu = j.note + 0.35 * PROFIL_GARDIEN.REF + 0.25 * PROFIL_GARDIEN.PLO + 0.25 * PROFIL_GARDIEN.PLA + 0.15 * PROFIL_GARDIEN.MAI;
    return borner(score - attendu, -BONUS_MAX, BONUS_MAX);
  }
  if (a.gardien) return 0;
  const poids = POIDS_LIGNE[ligne];
  // référence : le profil type de son propre poste quand il joue dans sa ligne (seules ses particularités
  // comptent : âge, points forts, points faibles), sinon le poste type de la ligne jouée
  const ref = (ligne === j.ligne ? PROFILS[j.postes[0]] : undefined) ?? PROFILS[REFERENCE[ligne]];
  let score = 0, attendu = 0;
  for (const [c, w] of Object.entries(poids) as [CleAttribut, number][]) { score += w * v(c); attendu += w * (j.note + ref[c]); }
  return borner(score - attendu, -BONUS_MAX, BONUS_MAX);
}
