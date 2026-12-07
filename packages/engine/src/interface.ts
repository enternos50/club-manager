/**
 * Aides pour l'interface : calculs de présentation qui ne modifient pas l'état de la partie.
 */
import { objectifPour, rangAttendu } from './club/board';
import { besoinsFormation, compoAuto, forceEquipe, lignesDesTitulaires, meilleureFormation } from './club/compo';
import { coutAmelioration, coutEntretien, masseSalariale, margeSalariale, revenusAnnuelsEstimes } from './club/finances';
import { finMercato, mercatoOuvert } from './dates';
import { cotes, lambdas } from './match/simulation';
import { offreActive } from './marche/offres';
import { prixDemande, salaireDemande, tempsDeJeuProbable } from './marche/negociation';
import { FORMATIONS } from './reglages';
import { disponible, joueursDuClub } from './util';
import type { Club, EtatJeu, Match, ManagerId, Offre, OffreEmploi } from './types';

/** Cotes victoire / nul / défaite (vues du domicile) avant un match. */
export function coteAvantMatch(etat: EtatJeu, m: Match): [number, number, number] {
  const force = (c: Club) => {
    const t = c.manager && !c.tactique.auto && c.tactique.titulaires.length === 11 ? c.tactique.titulaires : compoAuto(etat, c).titulaires;
    return forceEquipe(etat, t, c.tactique.formation, c.tactique.style);
  };
  const [ld, le] = lambdas(force(etat.clubs[m.dom]), force(etat.clubs[m.ext]), m.neutre);
  return cotes(ld, le);
}

export interface ActionsEnAttente {
  /** offres reçues pour mes joueurs, en attente de ma réponse */
  offresRecues: Offre[];
  /** contre-propositions (club ou joueur) sur mes offres */
  contrePropositions: Offre[];
  offresEmploi: OffreEmploi[];
}

export function actionsEnAttente(etat: EtatJeu, managerId: ManagerId): ActionsEnAttente {
  const club = etat.managers[managerId]?.club ?? null;
  return {
    offresRecues: club ? etat.offres.filter((o) => o.vendeur === club && o.statut === 'attente_club') : [],
    contrePropositions: club ? etat.offres.filter((o) => o.acheteur === club && (o.statut === 'contre_club' || o.statut === 'contre_joueur')) : [],
    offresEmploi: etat.offresEmploi.filter((o) => o.manager === managerId && o.expire >= etat.jour),
  };
}

export function nbActionsEnAttente(a: ActionsEnAttente): number {
  return a.offresRecues.length + a.contrePropositions.length + a.offresEmploi.length;
}

/** Résumé financier d'un club pour l'écran « Club ». */
export function resumeFinances(etat: EtatJeu, club: Club) {
  return {
    solde: club.finances.solde,
    masseSalariale: masseSalariale(etat, club),
    budgetSalarial: club.finances.budgetSalarial,
    margeSalariale: margeSalariale(etat, club),
    revenusAnnuels: revenusAnnuelsEstimes(etat, club),
    entretien: coutEntretien(club),
    saison: club.finances.saison,
  };
}

export {
  besoinsFormation, compoAuto, coutAmelioration, disponible, finMercato, FORMATIONS, joueursDuClub, lignesDesTitulaires,
  meilleureFormation, mercatoOuvert, objectifPour, offreActive, prixDemande, rangAttendu, salaireDemande, tempsDeJeuProbable,
};
