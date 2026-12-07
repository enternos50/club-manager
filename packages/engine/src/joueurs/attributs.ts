/**
 * Attributs « de carte » d'un joueur (vitesse, tir, passe, dribble, défense, physique).
 *
 * Le moteur ne raisonne qu'avec la note globale et le poste : ces attributs en sont déduits,
 * de façon stable pour un joueur donné (même joueur = mêmes attributs), pour l'affichage
 * et pour la mise en scène du match en 2D. Ils ne changent pas les résultats.
 */
import { borner, rng } from '../rng';
import type { Joueur } from '../types';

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

export function attributsCarte(j: Joueur): AttributsCarte {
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
