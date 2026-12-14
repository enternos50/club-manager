/**
 * Ce que voit un manager humain : une estimation du potentiel avec une marge,
 * qui se resserre avec la connaissance du joueur (supervision, temps passé au club).
 */
import { PROGRESSION } from '../reglages';
import { borner, rng } from '../rng';
import type { ClubId, EtatJeu, Joueur } from '../types';
import { connaissanceDe } from './evolution';

export interface Estimation {
  type: 'potentiel' | 'projection';
  min: number;
  max: number;
  /** projection à deux saisons pour les joueurs en fin de carrière */
  connaissance: number;
}

export function projection(j: Joueur, saisons = 2): number {
  let n = j.note;
  for (let i = 0; i < saisons; i++) n -= PROGRESSION.declin(j.age + i, j.ligne) / j.traits.physique;
  return n;
}

export function estimation(etat: EtatJeu, clubId: ClubId, j: Joueur): Estimation {
  const conn = connaissanceDe(etat, clubId, j);
  const incertitude = 1 - conn / 100;
  // borné sous la marge : une meilleure connaissance resserre la fourchette sans jamais sortir de la précédente,
  // et le vrai potentiel reste toujours dedans
  const biais = borner(rng(etat.graine, 'biais', clubId, j.id).normal(0, 3.5), -6.5, 6.5) * incertitude;
  const marge = 1.5 + 8 * incertitude;
  if (j.age >= 29) {
    const p = projection(j) + biais * 0.3;
    const m = 1 + 2 * incertitude;
    return { type: 'projection', min: Math.round(p - m), max: Math.round(Math.min(j.note, p + m)), connaissance: conn };
  }
  const centre = j.plafond + biais;
  const min = Math.max(Math.round(j.note), Math.round(centre - marge));
  const max = Math.max(min, Math.min(PROGRESSION.plafondMax, Math.round(centre + marge)));
  return { type: 'potentiel', min, max, connaissance: conn };
}

/** Supervision d'un joueur : la connaissance augmente nettement. */
export function superviser(etat: EtatJeu, clubId: ClubId, j: Joueur): number {
  const club = etat.clubs[clubId];
  const gain = 25 + 6 * club.installations.recrutement;
  j.connaissance[clubId] = Math.min(100, connaissanceDe(etat, clubId, j) + gain);
  return j.connaissance[clubId];
}
