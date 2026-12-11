/**
 * Boucle de jeu : avancer d'un jour, jusqu'au prochain match, ou jusqu'à une date.
 */
import { boiteApresMatch, boiteJour } from './boite';
import { confianceMensuelle, genererOffresEmploi } from './club/board';
import { meilleureFormation } from './club/compo';
import { academieHebdo, academieJour, academieNouvelleSaison, arriveeJeunes } from './club/academie';
import { entrainementHebdo } from './club/entrainement';
import { pretsJeunesJour } from './club/pret-jeunes';
import { suivreClubsHumains } from './archive';
import { presseJour } from './presse';
import { scoutingHebdo, scoutingMensuel } from './scouting';
import { financesHebdo, investissementsMensuels, masseSalariale } from './club/finances';
import { jourFinSaison } from './competitions/calendrier';
import { dateDe } from './dates';
import { promotionJeunes } from './joueurs/cycle';
import { blessuresEntrainement, connaissanceMensuelle, evolutionPotentielMensuelle, progressionHebdo, recuperationJour } from './joueurs/evolution';
import { allegerEffectifsIA, garantirEffectifs, joueursLibresIAHebdo, mercatoIAJour, nettoyerLibres, prolongationsIA } from './marche/ia';
import { traiterOffres } from './marche/offres';
import { mettreAJourValeurs } from './marche/valeur';
import { simulerMatch } from './match/simulation';
import { apresMatch, finDeSaison, nouvelleSaison, verifierBarrages } from './saison';
import { jourEntraineurs } from './entraineurs/marche';
import type { ClubId, EtatJeu, Match } from './types';

export function matchsDuJour(etat: EtatJeu, jour = etat.jour): Match[] {
  return Object.values(etat.matchs).filter((m) => m.jour === jour && !m.joue).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

export interface RapportJour {
  jour: number;
  matchs: string[]; // identifiants des matchs joués
}

/** Joue une journée complète du calendrier. */
export function avancerJour(etat: EtatJeu): RapportJour {
  const d = dateDe(etat.jour);
  if (d.mois === 7 && d.jour === 1 && etat.jour > 0) { nouvelleSaison(etat); academieNouvelleSaison(etat); arriveeJeunes(etat, true); }
  if (d.mois === 1 && d.jour === 1) arriveeJeunes(etat, false);
  // Mi-saison : les jaunes cumulés sont effacés, comme dans la plupart des championnats.
  if (d.mois === 1 && d.jour === 1) for (const j of Object.values(etat.joueurs)) j.cumulJaunes = 0;
  if (d.mois === 1 && d.jour === 1) prolongationsIA(etat);
  if (d.mois === 3 && d.jour === 15) promotionJeunes(etat);

  traiterOffres(etat);
  mercatoIAJour(etat);

  const joues: string[] = [];
  for (const m of matchsDuJour(etat)) {
    simulerMatch(etat, m);
    apresMatch(etat, m);
    boiteApresMatch(etat, m);
    joues.push(m.id);
  }
  if (joues.length) verifierBarrages(etat);

  recuperationJour(etat);
  presseJour(etat);

  if (d.jourSemaine === 1) {
    blessuresEntrainement(etat);
    progressionHebdo(etat);
    entrainementHebdo(etat);
    academieHebdo(etat);
    scoutingHebdo(etat);
    financesHebdo(etat);
    mettreAJourValeurs(etat);
    joueursLibresIAHebdo(etat);
    garantirEffectifs(etat);
    genererOffresEmploi(etat, true);
  }
  if (d.jour === 1) {
    evolutionPotentielMensuelle(etat);
    connaissanceMensuelle(etat);
    scoutingMensuel(etat);
    confianceMensuelle(etat, (c) => masseSalariale(etat, c));
    genererOffresEmploi(etat, false);
    allegerEffectifsIA(etat);
    investissementsMensuels(etat);
    nettoyerLibres(etat);
    // club repris en cours de saison : son suivi commence ici
    suivreClubsHumains(etat, true);
    for (const c of Object.values(etat.clubs)) if (!c.manager) c.tactique.formation = meilleureFormation(etat, c);
  }
  jourEntraineurs(etat);
  academieJour(etat);
  pretsJeunesJour(etat);
  boiteJour(etat);
  if (etat.jour === jourFinSaison(etat.saison)) finDeSaison(etat);
  const rapport = { jour: etat.jour, matchs: joues };
  etat.jour += 1;
  return rapport;
}

/** Prochain match non joué d'un club (ou null). */
export function prochainMatch(etat: EtatJeu, club: ClubId): Match | null {
  let res: Match | null = null;
  for (const m of Object.values(etat.matchs)) {
    if (m.joue || (m.dom !== club && m.ext !== club)) continue;
    if (!res || m.jour < res.jour) res = m;
  }
  return res;
}

/**
 * Avance jusqu'au prochain jour de match du club (inclus) ; sans club, jusqu'au prochain jour avec des matchs.
 * Renvoie les rapports de chaque jour joué.
 */
export function avancerJusquAuProchainMatch(etat: EtatJeu, club: ClubId | null, maxJours = 60): RapportJour[] {
  const rapports: RapportJour[] = [];
  for (let i = 0; i < maxJours; i++) {
    const cible = club ? prochainMatch(etat, club) : null;
    const r = avancerJour(etat);
    rapports.push(r);
    if (club && cible && r.matchs.includes(cible.id)) break;
    if (!club && r.matchs.length) break;
  }
  return rapports;
}

export function avancerJusqua(etat: EtatJeu, jour: number): void {
  while (etat.jour < jour) avancerJour(etat);
}

/** Simule des saisons entières (spectateur, tests). */
export function simulerSaisons(etat: EtatJeu, n: number, apresSaison?: (etat: EtatJeu) => void): void {
  for (let i = 0; i < n; i++) {
    const cible = etat.saison + 1;
    while (etat.saison < cible) {
      avancerJour(etat);
      const d = dateDe(etat.jour);
      if (d.mois === 7 && d.jour === 1 && apresSaison) apresSaison(etat);
    }
  }
}
