/**
 * Entraînement : programme d'équipe de la semaine, travail individuel (focus) et effets.
 *
 * - Les gains d'attributs sont petits et lents (stockés dans `joueur.bonusAttributs`, bornés à ±6,
 *   avec un retour progressif vers 0 : il faut continuer à travailler pour garder l'acquis).
 * - Le programme « équilibré » (celui de l'ordinateur) ne change aucun attribut.
 * - Le travail tactique donne jusqu'à +0,5 de force d'équipe (att et def).
 */
import { borner, rng } from '../rng';
import type { Club, EtatJeu, Joueur, JoueurId, ManagerId, ProgrammeEntrainement } from '../types';

export const BORNE_BONUS = 6;
/** gain hebdomadaire de base pour un attribut de poids 1 (avant âge, professionnalisme et saturation) */
export const GAIN_BASE = 0.03;
export const GAIN_FOCUS = 0.03;
/** part du bonus perdue chaque semaine */
export const OUBLI_HEBDO = 0.015;
export const BONUS_TACTIQUE_MAX = 0.5;

export const ATTRIBUTS_CHAMP = ['VIT', 'TIR', 'PAS', 'DRI', 'DEF', 'PHY'] as const;
export const ATTRIBUTS_GARDIEN = ['PLO', 'MAI', 'PIE', 'REF', 'VIT', 'PLA'] as const;

export interface InfoProgramme {
  id: ProgrammeEntrainement;
  nom: string;
  description: string;
  /** attributs travaillés (joueurs de champ) */
  champ: Record<string, number>;
  /** attributs travaillés (gardiens) */
  gardien: Record<string, number>;
  /** points d'énergie en plus (ou en moins) récupérés chaque jour */
  recuperation: number;
  /** multiplicateur du risque de blessure */
  risque: number;
  /** variation de forme chaque semaine */
  forme: number;
}

export const PROGRAMMES: Record<ProgrammeEntrainement, InfoProgramme> = {
  equilibre: {
    id: 'equilibre', nom: 'Équilibré', description: "Séances variées sans spécialisation : aucun effet particulier, aucun risque supplémentaire.",
    champ: {}, gardien: {}, recuperation: 0, risque: 1, forme: 0,
  },
  physique: {
    id: 'physique', nom: 'Physique', description: 'Vitesse et puissance. Les joueurs se fatiguent davantage et se blessent plus souvent.',
    champ: { PHY: 1, VIT: 0.6, DEF: 0.15 }, gardien: { VIT: 0.8, PLO: 0.5 }, recuperation: -0.9, risque: 1.15, forme: -0.05,
  },
  tactique: {
    id: 'tactique', nom: 'Tactique', description: "Placement, automatismes et coups de pied arrêtés : petit bonus de force d'équipe (jusqu'à +0,5) pour les prochains matchs.",
    champ: { PAS: 0.35, DEF: 0.35 }, gardien: { PLA: 0.6, PIE: 0.3 }, recuperation: -0.2, risque: 1, forme: 0,
  },
  technique: {
    id: 'technique', nom: 'Technique', description: 'Passes et dribbles : le jeu court progresse, sans fatigue particulière.',
    champ: { PAS: 1, DRI: 1 }, gardien: { PIE: 1 }, recuperation: -0.2, risque: 1, forme: 0,
  },
  finition: {
    id: 'finition', nom: 'Finition', description: 'Tirs, frappes et face-à-face : améliore le tir des attaquants et des milieux offensifs.',
    champ: { TIR: 1.2, PHY: 0.1 }, gardien: { REF: 0.5, PIE: 0.2 }, recuperation: -0.2, risque: 1, forme: 0,
  },
  defense: {
    id: 'defense', nom: 'Défense', description: 'Duels, replacement et interceptions : progression en défense, séances un peu rudes.',
    champ: { DEF: 1.2, PHY: 0.3 }, gardien: { REF: 1, MAI: 1, PLA: 1 }, recuperation: -0.2, risque: 1.05, forme: 0,
  },
  repos: {
    id: 'repos', nom: 'Repos', description: 'Semaine allégée : meilleure récupération, moins de blessures, forme en hausse. Aucune progression.',
    champ: {}, gardien: {}, recuperation: 1.5, risque: 0.8, forme: 0.2,
  },
};

export const LISTE_PROGRAMMES: ProgrammeEntrainement[] = ['equilibre', 'physique', 'tactique', 'technique', 'finition', 'defense', 'repos'];

export function programmeDe(club: Club | null | undefined): ProgrammeEntrainement {
  return club?.tactique.programme ?? 'equilibre';
}

export function attributsEntrainables(j: Joueur): readonly string[] {
  return j.ligne === 'G' ? ATTRIBUTS_GARDIEN : ATTRIBUTS_CHAMP;
}

function facteurAge(age: number): number {
  if (age <= 19) return 1.6;
  if (age <= 21) return 1.5;
  if (age <= 24) return 1.2;
  if (age <= 28) return 1;
  if (age <= 31) return 0.6;
  return 0.3;
}

/** Bonus de force d'équipe (ajouté à l'attaque et à la défense) : celui du club des titulaires. */
export function bonusTactiqueDesTitulaires(etat: EtatJeu, titulaires: JoueurId[]): number {
  const id = titulaires.map((t) => etat.joueurs[t]?.clubId).find(Boolean);
  return id ? etat.clubs[id]?.tactique.bonusTactique ?? 0 : 0;
}

export function totalBonus(j: Joueur): number {
  return Object.values(j.bonusAttributs ?? {}).reduce((s, x) => s + Math.abs(x), 0);
}

/** Entraînement de la semaine (appelé chaque lundi) : progression des attributs, oubli, travail tactique, forme. */
export function entrainementHebdo(etat: EtatJeu): void {
  const semaine = Math.floor(etat.jour / 7);
  for (const club of Object.values(etat.clubs)) {
    const prog = programmeDe(club);
    const t = club.tactique;
    t.bonusTactique = borner((t.bonusTactique ?? 0) + (prog === 'tactique' ? 0.25 : -0.25), 0, BONUS_TACTIQUE_MAX);
    if (prog === 'tactique' && t.bonusTactique > BONUS_TACTIQUE_MAX) t.bonusTactique = BONUS_TACTIQUE_MAX;
  }
  for (const j of Object.values(etat.joueurs)) {
    const club = j.clubId ? etat.clubs[j.clubId] : null;
    const prog = PROGRAMMES[programmeDe(club)];
    if (club && prog.forme !== 0) j.forme = borner(j.forme + prog.forme, -3, 3);
    if (!j.bonusAttributs && !j.focus && !Object.keys(prog.champ).length && !Object.keys(prog.gardien).length) continue;
    const b = (j.bonusAttributs ??= {});
    // oubli progressif
    for (const k of Object.keys(b)) {
      b[k] *= 1 - OUBLI_HEBDO;
      if (Math.abs(b[k]) < 0.03) delete b[k];
    }
    if (!club || j.blessure) { if (!Object.keys(b).length) delete j.bonusAttributs; continue; }
    const r = rng(etat.graine, 'entrainement-attr', semaine, j.id);
    const poids = j.ligne === 'G' ? prog.gardien : prog.champ;
    const fa = facteurAge(j.age) * j.traits.pro;
    let gagne = 0;
    const clefs = new Set([...Object.keys(poids), ...(j.focus ? [j.focus] : [])]);
    for (const k of clefs) {
      let g = GAIN_BASE * (poids[k] ?? 0) * fa * r.reel(0.7, 1.3);
      if (j.focus === k) g += GAIN_FOCUS * fa * (prog.id === 'repos' ? 0.5 : 1);
      if (g <= 0) continue;
      const actuel = b[k] ?? 0;
      g *= borner(1 - actuel / BORNE_BONUS, 0, 1);
      b[k] = borner(actuel + g, -BORNE_BONUS, BORNE_BONUS);
      gagne += g;
    }
    if (gagne > 0) {
      if (j.gainSaison?.saison !== etat.saison) j.gainSaison = { saison: etat.saison, total: 0 };
      j.gainSaison.total += gagne;
    }
    if (!Object.keys(b).length) delete j.bonusAttributs;
  }
}

// ───────────────────────── Commandes ─────────────────────────

export function definirProgramme(club: Club, programme: ProgrammeEntrainement): string | null {
  if (!PROGRAMMES[programme]) return "Programme d'entraînement inconnu.";
  club.tactique.programme = programme;
  return null;
}

export function definirFocus(j: Joueur, attribut: string | null): string | null {
  if (attribut !== null && !attributsEntrainables(j).includes(attribut)) return 'Attribut inconnu pour ce joueur.';
  j.focus = attribut;
  return null;
}

/** Joueurs d'un club avec un travail individuel ou un bonus (pour l'écran d'entraînement). */
export function resumeEntrainement(etat: EtatJeu, manager: ManagerId): { programme: ProgrammeEntrainement; bonusTactique: number } | null {
  const club = etat.managers[manager]?.club;
  if (!club) return null;
  const c = etat.clubs[club];
  return { programme: programmeDe(c), bonusTactique: c.tactique.bonusTactique ?? 0 };
}
