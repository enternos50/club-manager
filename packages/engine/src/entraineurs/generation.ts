/**
 * Génération des entraîneurs : vrais entraîneurs 2025-26 (data/entraineurs-2025-26.json), coachs inventés,
 * vivier de libres, adjoints promus, reconversion des joueurs retraités, nouvelles générations.
 */
import { debutSaison } from '../dates';
import { attribut } from '../joueurs/attributs';
import { genererNom, nationaliteJeune } from '../joueurs/generation';
import { borner, rng, type Rng } from '../rng';
import type { CarriereAvant, Club, ClubId, EtatJeu, Entraineur, Joueur, ProfilAmbition, Style } from '../types';
import {
  arrondi1, bilanVide, comparerIds, entraineursIAActifs, ficheHumain, nommer, recordsVides, statsEntraineurs,
} from './carriere';
import { AGE_MAX, FACTEUR_RECONVERSION, MAX_INVENTES, MAX_RECONVERSIONS, PART_LIBRES, demandeSalariale } from './constantes';

/**
 * Carrière d'entraîneur principal avant 2025-26 (champ optionnel du fichier) : matchs dirigés et titres remportés
 * (championnats nationaux, coupes nationales, Ligue des champions, autres titres européens).
 */
export interface AvantReel { matchs: number; championnats: number; coupes: number; ldc: number; europe: number }

/** Entrée du fichier des vrais entraîneurs. */
export interface EntraineurReel { club: string; nom: string; nationalite: string; naissance: number; stature: 1 | 2 | 3 | 4 | 5; avant?: AvantReel }

/** `avant` du fichier s'il est complet (cinq entiers positifs ou nuls), sinon undefined (l'entrée reste valide). */
function avantValide(a: unknown): AvantReel | undefined {
  if (!a || typeof a !== 'object') return undefined;
  const x = a as Record<string, unknown>;
  const champs = ['matchs', 'championnats', 'coupes', 'ldc', 'europe'] as const;
  if (!champs.every((k) => Number.isInteger(x[k]) && (x[k] as number) >= 0 && (x[k] as number) <= 5000)) return undefined;
  return { matchs: x.matchs as number, championnats: x.championnats as number, coupes: x.coupes as number, ldc: x.ldc as number, europe: x.europe as number };
}

/** Carrière antérieure à stocker sur la fiche : le `avant` du fichier (nouveau format), sinon celle fabriquée. */
function carriereAvant(entree: EntraineurReel, fabriquee: CarriereAvant): CarriereAvant {
  return entree.avant ? { ...entree.avant, titres: entree.avant.championnats + entree.avant.coupes + entree.avant.ldc + entree.avant.europe } : fabriquee;
}

/**
 * Entrées valides du fichier (les autres sont ignorées sans message) : club connu (ou remplacé par un club créé)
 * et cité une seule fois, stature de 1 à 5, naissance entre 1940 et 2000, nom et nationalité renseignés.
 */
export function validerReels(etat: EtatJeu, reels: unknown): EntraineurReel[] {
  if (!Array.isArray(reels)) return [];
  const remplaces = new Set(etat.config.clubsCrees.map((c) => c.remplace));
  const vus = new Set<string>();
  const res: EntraineurReel[] = [];
  for (const x of reels as Partial<EntraineurReel>[]) {
    if (!x || typeof x !== 'object') continue;
    if (typeof x.club !== 'string' || (!etat.clubs[x.club] && !remplaces.has(x.club)) || vus.has(x.club)) continue;
    if (typeof x.nom !== 'string' || !x.nom.trim() || typeof x.nationalite !== 'string' || !x.nationalite) continue;
    if (!Number.isInteger(x.stature) || x.stature! < 1 || x.stature! > 5) continue;
    if (typeof x.naissance !== 'number' || x.naissance < 1940 || x.naissance > 2000) continue;
    vus.add(x.club);
    res.push({ ...(x as EntraineurReel), avant: avantValide(x.avant) });
  }
  return res;
}

// ───────────────────────── Outils ─────────────────────────

export function nouvelIdEntraineur(etat: EtatJeu): string {
  etat.compteurs.entraineur = (etat.compteurs.entraineur ?? 0) + 1;
  return `e${etat.compteurs.entraineur}`;
}

/** Noms complets déjà pris (joueurs et entraîneurs). */
export function nomsPris(etat: EtatJeu): Set<string> {
  const s = new Set<string>();
  for (const j of Object.values(etat.joueurs)) s.add(j.nomComplet);
  for (const e of Object.values(etat.entraineurs ?? {})) s.add(e.nomComplet);
  return s;
}

/** Nom inventé qui n'existe ni chez un joueur ni chez un entraîneur (10 essais au plus). */
export function nomUnique(etat: EtatJeu, nationalite: string, r: Rng, pris: Set<string>): { nom: string; nomComplet: string } {
  let nom = genererNom(etat, nationalite, r);
  for (let i = 0; i < 9 && pris.has(nom.nomComplet); i++) nom = genererNom(etat, nationalite, r);
  pris.add(nom.nomComplet);
  return nom;
}

function tirerAmbition(r: Rng): ProfilAmbition {
  return (['carrieriste', 'equilibre', 'fidele'] as const)[r.indicePondere([30, 50, 20])];
}

function tirerStyle(r: Rng): Style {
  return (['offensif', 'equilibre', 'defensif'] as const)[r.indicePondere([30, 45, 25])];
}

/** Forme courte « P. Nom » à partir de « Prénom Nom ». */
function nomCourt(nomComplet: string): string {
  const m = nomComplet.trim().split(/\s+/);
  return m.length > 1 ? `${m[0].charAt(0)}. ${m.slice(1).join(' ')}` : nomComplet.trim();
}

/** Nationalité d'un pays de club tiré au hasard (pondéré par le nombre de clubs). */
function nationaliteAuHasard(etat: EtatJeu, r: Rng): string {
  const clubs = Object.keys(etat.clubs).sort();
  return nationaliteJeune(r, etat.clubs[r.choisir(clubs)].pays);
}

type Base = Pick<Entraineur, 'id' | 'nom' | 'nomComplet' | 'nationalite' | 'age' | 'reputation' | 'competence' | 'potentiel' | 'origine'>
  & Partial<Pick<Entraineur, 'ambition' | 'style' | 'formateur' | 'reel' | 'avant' | 'ancienJoueur'>>;

/** Nouveau coach libre ajouté à l'état. Ambition, style et formateur sont tirés s'ils ne sont pas fournis. */
function ajouterEntraineur(etat: EtatJeu, r: Rng, b: Base, pFormateur = 0.2): Entraineur {
  const e: Entraineur = {
    ...b,
    ambition: b.ambition ?? tirerAmbition(r),
    style: b.style ?? tirerStyle(r),
    formateur: b.formateur ?? r.chance(pFormateur),
    statut: 'libre', club: null, poste: null, libreDepuis: etat.jour,
    carriere: bilanVide(), periodes: [], titres: [], distinctions: [], records: recordsVides(),
  };
  (etat.entraineurs ??= {})[e.id] = e;
  return e;
}

/** Contrat de départ : certains se terminent dès la fin de la première saison (sinon aucun mouvement la 1re année). */
function contratInitial(etat: EtatJeu, r: Rng, e: Entraineur): { finContrat: number; salaire: number } {
  return { finContrat: etat.saison + r.entier(0, 2), salaire: Math.round(demandeSalariale(e.reputation) / 1000) * 1000 };
}

// ───────────────────────── Vrais entraîneurs ─────────────────────────

const STATURE: Record<number, { rep: number; repAlea: number; comp: number; sigma: number }> = {
  5: { rep: 88, repAlea: 7, comp: 86, sigma: 3 },
  4: { rep: 72, repAlea: 10, comp: 75, sigma: 4 },
  3: { rep: 56, repAlea: 12, comp: 64, sigma: 5 },
  2: { rep: 36, repAlea: 16, comp: 54, sigma: 6 },
  1: { rep: 18, repAlea: 16, comp: 47, sigma: 7 },
};

/** Réputation, compétence, potentiel et carrière antérieure d'un vrai entraîneur selon sa stature, ajustés à son club. */
export function depuisStature(entree: EntraineurReel, club: Club | null, r: Rng, saison: number) {
  const s = STATURE[entree.stature];
  let rep = s.rep + r.entier(0, s.repAlea);
  let comp = s.comp + r.normal(0, s.sigma);
  if (entree.stature === 5) comp = borner(comp, 80, 95);
  if (club) {
    const ajust = borner((club.reputation - rep) / 10, -4, 4);
    rep += ajust;
    comp += ajust;
  }
  const reputation = Math.round(borner(rep, 5, 97));
  const competence = arrondi1(borner(comp, 25, 95));
  const age = saison - entree.naissance;
  const potentiel = age < 45 ? arrondi1(Math.min(95, competence + r.reel(0, 10))) : competence;
  const avant = { matchs: Math.max(0, Math.round((age - 36) * 30)), titres: Math.round(Math.max(0, entree.stature - 2) * r.reel(0, 3)) };
  return { reputation, competence, potentiel, age, avant };
}

/**
 * Partie déjà commencée : le fichier fournit maintenant la carrière antérieure (`avant`) de vrais entraîneurs dont la
 * fiche porte encore l'ancien format. Idempotent ; renvoie le nombre de fiches mises à jour.
 */
export function completerAvantReels(etat: EtatJeu, reels: unknown): number {
  if (!etat.entraineurs) return 0;
  let n = 0;
  for (const entree of validerReels(etat, reels)) {
    const e = etat.entraineurs[`r-${entree.club}`];
    if (!entree.avant || !e?.reel || e.avant?.championnats !== undefined) continue;
    e.avant = carriereAvant(entree, e.avant ?? { matchs: 0 });
    n++;
  }
  return n;
}

// ───────────────────────── Création de la partie ─────────────────────────

/**
 * Entraîneurs de départ : fiches des humains, vrais entraîneurs (si le fichier est fourni), coachs inventés pour
 * les clubs restants, vivier de libres (≈ 22 % du nombre de clubs).
 */
export function genererEntraineursInitiaux(etat: EtatJeu, reels?: unknown): void {
  etat.entraineurs ??= {};
  etat.compteurs.entraineur ??= 0;
  statsEntraineurs(etat);
  for (const c of Object.values(etat.clubs)) c.entraineur ??= null;

  // 1. Humains
  for (const man of Object.values(etat.managers).sort((a, b) => comparerIds(a.id, b.id))) {
    const e = ficheHumain(etat, man)!;
    if (man.club && !e.periodes.length) {
      e.statut = 'poste'; e.club = man.club; e.libreDepuis = undefined;
      e.periodes.push({ club: man.club, debut: etat.jour, fin: null, saisonDebut: etat.saison, saisonFin: null, bilan: bilanVide(), titres: 0 });
      e.saisonEnCours = { saison: etat.saison, club: man.club, j: 0 };
    }
  }

  // 2. Vrais entraîneurs
  for (const entree of validerReels(etat, reels)) {
    const id = `r-${entree.club}`;
    if (etat.entraineurs[id]) continue;
    const club = etat.clubs[entree.club] ?? null;
    const r = rng(etat.graine, 'entraineurs-init', entree.club);
    const v = depuisStature(entree, club, r, etat.saison);
    if (v.age > AGE_MAX) continue;
    const e = ajouterEntraineur(etat, r, {
      id, nom: nomCourt(entree.nom), nomComplet: entree.nom.trim(), nationalite: entree.nationalite, age: v.age,
      reputation: v.reputation, competence: v.competence, potentiel: v.potentiel, origine: 'reel', reel: true, avant: carriereAvant(entree, v.avant),
    }, club?.reserve ? 0.35 : 0.2);
    // club humain ou remplacé par un club créé : il est libre et pourra être recruté ailleurs
    if (club && !club.manager && !club.entraineur) nommer(etat, e, club, { ...contratInitial(etat, r, e), initial: true });
    else e.libreDepuis = etat.jour - r.entier(0, 200);
  }

  // 3. Clubs restants : coachs inventés
  const pris = nomsPris(etat);
  for (const club of Object.values(etat.clubs).sort((a, b) => a.id.localeCompare(b.id))) {
    if (club.manager || club.entraineur) continue;
    const r = rng(etat.graine, 'entraineurs-init', club.id);
    const e = coachInvente(etat, r, club, pris);
    nommer(etat, e, club, { ...contratInitial(etat, r, e), initial: true });
  }

  // 4. Vivier de libres, dont quelques coachs renommés pour que les grands clubs aient des options
  const cible = Math.round(PART_LIBRES * Object.keys(etat.clubs).length);
  const libres = entraineursIAActifs(etat).filter((e) => e.statut === 'libre').length;
  for (let i = 0; i < cible - libres; i++) {
    const r = rng(etat.graine, 'entraineurs-libres', i);
    const nationalite = nationaliteAuHasard(etat, r);
    const age = r.entier(36, 66);
    let competence: number, reputation: number;
    if (i < 6) {
      reputation = r.entier(60, 80);
      competence = borner(Math.round(52 + 0.3 * reputation + r.normal(0, 5)), 25, 93);
    } else {
      competence = borner(Math.round(r.normal(50, 10)), 25, 90);
      reputation = borner(Math.round(0.8 * competence - 5 + r.normal(0, 6)), 5, 95);
    }
    const potentiel = age < 45 ? Math.min(95, Math.round(competence + r.reel(0, 10))) : competence;
    const e = ajouterEntraineur(etat, r, {
      id: nouvelIdEntraineur(etat), ...nomUnique(etat, nationalite, r, pris), nationalite, age, reputation, competence, potentiel,
      origine: 'initial', avant: { matchs: Math.max(0, Math.round((age - 36) * 22 * r.reel(0.5, 1.1))), titres: 0 },
    });
    e.libreDepuis = etat.jour - r.entier(0, 200);
  }
}

/** Coach inventé pour un club au début de la partie (niveau corrélé à la réputation du club). */
function coachInvente(etat: EtatJeu, r: Rng, club: Club, pris: Set<string>): Entraineur {
  const competence = borner(Math.round(28 + 0.62 * club.reputation + r.normal(0, 7)), 25, 93);
  const age = borner(Math.round(r.normal(50, 8) + (club.reputation >= 80 ? 3 : 0)), 33, 70);
  const potentiel = age < 45 ? Math.round(Math.min(95, competence + r.reel(0, 15) * (45 - age) / 12)) : competence;
  const reputation = borner(Math.round(0.55 * club.reputation + 0.45 * competence + 0.3 * (age - 48) + r.normal(0, 5)), 5, 95);
  const nationalite = nationaliteJeune(r, club.pays);
  return ajouterEntraineur(etat, r, {
    id: nouvelIdEntraineur(etat), ...nomUnique(etat, nationalite, r, pris), nationalite, age, reputation, competence, potentiel,
    origine: 'initial',
    avant: { matchs: Math.round(Math.max(0, age - 36) * 28 * r.reel(0.6, 1.1)), titres: Math.round(Math.max(0, competence - 70) / 6 * r.reel(0, 1.5)) },
  }, club.reserve ? 0.35 : 0.2);
}

// ───────────────────────── Adjoint promu ─────────────────────────

/** Adjoint promu entraîneur principal (formation interne) : coach jeune et peu connu, au potentiel parfois élevé. */
export function creerAdjoint(etat: EtatJeu, club: Club, r: Rng): Entraineur {
  const nationalite = nationaliteJeune(r, club.pays);
  const competence = borner(Math.round(r.normal(48, 7) + 2 * club.installations.formation), 25, 80);
  const s = statsEntraineurs(etat);
  s.nouveaux++; s.adjoints++;
  return ajouterEntraineur(etat, r, {
    id: nouvelIdEntraineur(etat), ...nomUnique(etat, nationalite, r, nomsPris(etat)), nationalite, age: r.entier(36, 48),
    reputation: r.entier(15, 30), competence, potentiel: Math.min(95, competence + r.entier(5, 20)), origine: 'adjoint',
  }, club.reserve ? 0.4 : 0.25);
}

// ───────────────────────── Anciens joueurs ─────────────────────────

/** Matchs de carrière (lignes passées et saison en cours). */
function matchsCarriere(j: Joueur): number {
  return j.carriere.reduce((s, c) => s + c.matchs, 0) + j.stats.matchs;
}

function noteMaxCarriere(j: Joueur): number {
  return Math.max(j.note, ...j.carriere.map((c) => c.note));
}

/**
 * Probabilité qu'un joueur qui prend sa retraite devienne entraîneur. Formule de la conception multipliée par
 * `FACTEUR_RECONVERSION` : le jeu compte environ 100 retraités par saison (et non 250 à 400), il en faut 10 à 30.
 */
export function probaReconversion(j: Joueur): number {
  const ligneCentrale = j.ligne === 'M' || j.ligne === 'D';
  const p = 0.04 + 0.1 * (matchsCarriere(j) >= 300 ? 1 : 0) + 0.06 * (noteMaxCarriere(j) >= 80 ? 1 : 0) + 0.05 * (ligneCentrale ? 1 : 0)
    + 0.08 * (j.traits.pro - 1) + 0.04 * (attribut(j, 'PAS') - 65) / 20 + 0.03 * j.traits.loyaute;
  return borner(FACTEUR_RECONVERSION * p, 0.05, 0.6);
}

/**
 * Fin de saison : une partie des joueurs retraités deviennent entraîneurs (au plus 30, les plus fortes probabilités
 * d'abord). Même nom, même nationalité. Nommé directement dans son dernier club si le poste s'y libère (probabilité
 * 0,3 + 0,3 × loyauté), sinon libre. À appeler après les retraites des entraîneurs.
 */
export function reconversionsJoueurs(etat: EtatJeu, retraites: Joueur[]): Entraineur[] {
  if (!etat.entraineurs) return [];
  const tirages: { j: Joueur; p: number; r: Rng }[] = [];
  for (const j of [...retraites].sort((a, b) => comparerIds(a.id, b.id))) {
    const r = rng(etat.graine, 'ancien-joueur', etat.saison, j.id);
    const p = probaReconversion(j);
    if (r.chance(p)) tirages.push({ j, p, r });
  }
  tirages.sort((a, b) => b.p - a.p || comparerIds(a.j.id, b.j.id));
  const res: Entraineur[] = [];
  const s = statsEntraineurs(etat);
  for (const { j, r } of tirages.slice(0, MAX_RECONVERSIONS)) {
    const noteMax = noteMaxCarriere(j);
    const matchs = matchsCarriere(j);
    const competence = borner(Math.round(44 + 0.25 * (noteMax - 70) + 6 * (j.traits.pro - 1) + (j.ligne === 'M' ? 4 : 0) + r.normal(0, 7)), 30, 72);
    const reputation = borner(Math.round(15 + 0.6 * Math.max(0, noteMax - 70) + matchs / 60 + r.normal(0, 4)), 10, 50);
    const ambition: ProfilAmbition = j.traits.ambition > 0.65 ? 'carrieriste' : j.traits.loyaute > 0.65 ? 'fidele' : 'equilibre';
    const dernierClub = j.clubId && etat.clubs[j.clubId] ? j.clubId : null;
    const e = ajouterEntraineur(etat, r, {
      id: nouvelIdEntraineur(etat), nom: j.nom, nomComplet: j.nomComplet, nationalite: j.nationalite, age: j.age,
      reputation, competence, potentiel: Math.min(95, Math.round(competence + r.reel(5, 35))), origine: 'ancien-joueur', ambition,
      style: (['offensif', 'equilibre', 'defensif'] as const)[r.entier(0, 2)], formateur: r.chance(0.25),
      ancienJoueur: {
        joueur: j.id, dernierClub, matchs, buts: j.carriere.reduce((t, c) => t + c.buts, 0) + j.stats.buts,
        noteMax: Math.round(noteMax), ligne: j.ligne, saisonRetraite: etat.saison,
      },
    });
    s.nouveaux++; s.reconversions++;
    res.push(e);
    const club = dernierClub ? etat.clubs[dernierClub] : null;
    if (club && !club.manager && !club.entraineur && r.chance(0.3 + 0.3 * j.traits.loyaute)) {
      nommer(etat, e, club, { finContrat: etat.saison + 1, salaire: Math.round(demandeSalariale(e.reputation) / 1000) * 1000 });
    }
  }
  return res;
}

// ───────────────────────── Nouvelles générations ─────────────────────────

/**
 * Fin de saison : coachs à nom inventé pour garder le vivier de libres autour de sa cible (au plus 20).
 * Les postes encore vacants vont absorber des libres au carrousel du 15 juin : on les déduit du vivier.
 */
export function nouvellesGenerations(etat: EtatJeu): Entraineur[] {
  if (!etat.entraineurs) return [];
  const cible = Math.round(PART_LIBRES * Object.keys(etat.clubs).length);
  const libres = entraineursIAActifs(etat).filter((e) => e.statut === 'libre').length;
  const vacants = Object.values(etat.clubs).filter((c) => !c.manager && !c.entraineur).length;
  const n = borner(cible - (libres - vacants), 0, MAX_INVENTES);
  const res: Entraineur[] = [];
  if (!n) return res;
  const pris = nomsPris(etat);
  const s = statsEntraineurs(etat);
  for (let i = 0; i < n; i++) {
    const r = rng(etat.graine, 'entraineur-gen', etat.saison, i);
    const nationalite = nationaliteAuHasard(etat, r);
    const competence = borner(Math.round(r.normal(45, 8)), 25, 80);
    res.push(ajouterEntraineur(etat, r, {
      id: nouvelIdEntraineur(etat), ...nomUnique(etat, nationalite, r, pris), nationalite, age: r.entier(34, 45),
      reputation: r.entier(10, 30), competence, potentiel: Math.min(95, Math.round(competence + r.reel(5, 35))), origine: 'nouveau',
    }));
    s.nouveaux++; s.inventes++;
  }
  return res;
}

// ───────────────────────── Migration ─────────────────────────

/**
 * Ancienne sauvegarde : périodes des humains approchées à partir de leur historique (une période par suite de
 * saisons au même club, bilan inconnu donc à zéro) et titres repris du palmarès.
 */
export function migrerHumains(etat: EtatJeu): void {
  for (const man of Object.values(etat.managers).sort((a, b) => comparerIds(a.id, b.id))) {
    const e = ficheHumain(etat, man);
    if (!e) continue;
    e.periodes = [];
    const suites: { club: ClubId; de: number; a: number }[] = [];
    for (const h of [...man.historique].sort((a, b) => a.saison - b.saison)) {
      const der = suites[suites.length - 1];
      if (der && der.club === h.club && der.a === h.saison - 1) der.a = h.saison;
      else suites.push({ club: h.club, de: h.saison, a: h.saison });
    }
    for (const s of suites) {
      const enCours = man.club === s.club && s === suites[suites.length - 1];
      e.periodes.push({
        club: s.club, debut: debutSaison(s.de), fin: enCours ? null : debutSaison(s.a + 1) - 1, saisonDebut: s.de,
        saisonFin: enCours ? null : s.a, bilan: bilanVide(), titres: 0, ...(enCours ? {} : { motifFin: 'depart' as const }),
      });
      if (!enCours) e.records.plusLonguePeriode = Math.max(e.records.plusLonguePeriode, s.a - s.de + 1);
    }
    if (man.club && !e.periodes.some((p) => p.fin === null)) {
      const der = suites[suites.length - 1];
      const deb = der && der.club === man.club ? der.de : etat.saison;
      e.periodes.push({ club: man.club, debut: debutSaison(deb), fin: null, saisonDebut: deb, saisonFin: null, bilan: bilanVide(), titres: 0 });
    }
    e.statut = man.club ? 'poste' : 'libre';
    e.club = man.club;
    e.libreDepuis = man.club ? undefined : etat.jour;
    e.saisonEnCours = man.club ? { saison: etat.saison, club: man.club, j: 0 } : undefined;
    e.reputation = man.reputation;
    // titres : ceux de ses clubs pendant ses périodes
    e.titres = [];
    for (const pal of etat.palmares) {
      const p = e.periodes.find((x) => x.club === pal.vainqueur && pal.saison >= x.saisonDebut && pal.saison <= (x.saisonFin ?? etat.saison));
      if (!p) continue;
      e.titres.push({ saison: pal.saison, comp: pal.comp, nom: pal.nom, club: pal.vainqueur, age: 0 });
      p.titres++;
    }
  }
}
