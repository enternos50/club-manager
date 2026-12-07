/**
 * Ce que chaque manager a le droit de voir : les informations publiques (classements,
 * résultats, transferts conclus) et ses informations privées (ses négociations, ses contrats).
 */
import { estimation } from './joueurs/recrutement';
import { offreActive } from './marche/offres';
import type { Actualite, EtatJeu, Joueur, ManagerId, Offre } from './types';

export function actualitesPour(etat: EtatJeu, managerId: ManagerId | null, limite = 50): Actualite[] {
  return etat.actualites.filter((a) => a.prive === null || a.prive === managerId).slice(-limite).reverse();
}

export function offresPour(etat: EtatJeu, managerId: ManagerId): { envoyees: Offre[]; recues: Offre[] } {
  const club = etat.managers[managerId]?.club;
  if (!club) return { envoyees: [], recues: [] };
  return {
    envoyees: etat.offres.filter((o) => o.acheteur === club),
    recues: etat.offres.filter((o) => o.vendeur === club && offreActive(o)),
  };
}

/** Fiche joueur vue par un manager : le potentiel réel est remplacé par l'estimation du recruteur. */
export function fichePour(etat: EtatJeu, managerId: ManagerId | null, j: Joueur) {
  const club = managerId ? etat.managers[managerId]?.club ?? null : null;
  const sienne = !!club && (j.clubId === club || j.pret?.clubPreteur === club);
  const { plafond, biaisMarche, traits, connaissance, ...publique } = j;
  void plafond; void biaisMarche; void connaissance;
  return {
    ...publique,
    note: Math.round(j.note),
    estimation: club ? estimation(etat, club, j) : null,
    contrat: sienne ? j.contrat : j.contrat ? { fin: j.contrat.fin, clause: j.contrat.clause, salaire: null, primeBut: null } : null,
    traits: sienne ? { ambition: Math.round(traits.ambition * 100), loyaute: Math.round(traits.loyaute * 100) } : null,
  };
}
