/**
 * Entraîneurs des clubs de l'ordinateur : constantes du lot 1 (carrière, marché, retraites, Panthéon).
 */
import type { CompId, PalierEntraineur, ProfilAmbition, StatsEntraineurs } from '../types';
import { CHAMPIONNATS, COUPES_NATIONALES } from '../competitions/creation';

/** Taille visée du vivier d'entraîneurs libres, en part du nombre de clubs. */
export const PART_LIBRES = 0.22;
/** Au-delà de ce nombre de retraités, les plus anciens sans palmarès sont oubliés (taille de la sauvegarde). */
export const MAX_RETRAITES = 500;
/** Âge au-delà duquel un vrai entraîneur n'est pas chargé (migration tardive) et où tout le monde s'arrête. */
export const AGE_MAX = 74;
/** Reconversions d'anciens joueurs au plus par saison. */
export const MAX_RECONVERSIONS = 14;
/** Rappel annuel de la réputation d'un coach en poste vers 0,5 × réputation du club + 0,5 × compétence. */
export const RAPPEL_REPUTATION = 0.15;
/** Multiplicateur de la probabilité de reconversion d'un joueur retraité (voir generation.ts). */
export const FACTEUR_RECONVERSION = 2;
/** Part du budget salarial qu'un club peut offrir à son entraîneur (indicatif, jamais débité). */
export const PART_BUDGET_COACH = 0.08;
/** Nouveaux coachs à nom inventé au plus par saison. */
export const MAX_INVENTES = 20;

export const LIBELLE_PALIER: Record<PalierEntraineur, string> = {
  mondial: 'Renommée mondiale',
  reconnu: 'Reconnu',
  prometteur: 'Jeune prometteur',
  experimente: 'Expérimenté',
  moyen: 'Moyen',
};

/** Multiplicateur des pertes de confiance de la direction (plus petit = plus patient). */
export const PATIENCE: Record<PalierEntraineur, number> = { mondial: 0.7, reconnu: 0.85, experimente: 1, prometteur: 1, moyen: 1.1 };
/** Confiance sous laquelle la direction peut licencier en cours de saison. */
export const SEUIL_LICENCIEMENT: Record<PalierEntraineur, number> = { mondial: 12, reconnu: 16, experimente: 19, prometteur: 19, moyen: 22 };
/** Probabilité d'un licenciement le 1er du mois quand la confiance est sous le seuil. */
export const PROBA_LICENCIEMENT = 0.5;

/** Poids de l'évaluation d'une offre : prestige, projet, salaire, stabilité. */
export const POIDS_AMBITION: Record<ProfilAmbition, { p: number; j: number; s: number; t: number }> = {
  carrieriste: { p: 0.45, j: 0.3, s: 0.2, t: 0.05 },
  equilibre: { p: 0.3, j: 0.3, s: 0.2, t: 0.2 },
  fidele: { p: 0.2, j: 0.25, s: 0.15, t: 0.4 },
};
/** Bonus du poste actuel (inertie) et écart minimal pour partir. */
export const INERTIE = 8;
export const ECART_DEPART = 5;
/** Manches de propositions par appel du marché. */
export const MANCHES = 3;

/** Salaire demandé (€/an) selon la réputation. */
export function demandeSalariale(reputation: number): number {
  return 0.15e6 + 10e6 * Math.pow(Math.max(0, reputation) / 100, 3);
}

/** Âge jusqu'auquel la compétence peut encore progresser (vers le potentiel). */
export const AGE_PROGRESSION = 55;

/** Départs à la retraite au plus en une saison. */
export const MAX_RETRAITES_SAISON = 28;

/** Probabilité de base de prendre sa retraite à la fin d'une saison. */
export function probaRetraiteAge(age: number): number {
  if (age >= AGE_MAX) return 1;
  if (age >= 71) return 0.5;
  if (age >= 68) return 0.3;
  if (age >= 65) return 0.15;
  if (age >= 60) return 0.06;
  if (age >= 55) return 0.02;
  return 0.003;
}

export const D1: CompId[] = ['L1', 'PL', 'LIGA', 'SA', 'BL'];

/** Points d'un titre (évolution, score de carrière). */
export function pointsTitre(comp: CompId): number {
  if (comp === 'LDC') return 15;
  if (comp === 'LE') return 8;
  if (comp === 'LC') return 5;
  if (estCoupeNationale(comp)) return 4;
  const ch = CHAMPIONNATS[comp];
  if (ch) return ch.division === 1 ? 10 : 3;
  return 0;
}

/** Titres « majeurs » (actualités de retraite) : championnat de D1 et coupes d'Europe. */
export function titreMajeur(comp: CompId): boolean {
  return comp === 'LDC' || comp === 'LE' || CHAMPIONNATS[comp]?.division === 1;
}

export function estCoupeNationale(comp: CompId): boolean {
  return Object.values(COUPES_NATIONALES).some((c) => c.id === comp);
}

export function statsVides(): StatsEntraineurs {
  return { changements: 0, licenciements: 0, retraites: 0, nouveaux: 0, refus: 0, joursVacance: 0, pourvus: 0, reconversions: 0, adjoints: 0, inventes: 0, actualites: 0 };
}

/** Part des points de titres d'avant 2025 (vraie carrière du fichier) comptée dans le score de carrière. */
export const POIDS_AVANT = 0.5;
