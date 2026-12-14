/**
 * Moteur de jeu « Club Manager » : module pur et déterministe, partagé par le serveur et les tests.
 */
export * from './types';
export { creerPartie, mettreAJourPartie, configParDefaut, idClubCree, clubsDisponibles, VERSION_ETAT, type DonneesBase } from './partie';
export { avancerJour, avancerJusquAuProchainMatch, avancerJusqua, matchsDuJour, prochainMatch, simulerSaisons } from './jeu';
export { appliquerCommande, type Commande, type ResultatCommande } from './commandes';
export { cotesChampionnat } from './simulation/cotes';
export { messagesPour, messagesADecider, nbNonLus, CATEGORIES_BOITE } from './boite';
export { actualitesPour, fichePour, offresPour } from './vues';
export { estimation, projection } from './joueurs/recrutement';
export { compoAuto, forceEquipe, forceReference, lignesDesTitulaires, noteEffective, ordonnerOnze, aisance, feuilleDuMatch, LIBELLE_POSTE_COMPO, placesDuOnze, postesFormation, rangerOnze, type Aisance, type PlaceOnze, type PosteCompo } from './club/compo';
export { cotes, instantEvenement, instantMatch, lambdas, libelleInstant, libelleMinute, simulerMatch } from './match/simulation';
export { CHAMPIONNATS, COUPES_NATIONALES, COUPES_EUROPE } from './competitions/creation';
export { formaterDate, libelleSaison, mercatoOuvert, dateDe, jourDe } from './dates';
export { formaterMontant } from './util';
export { nationaliteFr } from './donnees/nationalites';
export { rng, Rng, hacher } from './rng';
export * from './interface';

import type { EtatJeu } from './types';

export function serialiser(etat: EtatJeu): string {
  return JSON.stringify(etat);
}

export function deserialiser(texte: string): EtatJeu {
  const etat = JSON.parse(texte) as EtatJeu;
  if (typeof etat.version !== 'number') throw new Error('Sauvegarde invalide.');
  return etat;
}
export { attribut, attributsCarte, type AttributsCarte } from './joueurs/attributs';
export { PROGRAMMES, LISTE_PROGRAMMES, ATTRIBUTS_CHAMP, ATTRIBUTS_GARDIEN, BORNE_BONUS, programmeDe, attributsEntrainables, totalBonus, type InfoProgramme } from './club/entrainement';
export { academieDe, estimationJeune, avisJeune, niveauClub, LIBELLE_CLASSES, TAILLE_MAX_ACADEMIE, type AvisJeune } from './club/academie';
export { PRET_JEUNE, LIBELLE_ROLE, pretJeunePossible, bilanPretJeune } from './club/pret-jeunes';
export { bilanFinSaison, enIntersaison, type BilanFinSaison, type DevenirJeune } from './bilan';
export { jourFinSaison } from './competitions/calendrier';
export { classementsJoueurs, saisonsDuManager, type StatJoueur, type ClassementsJoueurs, type SaisonManager } from './stats';
export { NIVEAUX_RECRUTEUR, SEMAINES_MIN, SEMAINES_MAX, etatScouting, maxRecruteurs, coutMensuel, ficheEstimee, infoNiveau, type ParamsMission } from './scouting';
export { estDerby } from './presse';
export { PATIENCE_MAX, patienceMax, type Proposition } from './marche/direct';
export { demandeProlongation } from './marche/negociation';
export { blocageRecrutement, engagements, libreDeRenom, plancherOption, primeAttendue } from './marche/gardes';
export { MERCATO_GARDES } from './reglages';
export { DIFFICULTE, difficulte, difficulteClub, type CoefsDifficulte } from './reglages';
export { decrireBlessure } from './joueurs/blessures';
export { archiveDe, avancerCeremonie, ceremonieAVoir, mercatoDeLaSaison } from './archive';
export { palmaresBallonDor, placesBallonDor } from './ballon-dor';
export { statsDeLaSaison } from './util';
// Entraîneurs (lot 1) : vues pour l'interface, influence (branchée au lot 2)
export {
  ficheEntraineur, classementHistorique, pantheon, recordsEntraineurs, entraineurDuClub, anciensEntraineurs, posteVacant, palier, etoiles, LIBELLE_PALIER,
  type FicheEntraineur, type EntraineurPublic, type LigneClubEntraineur, type LigneClassementEntraineur, type MembrePantheon, type RecordEntraineur, type RecordsGlobauxEntraineurs,
} from './entraineurs/vues';
export { scoreCarriere, distinctionsDeLaSaison, nbExploits } from './entraineurs/pantheon';
export { coachDuClub, pctVictoires } from './entraineurs/carriere';
export { bonusEntraineur, facteurProgression, BONUS_VACANT, PROGRESSION_VACANT } from './entraineurs/influence';
export { validerReels, completerAvantReels, type EntraineurReel, type AvantReel } from './entraineurs/generation';
export { avancerEnLigne, jourDeMatchHumain, JOUEURS_EN_LIGNE_MAX, type OptionsEnLigne, type JoueurEnLigne, type SalonEnLigne, type ResumeAvance, type MessageClient, type MessageServeur } from './enligne';
