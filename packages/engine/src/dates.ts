/**
 * Le temps du jeu est un entier « jour » : 0 = 1er juillet 2025.
 * Une saison N commence le 1er juillet de l'année N et finit le 30 juin de N+1.
 */
const ORIGINE = Date.UTC(2025, 6, 1);
const MS_JOUR = 86_400_000;

export interface DateCal { annee: number; mois: number; jour: number; jourSemaine: number }

/** mois : 1-12. */
export function jourDe(annee: number, mois: number, jour: number): number {
  return Math.round((Date.UTC(annee, mois - 1, jour) - ORIGINE) / MS_JOUR);
}

export function dateDe(j: number): DateCal {
  const d = new Date(ORIGINE + j * MS_JOUR);
  return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate(), jourSemaine: d.getUTCDay() };
}

/** 0 = dimanche … 6 = samedi */
export function jourSemaine(j: number): number {
  return dateDe(j).jourSemaine;
}

export function saisonDe(j: number): number {
  const d = dateDe(j);
  return d.mois >= 7 ? d.annee : d.annee - 1;
}

export function debutSaison(saison: number): number {
  return jourDe(saison, 7, 1);
}

/** Premier jour ≥ j tombant sur le jour de semaine donné. */
export function prochainJourSemaine(j: number, js: number): number {
  return j + ((js - jourSemaine(j) + 7) % 7);
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function formaterDate(j: number, avecJour = false): string {
  const d = dateDe(j);
  return `${avecJour ? JOURS[d.jourSemaine] + ' ' : ''}${d.jour} ${MOIS[d.mois - 1]} ${d.annee}`;
}

export function libelleSaison(saison: number): string {
  return `${saison}-${String((saison + 1) % 100).padStart(2, '0')}`;
}

/** Mercato ouvert ? (été : 1er juillet – 31 août ; hiver : 1er – 31 janvier) */
export function mercatoOuvert(j: number): 'ete' | 'hiver' | null {
  const d = dateDe(j);
  if (d.mois === 7 || d.mois === 8) return 'ete';
  if (d.mois === 1) return 'hiver';
  return null;
}

export function finMercato(j: number): number | null {
  const d = dateDe(j);
  if (d.mois === 7 || d.mois === 8) return jourDe(d.annee, 8, 31);
  if (d.mois === 1) return jourDe(d.annee, 1, 31);
  return null;
}
