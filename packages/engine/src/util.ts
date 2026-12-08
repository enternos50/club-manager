import type { Actualite, Club, ClubId, EtatJeu, Joueur, Ligne, ManagerId, StatsSaison } from './types';

export function joueursDuClub(etat: EtatJeu, clubId: ClubId): Joueur[] {
  const c = etat.clubs[clubId];
  return c ? c.effectif.map((id) => etat.joueurs[id]).filter(Boolean) : [];
}

export function noteArrondie(j: Joueur): number {
  return Math.round(j.note);
}

export function disponible(j: Joueur, jour: number): boolean {
  return (!j.blessure || j.blessure.jusqua <= jour) && !(j.suspension && j.suspension > 0);
}

export function nouvellesStats(saison: number, clubId: ClubId | null): StatsSaison {
  return { saison, clubId, matchs: 0, titularisations: 0, minutes: 0, buts: 0, passes: 0, sommeNotes: 0, blessures: 0, jaunes: 0, rouges: 0 };
}

export function actualite(etat: EtatJeu, type: string, texte: string, clubs: ClubId[] = [], prive: ManagerId | null = null): void {
  const a: Actualite = { jour: etat.jour, type, texte, clubs, prive };
  etat.actualites.push(a);
  if (etat.actualites.length > 600) etat.actualites.splice(0, etat.actualites.length - 500);
}

/** Actualité visible seulement si un club humain est concerné (évite de remplir la mémoire). */
export function actualiteSiHumain(etat: EtatJeu, type: string, texte: string, clubs: ClubId[]): void {
  if (clubs.some((c) => etat.clubs[c]?.manager)) actualite(etat, type, texte, clubs);
}

export function estHumain(etat: EtatJeu, clubId: ClubId | null): boolean {
  return !!clubId && !!etat.clubs[clubId]?.manager;
}

/** Arrondi « marché » : 2 chiffres significatifs. */
export function arrondiMarche(x: number): number {
  if (x <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(x)) - 1);
  return Math.round(x / p) * p;
}

export function formaterMontant(x: number): string {
  const abs = Math.abs(x);
  const signe = x < 0 ? '-' : '';
  if (abs >= 1e6) return `${signe}${(abs / 1e6).toFixed(abs >= 1e8 ? 0 : 1).replace('.', ',')} M€`;
  if (abs >= 1e3) return `${signe}${Math.round(abs / 1e3)} k€`;
  return `${signe}${Math.round(abs)} €`;
}

export function moyenne(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

export function lignesVoisines(a: Ligne, b: Ligne): boolean {
  if (a === b) return true;
  const ordre = ['G', 'D', 'M', 'A'];
  return Math.abs(ordre.indexOf(a) - ordre.indexOf(b)) === 1 && a !== 'G' && b !== 'G';
}

/** Club où le joueur joue réellement (club d'accueil en cas de prêt). */
export function clubDe(etat: EtatJeu, j: Joueur): Club | null {
  return j.clubId ? etat.clubs[j.clubId] ?? null : null;
}

export function retirerDeLEffectif(etat: EtatJeu, j: Joueur): void {
  if (!j.clubId) return;
  const c = etat.clubs[j.clubId];
  if (c) {
    c.effectif = c.effectif.filter((id) => id !== j.id);
    c.tactique.titulaires = c.tactique.titulaires.filter((id) => id !== j.id);
    c.tactique.remplacants = c.tactique.remplacants.filter((id) => id !== j.id);
  }
}

export function ajouterALEffectif(etat: EtatJeu, j: Joueur, clubId: ClubId): void {
  retirerDeLEffectif(etat, j);
  j.clubId = clubId;
  const c = etat.clubs[clubId];
  if (!c.effectif.includes(j.id)) c.effectif.push(j.id);
  j.arrivee = etat.jour;
  j.enVente = false; j.prixVente = null; j.enPret = false;
  j.moisBanc = 0;
}

export function enregistrerMouvement(etat: EtatJeu, c: Club, cle: 'recettes' | 'depenses', poste: string, montant: number): void {
  const t = c.finances.saison[cle];
  t[poste] = (t[poste] ?? 0) + montant;
  c.finances.solde += cle === 'recettes' ? montant : -montant;
}
