/**
 * Finances des clubs : billetterie, droits TV, revenus commerciaux, primes, salaires, installations.
 */
import { PRIMES_EUROPE } from '../reglages';
import { borner } from '../rng';
import { enregistrerMouvement, joueursDuClub } from '../util';
import { facteurEconomique } from '../marche/valeur';
import type { Club, EtatJeu, Installations, Match } from '../types';

/** Part de salaire restant à payer pour les joueurs prêtés ailleurs, par club propriétaire. */
export function salairesPretsSortants(etat: EtatJeu): Record<string, number> {
  const res: Record<string, number> = {};
  for (const j of Object.values(etat.joueurs)) {
    if (j.pret && j.contrat) res[j.pret.clubPreteur] = (res[j.pret.clubPreteur] ?? 0) + j.contrat.salaire * (1 - j.pret.partSalaire);
  }
  return res;
}

export function masseSalariale(etat: EtatJeu, club: Club, pretsSortants?: Record<string, number>): number {
  let total = 0;
  for (const j of joueursDuClub(etat, club.id)) {
    if (!j.contrat) continue;
    total += j.pret ? j.contrat.salaire * j.pret.partSalaire : j.contrat.salaire;
  }
  // joueurs prêtés ailleurs : part restante payée par le club propriétaire
  return total + ((pretsSortants ?? pretsSortantsEnCache(etat))[club.id] ?? 0);
}

/** Cache par jour (et par nombre d'offres) : évite de reparcourir tous les joueurs à chaque appel. */
const cachePrets = new WeakMap<EtatJeu, { cle: string; valeur: Record<string, number> }>();
function pretsSortantsEnCache(etat: EtatJeu): Record<string, number> {
  const cle = `${etat.jour}-${etat.compteurs.offre}-${etat.stats.prets}`;
  const c = cachePrets.get(etat);
  if (c && c.cle === cle) return c.valeur;
  const valeur = salairesPretsSortants(etat);
  cachePrets.set(etat, { cle, valeur });
  return valeur;
}

export function nbMatchsDomicile(etat: EtatJeu, club: Club): number {
  const n = Object.values(etat.clubs).filter((c) => c.ligue && c.ligue === club.ligue).length;
  return club.ligue ? Math.max(1, n - 1) : 17;
}

export function recetteBilletterieMatch(etat: EtatJeu, club: Club, coef = 1): number {
  const eco = facteurEconomique(club);
  const remplissage = borner(0.62 + 0.03 * club.installations.stade + club.reputation / 400, 0.4, 0.99);
  return club.stade.capacite * remplissage * eco.billet * (0.9 + 0.05 * club.installations.stade) * coef;
}

/** Droits TV annuels selon le championnat et le classement de la saison passée. */
export function droitsTV(club: Club, rang: number, taille: number): number {
  const eco = facteurEconomique(club);
  return eco.tvBase + eco.tvRang * Math.max(0, taille - rang);
}

/** Initialise les finances d'un club pour que ses comptes soient équilibrés au départ. */
export function initialiserFinances(etat: EtatJeu, club: Club, rangAttendu: number, taille: number): void {
  const masse = masseSalariale(etat, club);
  const cible = masse / 0.62;
  const tv = droitsTV(club, rangAttendu, taille);
  const billetterie = recetteBilletterieMatch(etat, club) * nbMatchsDomicile(etat, club);
  club.finances.droitsTV = tv;
  club.finances.revenusCommerciaux = Math.max(cible * 0.1, cible - tv - billetterie);
  club.finances.solde = Math.round(cible * 0.35 / 1e5) * 1e5;
  // Même règle qu'en fin de saison (saison.ts), pour éviter un bond du budget après la première saison.
  const budgetSaison = revenusAnnuelsEstimes(etat, club) * 0.68 + Math.max(0, club.finances.solde) * 0.05;
  club.finances.budgetSalarial = Math.round(Math.max(cible * 0.7, budgetSaison) / 1e5) * 1e5;
}

export function revenusAnnuelsEstimes(etat: EtatJeu, club: Club): number {
  return club.finances.droitsTV + club.finances.revenusCommerciaux + club.finances.parachute
    + recetteBilletterieMatch(etat, club) * nbMatchsDomicile(etat, club);
}

/** Recettes d'un match pour le club qui reçoit (sauf match neutre : partagé). */
export function recettesMatch(etat: EtatJeu, m: Match): void {
  const comp = etat.competitions[m.comp];
  const coef = comp?.type === 'europe' ? 1.6 : comp?.type === 'coupe' ? 0.8 : 1;
  if (m.neutre) {
    for (const id of [m.dom, m.ext]) enregistrerMouvement(etat, etat.clubs[id], 'recettes', 'billetterie', 2e6);
    return;
  }
  const club = etat.clubs[m.dom];
  enregistrerMouvement(etat, club, 'recettes', 'billetterie', recetteBilletterieMatch(etat, club, coef));
}

export function primesEuropeMatch(etat: EtatJeu, m: Match): void {
  const comp = etat.competitions[m.comp];
  if (comp?.type !== 'europe' || !m.score || !m.tour.startsWith('Phase')) return;
  const p = PRIMES_EUROPE[comp.id as 'LDC' | 'LE' | 'LC'];
  const [a, b] = m.score;
  if (a > b) enregistrerMouvement(etat, etat.clubs[m.dom], 'recettes', 'primes UEFA', p.victoire);
  else if (b > a) enregistrerMouvement(etat, etat.clubs[m.ext], 'recettes', 'primes UEFA', p.victoire);
  else for (const id of [m.dom, m.ext]) enregistrerMouvement(etat, etat.clubs[id], 'recettes', 'primes UEFA', p.nul);
}

const CLES_TOURS: Record<string, string> = { 'Barrages': 'barrages', '8es de finale': 'huitiemes', 'Quarts de finale': 'quarts', 'Demi-finales': 'demies', 'Finale': 'finale' };

export function primeTourEurope(etat: EtatJeu, compId: string, nomTour: string, club: string): void {
  const p = PRIMES_EUROPE[compId as 'LDC' | 'LE' | 'LC'];
  const cle = CLES_TOURS[nomTour];
  if (p && cle) enregistrerMouvement(etat, etat.clubs[club], 'recettes', 'primes UEFA', p.tours[cle] ?? 0);
}

export function primeParticipationEurope(etat: EtatJeu, compId: 'LDC' | 'LE' | 'LC', club: string): void {
  enregistrerMouvement(etat, etat.clubs[club], 'recettes', 'primes UEFA', PRIMES_EUROPE[compId].participation);
}

export function primeVainqueurEurope(etat: EtatJeu, compId: 'LDC' | 'LE' | 'LC', club: string): void {
  enregistrerMouvement(etat, etat.clubs[club], 'recettes', 'primes UEFA', PRIMES_EUROPE[compId].vainqueur);
}

/** Mouvements hebdomadaires : salaires, droits TV, revenus commerciaux, entretien. */
export function financesHebdo(etat: EtatJeu): void {
  const prets = salairesPretsSortants(etat);
  for (const club of Object.values(etat.clubs)) {
    const f = club.finances;
    enregistrerMouvement(etat, club, 'depenses', 'salaires', masseSalariale(etat, club, prets) / 52);
    enregistrerMouvement(etat, club, 'recettes', 'droits TV', f.droitsTV / 52);
    if (f.parachute > 0) enregistrerMouvement(etat, club, 'recettes', 'droits TV', f.parachute / 52);
    enregistrerMouvement(etat, club, 'recettes', 'sponsors', f.revenusCommerciaux / 52);
    enregistrerMouvement(etat, club, 'depenses', 'installations', coutEntretien(club) / 52);
    // personnel, déplacements, frais de fonctionnement
    enregistrerMouvement(etat, club, 'depenses', 'fonctionnement', 0.33 * (f.droitsTV + f.revenusCommerciaux + f.parachute) / 52);
  }
}

/**
 * Chaque mois, les clubs très riches gérés par l'ordinateur réinvestissent une partie de leur trésorerie
 * (staff, rénovations) ; l'ordinateur améliore aussi ses installations.
 * Évite que les budgets divergent sur de longues carrières.
 */
export function investissementsMensuels(etat: EtatJeu): void {
  for (const club of Object.values(etat.clubs)) {
    const revenu = revenusAnnuelsEstimes(etat, club);
    const exces = club.finances.solde - 0.4 * revenu;
    // les clubs humains gèrent eux-mêmes leur argent (transferts, installations)
    if (exces > 0 && !club.manager) enregistrerMouvement(etat, club, 'depenses', 'investissements', exces * 0.04);
    if (!club.manager && club.finances.solde > 0.6 * revenu) {
      const types: (keyof Installations)[] = ['formation', 'medical', 'stade', 'recrutement'];
      for (const t of types) {
        const cout = coutAmelioration(club, t);
        if (cout !== null && cout < club.finances.solde * 0.3) { ameliorerInstallation(etat, club, t); break; }
      }
    }
  }
}

export function coutEntretien(club: Club): number {
  const i = club.installations;
  const eco = facteurEconomique(club);
  return (i.stade + i.formation + i.medical + i.recrutement) * 0.3e6 * Math.max(0.3, eco.salaire);
}

const COUTS: Record<keyof Installations, number> = { stade: 18e6, formation: 6e6, medical: 4e6, recrutement: 3e6 };

export function coutAmelioration(club: Club, type: keyof Installations): number | null {
  const niveau = club.installations[type];
  if (niveau >= 5) return null;
  return COUTS[type] * niveau * Math.max(0.4, facteurEconomique(club).salaire);
}

export function ameliorerInstallation(etat: EtatJeu, club: Club, type: keyof Installations): boolean {
  const cout = coutAmelioration(club, type);
  if (cout === null || club.finances.solde < cout) return false;
  enregistrerMouvement(etat, club, 'depenses', 'installations', cout);
  club.installations[type] += 1;
  if (type === 'stade') club.stade.capacite = Math.round(club.stade.capacite * 1.15);
  return true;
}

/** Budget disponible pour les transferts (ordinateur et indication pour les humains). */
export function budgetTransferts(etat: EtatJeu, club: Club): number {
  return Math.max(0, club.finances.solde * 0.6);
}

export function margeSalariale(etat: EtatJeu, club: Club): number {
  return club.finances.budgetSalarial - masseSalariale(etat, club);
}
