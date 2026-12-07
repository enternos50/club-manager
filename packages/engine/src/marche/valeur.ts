/**
 * Valeur marchande et salaires.
 */
import { ECONOMIE } from '../reglages';
import { arrondiMarche } from '../util';
import type { Club, EtatJeu, Joueur } from '../types';

/** Poids du potentiel estimé dans la valeur selon l'âge. */
function poidsPotentiel(age: number): number {
  if (age <= 19) return 0.6;
  if (age <= 21) return 0.5;
  if (age <= 23) return 0.3;
  if (age <= 25) return 0.15;
  return 0;
}

function facteurAge(age: number): number {
  if (age <= 29) return 1;
  return [0.75, 0.6, 0.45, 0.3, 0.2, 0.15, 0.1][Math.min(age - 30, 6)];
}

/** Potentiel tel que le « marché » le perçoit (plafond réel + erreur publique). */
export function plafondPercu(j: Joueur): number {
  return Math.max(j.note, j.plafond + j.biaisMarche);
}

export function noteValeur(j: Joueur): number {
  return j.note + poidsPotentiel(j.age) * (plafondPercu(j) - j.note);
}

export function calculerValeur(j: Joueur, saison: number): number {
  let v = 35e6 * Math.exp((noteValeur(j) - 80) / 6.5) * facteurAge(j.age);
  if (j.contrat) {
    const restant = j.contrat.fin - saison; // 0 = dernière saison
    v *= restant <= 0 ? 0.45 : restant === 1 ? 0.7 : restant === 2 ? 0.88 : 1;
  } else {
    v *= 0.35;
  }
  v *= 0.85 + 0.15 * Math.min(1, j.tempsJeu / 0.6);
  v *= 1 + 0.03 * j.forme;
  if (j.blessure && j.blessure.jours > 60) v *= 0.8;
  if (j.historiqueBlessures.length >= 3) v *= 0.9;
  return Math.max(10_000, arrondiMarche(v));
}

export function facteurEconomique(club: Club | null): (typeof ECONOMIE)[string] {
  if (!club) return ECONOMIE.INV;
  return ECONOMIE[club.ligue ?? 'INV'] ?? ECONOMIE.INV;
}

/** Salaire annuel « normal » pour un joueur dans un club donné. */
export function salaireMarche(j: Joueur, club: Club | null): number {
  const f = facteurEconomique(club).salaire;
  let s = 1.2e6 * Math.exp((j.note - 80) / 7) * f;
  if (j.age <= 21) s *= 0.75 + 0.02 * Math.max(0, plafondPercu(j) - j.note);
  if (j.age >= 32) s *= 0.85;
  const min = f >= 0.8 ? 120_000 : f >= 0.4 ? 50_000 : 25_000;
  return arrondiMarche(Math.max(min, s));
}

export function mettreAJourValeurs(etat: EtatJeu): void {
  for (const j of Object.values(etat.joueurs)) j.valeur = calculerValeur(j, etat.saison);
}
