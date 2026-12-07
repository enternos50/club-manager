/**
 * Outils communs aux tests : chargement de la base, création de partie, clonage.
 */
import { creerPartie, type ConfigPartie, type EtatJeu } from '../src/index';
import { chargerBase } from '../src/outils/sim-cli';
import type { DonneesBase } from '../src/partie';

let base: DonneesBase | null = null;

export function base2025(): DonneesBase {
  base ??= chargerBase();
  return base;
}

export function nouvellePartie(config: Partial<ConfigPartie> = {}): EtatJeu {
  return creerPartie(base2025(), { graine: 'tests', mode: 'spectateur', ...config });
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
