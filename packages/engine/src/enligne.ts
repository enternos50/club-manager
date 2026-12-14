/**
 * Jeu en ligne : messages échangés avec le serveur, et avancée du temps d'une partie à plusieurs
 * (quand tout le monde est prêt).
 */
import type { Commande } from './commandes';
import { jourFinSaison } from './competitions/calendrier';
import { mercatoOuvert } from './dates';
import { actionsEnAttente } from './interface';
import { avancerJour, prochainMatch } from './jeu';
import { offreActive } from './marche/offres';
import type { ClubId, Difficulte, EtatJeu, ManagerId, MatchId, NiveauBlessures } from './types';

export const JOUEURS_EN_LIGNE_MAX = 4;

export interface OptionsEnLigne { blessures: NiveauBlessures; licenciement: boolean; difficulte: Difficulte }

export interface JoueurEnLigne { id: ManagerId; nom: string; club: ClubId | null; pret: boolean; connecte: boolean; activite?: string }

export interface SalonEnLigne {
  code: string;
  hote: ManagerId;
  lancee: boolean;
  joueurs: JoueurEnLigne[];
}

export interface ResumeAvance {
  /** matchs de managers humains joués pendant cette avancée */
  matchs: MatchId[];
  raison: string;
  finSaison: boolean;
  nouvelleSaison: boolean;
}

export type MessageClient =
  | { t: 'creer'; nom: string; options: OptionsEnLigne }
  | { t: 'rejoindre'; code: string; nom: string }
  | { t: 'reprendre'; code: string; jeton: string }
  | { t: 'club'; club: ClubId }
  | { t: 'demarrer' }
  | { t: 'commande'; cmd: Commande }
  | { t: 'synchro' }
  /** ce que fait le joueur (« match · 63′ », « tactique »…), montré aux autres */
  | { t: 'activite'; activite: string }
  | { t: 'pret'; pret: boolean }
  | { t: 'forcer' };

/** La partie elle-même arrive à part, en binaire (JSON compressé gzip). */
export type MessageServeur =
  | { t: 'bienvenue'; code: string; moi: ManagerId; jeton: string }
  | { t: 'salon'; salon: SalonEnLigne }
  | { t: 'commande'; de: ManagerId; cmd: Commande }
  | { t: 'refus'; message: string }
  | { t: 'avance'; resume: ResumeAvance }
  | { t: 'erreur'; message: string };

const humains = (etat: EtatJeu) => Object.values(etat.managers);

/** Un manager humain a-t-il un match aujourd'hui (pas encore joué) ? */
export function jourDeMatchHumain(etat: EtatJeu): boolean {
  return humains(etat).some((m) => !!m.club && (prochainMatch(etat, m.club)?.jour ?? Infinity) <= etat.jour);
}

/** Décisions qui interrompent l'avancée : offres sérieuses reçues, contre-propositions, offres d'emploi. */
function decisions(etat: EtatJeu): Set<string> {
  const ids: string[] = [];
  for (const m of humains(etat)) {
    const a = actionsEnAttente(etat, m.id);
    const recues = a.offresRecues.filter((o) => {
      const j = etat.joueurs[o.joueur];
      return !!j && (j.enVente || j.enPret || o.montant >= j.valeur * 0.9);
    });
    ids.push(...recues.map((o) => o.id), ...a.contrePropositions.map((o) => o.id), ...a.offresEmploi.map((o) => o.id));
  }
  return new Set(ids);
}

/**
 * Tous les joueurs sont prêts : le jour d'un match, on joue cette journée seulement ; sinon on avance
 * jusqu'au prochain jour de match d'un joueur, ou jusqu'à ce que l'un d'eux ait quelque chose à faire.
 * Pendant le mercato, jamais plus d'une semaine d'un coup.
 */
export function avancerEnLigne(etat: EtatJeu): ResumeAvance {
  const res: ResumeAvance = { matchs: [], raison: '', finSaison: false, nouvelleSaison: false };
  const clubs = new Set(humains(etat).map((m) => m.club).filter(Boolean) as ClubId[]);
  const saison = etat.saison;
  const fin = jourFinSaison(saison);
  const mercatoAuDepart = mercatoOuvert(etat.jour) !== null;
  const deja = decisions(etat);
  const offres = etat.offres.filter((o) => clubs.has(o.acheteur) && offreActive(o));
  const situation = () => humains(etat).map((m) => m.club).join();
  const depart = situation();
  const matchDuJour = jourDeMatchHumain(etat);
  for (let i = 0; i < 120; i++) {
    const veille = etat.jour;
    const r = avancerJour(etat);
    res.matchs.push(...r.matchs.filter((id) => clubs.has(etat.matchs[id]?.dom) || clubs.has(etat.matchs[id]?.ext)));
    if (veille <= fin && etat.jour > fin && clubs.size) { res.finSaison = true; res.raison = 'La saison est terminée !'; break; }
    if (matchDuJour) { res.raison = 'Matchs joués.'; break; }
    if (etat.saison !== saison) { res.nouvelleSaison = true; res.raison = 'Nouvelle saison !'; break; }
    if (offres.some((o) => !offreActive(o))) { res.raison = 'Une de vos offres a reçu sa réponse.'; break; }
    if ([...decisions(etat)].some((id) => !deja.has(id))) { res.raison = 'Une décision attend un joueur.'; break; }
    if (situation() !== depart) { res.raison = "La situation d'un joueur a changé."; break; }
    if (mercatoAuDepart !== (mercatoOuvert(etat.jour) !== null)) { res.raison = mercatoAuDepart ? 'Le mercato est fermé.' : 'Le mercato est ouvert !'; break; }
    if (jourDeMatchHumain(etat)) { res.raison = 'Jour de match !'; break; }
    if (mercatoAuDepart && i + 1 >= 7) { res.raison = 'Une semaine de mercato est passée.'; break; }
    if (!clubs.size && i + 1 >= 7) break;
  }
  res.raison ||= 'Le temps a avancé.';
  return res;
}
