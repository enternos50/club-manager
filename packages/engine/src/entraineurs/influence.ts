/**
 * Influence de l'entraîneur sur le terrain (préparée au lot 1, branchée au lot 2 dans la simulation de match
 * et la progression des joueurs). Fonctions pures, sans tirage.
 */
import { borner } from '../rng';
import type { Club, ClubId, EtatJeu, Joueur } from '../types';

/** Malus d'un club de l'ordinateur sans entraîneur (organisation moins efficace que le pire des coachs). */
export const BONUS_VACANT = -2;
/** Progression des joueurs d'un club sans entraîneur. */
export const PROGRESSION_VACANT = 0.97;

function clubDe(etat: EtatJeu, club: Club | ClubId | null): Club | null {
  if (!club) return null;
  return typeof club === 'string' ? etat.clubs[club] ?? null : club;
}

/**
 * Bonus de force (à ajouter à l'attaque et à la défense) : 0 pour un club humain ou une partie sans entraîneurs,
 * −2 pour un club vacant, sinon (compétence − 60) / 35 × 1,5 borné à ±1,5.
 */
export function bonusEntraineur(etat: EtatJeu, club: Club | ClubId): number {
  const c = clubDe(etat, club);
  if (!c || c.manager || !etat.entraineurs) return 0;
  const e = c.entraineur ? etat.entraineurs[c.entraineur] : null;
  if (!e) return BONUS_VACANT;
  return borner((e.competence - 60) / 35 * 1.5, -1.5, 1.5);
}

/**
 * Multiplicateur du gain de progression hebdomadaire d'un joueur (pas d'effet sur le déclin) : 1 sans club, en club
 * humain ou dans une partie sans entraîneurs ; 0,97 en club vacant ; sinon 1 ± 6 % selon la compétence
 * (± 12 % pour les 23 ans et moins chez un formateur).
 */
export function facteurProgression(etat: EtatJeu, club: Club | ClubId | null, j?: Joueur): number {
  const c = clubDe(etat, club);
  if (!c || c.manager || !etat.entraineurs) return 1;
  const e = c.entraineur ? etat.entraineurs[c.entraineur] : null;
  if (!e) return PROGRESSION_VACANT;
  const jeune = e.formateur && !!j && j.age <= 23;
  return 1 + borner((e.competence - 60) / 35, -1, 1) * 0.06 * (jeune ? 2 : 1);
}
