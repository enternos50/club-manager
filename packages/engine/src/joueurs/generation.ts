/**
 * Génération : traits cachés, potentiel, contrats, joueurs inventés (jeunes, libres, clubs créés).
 */
import { cultureDe, NATIONALITE_PAYS, NATIONALITES_IMMIGRATION, NOMS_SECOURS, PRENOMS } from '../donnees/nationalites';
import { salaireMarche } from '../marche/valeur';
import { ecartPotentielMoyen, PROGRESSION } from '../reglages';
import { borner, type Rng } from '../rng';
import { nouvellesStats } from '../util';
import type { Club, ClubId, Contrat, EtatJeu, Joueur, Ligne, Traits } from '../types';

export function genererTraits(r: Rng): Traits {
  return {
    pro: borner(r.normal(1, 0.15), 0.6, 1.4),
    fragilite: borner(Math.exp(r.normal(0, 0.25)), 0.6, 1.8),
    physique: borner(r.normal(1, 0.12), 0.75, 1.3),
    ambition: r.suivant(),
    loyaute: r.suivant(),
  };
}

/**
 * Potentiel (plafond) d'un joueur existant à partir de son âge et de sa note.
 * Forte dispersion pour les jeunes : vraies pépites et faux espoirs.
 */
export function genererPlafond(r: Rng, age: number, note: number): number {
  const moyen = ecartPotentielMoyen(age);
  if (moyen <= 0) return note;
  let ecart = moyen * Math.exp(r.normal(0, 0.45));
  if (r.chance(0.15)) ecart *= 0.35; // faux espoir : plafond proche de la note
  if (age <= 21 && note >= 75) ecart *= 1.1; // déjà fort très jeune : signe de talent
  // Plafond d'autant plus dur à atteindre qu'il est haut.
  let plafond = note + ecart;
  if (plafond > 86) plafond = 86 + (plafond - 86) * 0.4;
  return borner(plafond, note, PROGRESSION.plafondMax - 1);
}

const POSTES: Record<Ligne, [string, number][]> = {
  G: [['GK', 1]],
  D: [['CB', 5], ['LB', 2], ['RB', 2], ['LWB', 0.3], ['RWB', 0.3]],
  M: [['CM', 4], ['CDM', 2.5], ['CAM', 2], ['LM', 1], ['RM', 1]],
  A: [['ST', 4], ['LW', 2], ['RW', 2], ['CF', 0.5]],
};

export function genererPostes(r: Rng, ligne: Ligne): string[] {
  const liste = POSTES[ligne];
  const p = liste[r.indicePondere(liste.map((x) => x[1]))][0];
  return [p];
}

export function genererNom(etat: EtatJeu, nationalite: string, r: Rng): { nom: string; nomComplet: string } {
  const culture = cultureDe(nationalite);
  const prenom = r.choisir(PRENOMS[culture]);
  const noms = etat.nomsParNationalite[nationalite];
  const nomFamille = noms && noms.length >= 8 ? r.choisir(noms) : r.choisir(NOMS_SECOURS[culture]);
  return { nom: `${prenom.charAt(0)}. ${nomFamille}`, nomComplet: `${prenom} ${nomFamille}` };
}

export function nationaliteJeune(r: Rng, pays: string): string {
  if (r.chance(0.75) && NATIONALITE_PAYS[pays]) return NATIONALITE_PAYS[pays];
  return r.choisir(NATIONALITES_IMMIGRATION[pays] ?? NATIONALITES_IMMIGRATION.DEFAUT);
}

/** Durée de contrat plausible selon l'âge. */
export function dureeContrat(r: Rng, age: number): number {
  if (age <= 20) return r.entier(2, 5);
  if (age <= 27) return r.entier(1, 5);
  if (age <= 31) return r.entier(1, 3);
  return r.entier(1, 2);
}

export function contratInitial(r: Rng, j: Joueur, club: Club | null, saison: number, duree?: number): Contrat {
  const salaire = Math.round(salaireMarche(j, club) * r.reel(0.75, 1.25) / 1000) * 1000;
  const d = duree ?? dureeContrat(r, j.age);
  const liga = club?.ligue === 'LIGA' || club?.ligue === 'LIGA2';
  const clause = liga ? j.valeur * r.reel(2, 4) : r.chance(0.2) ? j.valeur * r.reel(1.5, 3) : null;
  return {
    salaire,
    fin: saison + d - 1,
    clause: clause ? Math.round(clause / 1e5) * 1e5 : null,
    primeBut: j.ligne === 'A' && r.chance(0.4) ? Math.round(salaire * 0.01 / 1000) * 1000 : 0,
  };
}

export interface ParamsJoueur {
  age: number;
  ligne: Ligne;
  note: number;
  plafond: number;
  nationalite: string;
  clubId: ClubId | null;
  jeune?: boolean;
  nom?: { nom: string; nomComplet: string };
  postes?: string[];
}

export function nouvelIdJoueur(etat: EtatJeu): string {
  etat.compteurs.joueur += 1;
  return `j${etat.compteurs.joueur}`;
}

export function joueurVierge(id: string, p: ParamsJoueur, traits: Traits, saison: number, jour: number): Joueur {
  return {
    id, nom: p.nom?.nom ?? id, nomComplet: p.nom?.nomComplet ?? id, nationalite: p.nationalite, age: p.age,
    ligne: p.ligne, postes: p.postes ?? [], note: p.note, plafond: Math.max(p.note, p.plafond), biaisMarche: 0, traits,
    energie: 100, forme: 0, moral: 65, tempsJeu: 0.5, perf: 0, moisBanc: 0,
    clubId: p.clubId, contrat: null, pret: null, blessure: null, historiqueBlessures: [],
    enVente: false, prixVente: null, enPret: false, valeur: 0,
    stats: nouvellesStats(saison, p.clubId), carriere: [], connaissance: {},
    libreDepuis: p.clubId ? null : jour, jeune: !!p.jeune, genere: true, refusNegociationJusqua: 0, arrivee: jour,
  };
}

/** Crée un joueur inventé et l'ajoute à l'état (et à l'effectif du club s'il y en a un). */
export function creerJoueurInvente(etat: EtatJeu, r: Rng, p: ParamsJoueur): Joueur {
  const id = nouvelIdJoueur(etat);
  const nom = p.nom ?? genererNom(etat, p.nationalite, r);
  const j = joueurVierge(id, { ...p, nom, postes: p.postes ?? genererPostes(r, p.ligne) }, genererTraits(r), etat.saison, etat.jour);
  j.biaisMarche = r.normal(0, 3);
  if (p.jeune) j.tempsJeu = 0.3;
  const club = p.clubId ? etat.clubs[p.clubId] : null;
  j.contrat = club ? contratInitial(r, j, club, etat.saison, p.jeune ? 3 : undefined) : null;
  if (j.contrat && p.jeune) j.contrat.clause = club?.ligue?.startsWith('LIGA') ? j.contrat.clause : null;
  etat.joueurs[id] = j;
  if (club) club.effectif.push(id);
  return j;
}

/** Profil d'un jeune de centre de formation selon le niveau du centre et la réputation du club. */
export function profilJeune(r: Rng, formation: number, reputation: number): { note: number; plafond: number; age: number } {
  const age = r.chance(0.6) ? 17 : r.chance(0.5) ? 16 : 18;
  const note = borner(Math.round(44 + 2 * formation + (reputation - 50) * 0.08 + r.normal(0, 4) + (age - 17) * 2), 40, 64);
  let ecart = 11 + 2.6 * formation + (reputation - 50) * 0.12 + r.normal(0, 7);
  const tirage = r.suivant();
  if (tirage < 0.035 + 0.01 * formation) ecart += r.reel(10, 18); // pépite
  else if (tirage > 0.8) ecart *= 0.5; // faux espoir
  let plafond = note + Math.max(2, ecart);
  if (plafond > 83) plafond = 83 + (plafond - 83) * 0.45;
  return { note, plafond: borner(plafond, note + 2, PROGRESSION.plafondMax - 1), age };
}

export function lignAleatoire(r: Rng): Ligne {
  return (['G', 'D', 'M', 'A'] as Ligne[])[r.indicePondere([0.1, 0.33, 0.33, 0.24])];
}
