/**
 * Blessures : risque (énergie, âge, historique, fragilité, centre médical, entraînement)
 * et durée selon le réglage choisi à la création de la partie.
 */
import { boiteBlessure } from '../boite';
import { PROGRAMMES } from '../club/entrainement';
import { BLESSURES } from '../reglages';
import { borner, type Rng } from '../rng';
import { actualiteSiHumain } from '../util';
import type { EtatJeu, Joueur, NiveauBlessures } from '../types';

export function facteurRisque(etat: EtatJeu, j: Joueur): number {
  const club = j.clubId ? etat.clubs[j.clubId] : null;
  const recentes = j.historiqueBlessures.filter((d) => etat.jour - d < 365).length;
  let f = 1 + Math.max(0, 75 - j.energie) / 25;
  f *= 1 + 0.03 * Math.max(0, j.age - 30);
  f *= 1 + 0.15 * Math.min(3, recentes);
  f *= j.traits.fragilite;
  if (club) {
    f *= 1 - 0.05 * (club.installations.medical - 1);
    const e = club.tactique.entrainement;
    if (e === 'repos') f *= 0.85;
    if (e === 'intensif') f *= 1.2;
    f *= PROGRAMMES[club.tactique.programme ?? 'equilibre'].risque;
  }
  return f;
}

export function probaBlessureMatch(etat: EtatJeu, j: Joueur, minutes: number): number {
  return BLESSURES[etat.config.blessures].parMatch * facteurRisque(etat, j) * (minutes / 90);
}

export function probaBlessureJour(etat: EtatJeu, j: Joueur): number {
  return BLESSURES[etat.config.blessures].parJour * facteurRisque(etat, j);
}

/** Durée d'indisponibilité en jours. */
export function dureeBlessure(r: Rng, niveau: NiveauBlessures): number {
  switch (niveau) {
    case 'rares':
      return Math.round(borner(r.logNormale(9, 0.55), 2, 42));
    case 'realistes':
      if (r.chance(0.1)) return r.entier(50, 100);
      return Math.round(borner(r.logNormale(14, 0.55), 3, 49));
    case 'regulieres': {
      const x = r.suivant();
      if (x < 0.03) return r.entier(150, 300);
      if (x < 0.2) return r.entier(50, 120);
      return Math.round(borner(r.logNormale(17, 0.6), 3, 60));
    }
  }
}

const LIBELLES: [number, string[]][] = [
  [7, ['contusion', 'coup à la cheville', 'douleur au genou', 'gêne musculaire']],
  [15, ['élongation', 'entorse légère', 'contracture à la cuisse']],
  [29, ['lésion musculaire', 'entorse de la cheville', 'blessure aux ischio-jambiers']],
  [61, ['déchirure musculaire', 'entorse du genou', 'fracture du pied']],
  [121, ['fracture', 'lésion du ménisque', 'blessure au tendon']],
  [9999, ['rupture des ligaments croisés', "rupture du tendon d'Achille"]],
];

export function libelleBlessure(r: Rng, jours: number): string {
  for (const [max, noms] of LIBELLES) if (jours < max) return r.choisir(noms);
  return 'blessure grave';
}

const SANS_CONTACT = new Set([
  'gêne musculaire', 'élongation', 'contracture à la cuisse', 'lésion musculaire', 'blessure aux ischio-jambiers',
  'déchirure musculaire', 'blessure au tendon', "rupture du tendon d'Achille",
]);

/** « élongation, sans contact » : ce qu'on annonce pendant le match. */
export function decrireBlessure(libelle: string): string {
  return SANS_CONTACT.has(libelle) ? `${libelle}, sans contact` : libelle;
}

export function formaterAbsence(jours: number): string {
  if (jours < 14) return `${jours} jours`;
  if (jours < 60) return `${Math.round(jours / 7)} semaines`;
  return `${Math.round(jours / 30)} mois`;
}

/** Inflige une blessure au joueur (durée, conséquences sur le potentiel si grave). */
export function blesser(etat: EtatJeu, j: Joueur, r: Rng, contexte: 'match' | 'entrainement'): string {
  const club = j.clubId ? etat.clubs[j.clubId] : null;
  let jours = dureeBlessure(r, etat.config.blessures);
  if (club) jours = Math.max(1, Math.round(jours * (1 - 0.05 * (club.installations.medical - 1))));
  const libelle = libelleBlessure(r, jours);
  j.blessure = { libelle, debut: etat.jour, jusqua: etat.jour + jours, jours };
  j.historiqueBlessures.push(etat.jour);
  if (j.historiqueBlessures.length > 8) j.historiqueBlessures.shift();
  j.stats.blessures += 1;
  etat.stats.blessures += 1;
  etat.stats.joursBlessure += jours;
  if (jours > 42 && j.age <= 27) j.plafond = Math.max(j.note, j.plafond - r.reel(1, 3));
  if (jours > 90) j.note = Math.max(40, j.note - r.reel(0, 1.5));
  if (club) {
    actualiteSiHumain(etat, 'blessure',
      `${j.nom} (${club.court}) : ${libelle} ${contexte === 'entrainement' ? "à l'entraînement" : 'en match'}, absent ${formaterAbsence(jours)}.`,
      [club.id]);
    boiteBlessure(etat, j, libelle, formaterAbsence(jours));
  }
  return libelle;
}
