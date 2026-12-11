/**
 * Outils communs aux tests : chargement de la base, création de partie, clonage.
 */
import { creerPartie, type ConfigPartie, type EntraineurReel, type EtatJeu } from '../src/index';
import { chargerBase, chargerEntraineurs } from '../src/outils/sim-cli';
import type { DonneesBase } from '../src/partie';

let base: DonneesBase | null = null;
let reels: EntraineurReel[] | null = null;

export function base2025(): DonneesBase {
  base ??= chargerBase();
  return base;
}

/** Vrais entraîneurs 2025-26 (data/entraineurs-2025-26.json). */
export function entraineurs2025(): EntraineurReel[] {
  reels ??= chargerEntraineurs() ?? [];
  return reels;
}

export function nouvellePartie(config: Partial<ConfigPartie> = {}): EtatJeu {
  return creerPartie(base2025(), { graine: 'tests', mode: 'spectateur', ...config }, entraineurs2025());
}

export function cloner<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

export function moyenne(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

export function ecartType(xs: number[]): number {
  const m = moyenne(xs);
  return Math.sqrt(moyenne(xs.map((x) => (x - m) ** 2)));
}
