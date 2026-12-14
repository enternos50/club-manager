/**
 * Évolution des joueurs : énergie (chaque jour), progression et vieillissement (chaque semaine),
 * évolution du potentiel (chaque mois), connaissance des recruteurs.
 */
import { PROGRAMMES } from '../club/entrainement';
import { facteurPretJeune } from '../club/pret-jeunes';
import { facteurProgression } from '../entraineurs/influence';
import { ENERGIE, PROGRESSION } from '../reglages';
import { borner, rng } from '../rng';
import type { Club, EtatJeu, Joueur } from '../types';
import { blesser, probaBlessureJour } from './blessures';

export function recuperationJour(etat: EtatJeu): void {
  for (const j of Object.values(etat.joueurs)) {
    const club = j.clubId ? etat.clubs[j.clubId] : null;
    let rec = ENERGIE.recuperationJour + (j.age < 24 ? 0.5 : 0) - (j.age > 31 ? 0.5 : 0);
    if (club) {
      if (club.tactique.entrainement === 'repos') rec += ENERGIE.bonusRepos;
      if (club.tactique.entrainement === 'intensif') rec += ENERGIE.malusIntensif;
      rec += PROGRAMMES[club.tactique.programme ?? 'equilibre'].recuperation;
    } else rec += 1;
    j.energie = Math.min(100, j.energie + rec * j.traits.physique);
    if (j.blessure && j.blessure.jusqua <= etat.jour) {
      j.blessure = null;
      j.energie = Math.min(j.energie, 80);
    }
  }
}

/** Blessures à l'entraînement de la semaine (joueurs sous contrat, non blessés). */
export function blessuresEntrainement(etat: EtatJeu): void {
  const r = rng(etat.graine, 'entrainement', etat.jour);
  for (const j of Object.values(etat.joueurs)) {
    if (!j.clubId || j.blessure) continue;
    if (r.chance(7 * probaBlessureJour(etat, j))) blesser(etat, j, rng(etat.graine, 'blessure-ent', etat.jour, j.id), 'entrainement');
  }
}

function facteurEntrainement(club: Club | null): number {
  if (!club) return 0.8;
  return club.tactique.entrainement === 'intensif' ? 1.12 : club.tactique.entrainement === 'repos' ? 0.9 : 1;
}

/** Progression hebdomadaire (1/52 de l'évolution annuelle). */
export function progressionHebdo(etat: EtatJeu): void {
  const semaine = Math.floor(etat.jour / 7);
  for (const j of Object.values(etat.joueurs)) {
    const r = rng(etat.graine, 'prog', semaine, j.id);
    const club = j.clubId ? etat.clubs[j.clubId] : null;
    const k = PROGRESSION.k(j.age);
    if (k > 0 && j.plafond > j.note) {
      // les plus jeunes jouent aussi avec la réserve : le banc pénalise moins
      // jeune de l'académie prêté : sa progression dépend nettement de son vrai temps de jeu
      const fTJ = j.pret?.academie ? facteurPretJeune(j.tempsJeu) : j.age <= 21 ? 0.55 + 0.45 * j.tempsJeu : 0.35 + 0.65 * j.tempsJeu;
      const fForm = j.age <= 21 && club && !j.pret?.academie ? 0.9 + 0.05 * club.installations.formation : 1;
      const fNiv = !j.pret?.academie && club && club.ligue && ['L2', 'CH', 'LIGA2', 'SB', 'BL2'].includes(club.ligue) && j.plafond > 76 ? 0.92 : 1;
      // entraîneur d'un club de l'ordinateur : ± 6 % (± 12 % pour les jeunes chez un formateur) ; rien pour un club humain
      const fCoach = facteurProgression(etat, club, j);
      const gain = (k * (j.plafond - j.note) / 52) * fTJ * fForm * fNiv * facteurEntrainement(club) * fCoach * j.traits.pro * r.reel(0.5, 1.5);
      j.note = Math.min(j.plafond, j.note + gain);
    }
    const declin = PROGRESSION.declin(j.age, j.ligne);
    if (declin > 0) {
      const d = (declin / 52) / j.traits.physique * r.reel(0.6, 1.4);
      j.note = Math.max(35, j.note - d);
      j.plafond = Math.min(j.plafond, j.note + 0.5);
    }
    j.note = Math.min(PROGRESSION.noteMax, j.note);
    // le moral revient lentement vers une valeur d'équilibre
    j.moral += (60 - j.moral) * 0.05;
  }
}

/** Évolution mensuelle du potentiel caché des joueurs jeunes. */
export function evolutionPotentielMensuelle(etat: EtatJeu): void {
  const mois = Math.floor(etat.jour / 30);
  for (const j of Object.values(etat.joueurs)) {
    if (j.age > 24) continue;
    const r = rng(etat.graine, 'pot', mois, j.id);
    const club = j.clubId ? etat.clubs[j.clubId] : null;
    let d = r.normal(0, 0.35);
    if (j.tempsJeu > 0.6 && j.perf > 0.15) d += 0.1;
    if (j.tempsJeu > 0.75) d += 0.03;
    // plus le plafond est haut, plus il est difficile de le repousser
    if (d > 0 && j.plafond > 85) d *= 0.4;
    if (j.tempsJeu < 0.25 && j.age >= 19 && j.age < 23) {
      j.moisBanc += 1;
      if (j.moisBanc > 6) d -= 0.2;
    } else j.moisBanc = Math.max(0, j.moisBanc - 1);
    if (club) d += 0.05 * (club.installations.formation - 3) * (j.age <= 20 ? 1 : 0.4);
    if (j.traits.pro < 0.85) d -= 0.1;
    j.plafond = borner(j.plafond + d, j.note, PROGRESSION.plafondMax);
  }
}

/** Les recruteurs des clubs humains connaissent mieux leurs joueurs et ceux qu'ils affrontent. */
export function connaissanceMensuelle(etat: EtatJeu): void {
  const humains = Object.values(etat.clubs).filter((c) => c.manager);
  for (const c of humains) {
    for (const id of c.effectif) {
      const j = etat.joueurs[id];
      // partir de ce que le club sait déjà : la connaissance ne recule jamais (sinon la fourchette s'élargirait)
      if (j) j.connaissance[c.id] = Math.min(100, connaissanceDe(etat, c.id, j) + 15);
    }
  }
}

/** Connaissance de départ qu'un club a d'un joueur. */
export function connaissanceDe(etat: EtatJeu, clubId: string, j: Joueur): number {
  if (j.connaissance[clubId] !== undefined) return j.connaissance[clubId];
  const club = etat.clubs[clubId];
  const base = j.clubId === clubId ? 60 : j.clubId && etat.clubs[j.clubId]?.ligue === club?.ligue ? 25 : 10;
  return Math.min(100, base + 3 * ((club?.installations.recrutement ?? 1) - 1));
}
