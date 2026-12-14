/**
 * Carrière des entraîneurs : périodes en club, nominations et départs, statistiques des matchs dirigés,
 * records, titres, évolution annuelle (réputation, compétence) et retraites.
 *
 * Un seul modèle pour tous : coachs de l'ordinateur (`club.entraineur`) et managers humains (fiche `eh-<id>`,
 * reliée par `manager.entraineur`). `club.manager` reste le seul marqueur d'un club humain.
 */
import { objectifPour, rangAttendu } from '../club/board';
import { jourFinSaison } from '../competitions/calendrier';
import { CHAMPIONNATS } from '../competitions/creation';
import { NATIONALITE_PAYS } from '../donnees/nationalites';
import { borner, rng } from '../rng';
import { actuEntraineur } from '../util';
import type {
  BilanVND, Club, ClubId, EtatJeu, Entraineur, Manager, Match, Palmares, PalierEntraineur,
  PeriodeEntraineur, RecordsEntraineur, StatsEntraineurs,
} from '../types';
import { AGE_PROGRESSION, PATIENCE, RAPPEL_REPUTATION, pointsTitre, probaRetraiteAge, statsVides, titreMajeur, MAX_RETRAITES_SAISON, AGE_MAX } from './constantes';

// ───────────────────────── Accès ─────────────────────────

export function statsEntraineurs(etat: EtatJeu): StatsEntraineurs {
  return (etat.stats.entraineurs ??= statsVides());
}

const COLLATEUR = new Intl.Collator('en', { numeric: true });

/** Ordre « naturel » des identifiants (e2 avant e10), comme `localeCompare(b, 'en', { numeric: true })`, en plus rapide. */
export function comparerIds(a: string, b: string): number {
  return COLLATEUR.compare(a, b);
}

/** Tous les entraîneurs, triés par identifiant (ordre de parcours déterministe). */
export function entraineursTries(etat: EtatJeu): Entraineur[] {
  return Object.values(etat.entraineurs ?? {}).sort((a, b) => comparerIds(a.id, b.id));
}

/** Coachs de l'ordinateur encore en activité (en poste ou libres). */
export function entraineursIAActifs(etat: EtatJeu): Entraineur[] {
  return entraineursTries(etat).filter((e) => !e.manager && e.statut !== 'retraite');
}

/** Entraîneur qui dirige le club : coach de l'ordinateur, fiche du manager humain, ou null (poste vacant). */
export function coachDuClub(etat: EtatJeu, clubId: ClubId): Entraineur | null {
  const club = etat.clubs[clubId];
  if (!club || !etat.entraineurs) return null;
  const id = club.manager ? etat.managers[club.manager]?.entraineur : club.entraineur;
  return id ? etat.entraineurs[id] ?? null : null;
}

export function bilanVide(): BilanVND {
  return { j: 0, v: 0, n: 0, d: 0, bp: 0, bc: 0 };
}

export function recordsVides(): RecordsEntraineur {
  return { serieSansDefaite: 0, serieEnCours: 0, plusLargeVictoire: null, plusLonguePeriode: 0 };
}

export function periodeEnCours(e: Entraineur): PeriodeEntraineur | null {
  const p = e.periodes[e.periodes.length - 1];
  return p && p.fin === null ? p : null;
}

/** Pourcentage de victoires (0-1). */
export function pctVictoires(b: BilanVND): number {
  return b.j ? b.v / b.j : 0;
}

// ───────────────────────── Palier ─────────────────────────

/** Palier visible d'un entraîneur (dans l'ordre : mondial, reconnu, prometteur, expérimenté, moyen). */
export function palier(e: Entraineur): PalierEntraineur {
  if (e.reputation >= 85) return 'mondial';
  if (e.reputation >= 70) return 'reconnu';
  if (!e.manager && e.age <= 42 && e.potentiel - e.competence >= 8 && e.reputation < 55) return 'prometteur';
  if (e.reputation >= 55 || (e.reputation >= 45 && e.carriere.j + (e.avant?.matchs ?? 0) >= 400)) return 'experimente';
  return 'moyen';
}

/** Compétence affichée en étoiles (1 à 5) ; null pour un humain. */
export function etoiles(e: Entraineur): number | null {
  return e.manager ? null : borner(Math.ceil(e.competence / 20), 1, 5);
}

// ───────────────────────── Périodes, nominations, départs ─────────────────────────

function dureeSaisons(p: PeriodeEntraineur, saison: number): number {
  return (p.saisonFin ?? saison) - p.saisonDebut + 1;
}

/**
 * Première saison dirigée par un coach nommé aujourd'hui : après la fin de saison (3 juin), une nomination de
 * l'intersaison vaut pour la saison suivante (`etat.saison` ne change que le 1er juillet).
 */
export function saisonDeNomination(etat: EtatJeu): number {
  return etat.jour >= jourFinSaison(etat.saison) ? etat.saison + 1 : etat.saison;
}

export function debutPeriode(etat: EtatJeu, e: Entraineur, clubId: ClubId): void {
  const saison = saisonDeNomination(etat);
  e.periodes.push({ club: clubId, debut: etat.jour, fin: null, saisonDebut: saison, saisonFin: null, bilan: bilanVide(), titres: 0 });
  e.saisonEnCours = { saison, club: clubId, j: 0 };
  e.records.plusLonguePeriode = Math.max(e.records.plusLonguePeriode, 1);
}

export function finPeriode(etat: EtatJeu, e: Entraineur, motif: NonNullable<PeriodeEntraineur['motifFin']>): void {
  const p = periodeEnCours(e);
  if (!p) return;
  p.fin = etat.jour;
  // départ pendant l'intersaison qui a suivi sa nomination : aucune saison dirigée, la période reste sur sa saison de début
  p.saisonFin = Math.max(p.saisonDebut, etat.saison);
  p.motifFin = motif;
  e.records.plusLonguePeriode = Math.max(e.records.plusLonguePeriode, dureeSaisons(p, etat.saison));
  e.saisonEnCours = undefined;
}

/**
 * Nomme un coach de l'ordinateur à la tête d'un club IA (le coach doit être libre).
 * `initial` : création de la partie (pas compté comme un changement, objectif fixé ensuite pour tous).
 */
export function nommer(etat: EtatJeu, e: Entraineur, club: Club, opts: { finContrat: number; salaire: number; initial?: boolean }): void {
  if (club.manager) throw new Error(`Club humain : ${club.id} ne peut pas recevoir un entraîneur de l'ordinateur.`);
  e.statut = 'poste';
  e.club = club.id;
  e.libreDepuis = undefined;
  e.poste = {
    club: club.id, depuis: etat.jour, finContrat: opts.finContrat, salaire: opts.salaire, confiance: 60,
    objectif: !opts.initial && club.ligue ? objectifPour(etat, club, 0) : null, matchsAuClub: 0,
  };
  club.entraineur = e.id;
  debutPeriode(etat, e, club.id);
  if (!opts.initial) {
    const s = statsEntraineurs(etat);
    e.dernierMouvement = etat.saison;
    s.changements++;
    if (club.vacantDepuis !== undefined) { s.joursVacance += etat.jour - club.vacantDepuis; s.pourvus++; }
  }
  delete club.vacantDepuis;
}

/** Le coach quitte son club : période close, poste vacant. Il devient libre (sauf retraite). Renvoie l'ancien club. */
export function quitterClub(etat: EtatJeu, e: Entraineur, motif: NonNullable<PeriodeEntraineur['motifFin']>): Club | null {
  const club = e.club ? etat.clubs[e.club] ?? null : null;
  finPeriode(etat, e, motif);
  if (club && club.entraineur === e.id) {
    club.entraineur = null;
    club.vacantDepuis = etat.jour;
  }
  e.club = null;
  e.poste = null;
  if (motif !== 'retraite') {
    e.statut = 'libre';
    e.libreDepuis = etat.jour;
  }
  return club;
}

// ───────────────────────── Managers humains ─────────────────────────

/** Fiche de carrière d'un manager humain (créée au besoin, si la partie gère les entraîneurs). */
export function ficheHumain(etat: EtatJeu, man: Manager): Entraineur | null {
  if (!etat.entraineurs) return null;
  const id = man.entraineur ?? `eh-${man.id}`;
  let e = etat.entraineurs[id];
  if (!e) {
    const club = man.club ? etat.clubs[man.club] : null;
    e = {
      id, nom: man.nom, nomComplet: man.nom, nationalite: (club && NATIONALITE_PAYS[club.pays]) || 'France',
      // âge inconnu pour un humain : 0, à masquer à l'affichage
      age: 0, reputation: man.reputation, competence: 0, potentiel: 0, ambition: 'equilibre', style: 'equilibre', formateur: false,
      statut: 'libre', club: null, poste: null, libreDepuis: etat.jour, manager: man.id, origine: 'humain',
      carriere: bilanVide(), periodes: [], titres: [], distinctions: [], records: recordsVides(),
    };
    etat.entraineurs[id] = e;
  }
  man.entraineur = id;
  return e;
}

/** Le manager humain prend la tête d'un club (début de période). */
export function humainArrive(etat: EtatJeu, man: Manager, clubId: ClubId): void {
  const e = ficheHumain(etat, man);
  if (!e) return;
  if (periodeEnCours(e)) finPeriode(etat, e, 'depart');
  e.statut = 'poste';
  e.club = clubId;
  e.libreDepuis = undefined;
  debutPeriode(etat, e, clubId);
}

/** Le manager humain quitte son club (départ ou licenciement). */
export function humainPart(etat: EtatJeu, man: Manager, motif: 'depart' | 'licencie'): void {
  const e = ficheHumain(etat, man);
  if (!e) return;
  finPeriode(etat, e, motif);
  e.statut = 'libre';
  e.club = null;
  e.libreDepuis = etat.jour;
}

// ───────────────────────── Actualités ─────────────────────────

/** Le club joue dans le même championnat qu'un club humain. */
function championnatDUnHumain(etat: EtatJeu, club: Club): boolean {
  return !!club.ligue && Object.values(etat.managers).some((m) => m.club && etat.clubs[m.club]?.ligue === club.ligue);
}

/** Nomination, licenciement ou départ : publié seulement si l'événement est important. */
export function annoncerMouvement(etat: EtatJeu, e: Entraineur, club: Club, texte: string, licenciementEnCours = false): void {
  if (club.reputation >= 75 || e.reputation >= 80 || (licenciementEnCours && championnatDUnHumain(etat, club))) {
    actuEntraineur(etat, 'entraineur', texte, [club.id], e);
  }
}

// ───────────────────────── Matchs dirigés ─────────────────────────

/**
 * Après chaque match officiel : bilan de la période et de la carrière, records, matchs au club,
 * confiance de la direction (coachs de l'ordinateur). O(1).
 */
export function enregistrerMatchEntraineurs(etat: EtatJeu, m: Match): void {
  if (!etat.entraineurs || !m.score) return;
  const comp = etat.competitions[m.comp];
  for (const cote of [0, 1] as const) {
    const clubId = cote === 0 ? m.dom : m.ext;
    const e = coachDuClub(etat, clubId);
    if (!e) continue;
    const p = periodeEnCours(e);
    if (!p || p.club !== clubId) continue;
    const bp: number = m.score[cote], bc: number = m.score[1 - cote];
    const res = bp > bc ? 'v' : bp === bc ? 'n' : 'd';
    for (const b of [p.bilan, e.carriere]) { b.j++; b[res]++; b.bp += bp; b.bc += bc; }
    if (!e.saisonEnCours || e.saisonEnCours.saison !== etat.saison || e.saisonEnCours.club !== clubId) e.saisonEnCours = { saison: etat.saison, club: clubId, j: 0 };
    e.saisonEnCours.j++;
    const rec = e.records;
    rec.serieEnCours = res === 'd' ? 0 : rec.serieEnCours + 1;
    rec.serieSansDefaite = Math.max(rec.serieSansDefaite, rec.serieEnCours);
    if (bp - bc > (rec.plusLargeVictoire?.ecart ?? 0)) {
      rec.plusLargeVictoire = { ecart: bp - bc, score: [bp, bc], adversaire: cote === 0 ? m.ext : m.dom, saison: etat.saison };
    }
    if (e.manager || !e.poste) continue;
    e.poste.matchsAuClub++;
    // confiance : même formule que pour le manager humain, sans le réglage de difficulté
    if (!m.cotes) continue;
    const [v, n] = cote === 0 ? [m.cotes[0], m.cotes[1]] : [m.cotes[2], m.cotes[1]];
    const pts = res === 'v' ? 3 : res === 'n' ? 1 : 0;
    let delta = (pts - (3 * v + n)) * (comp?.type === 'championnat' ? 1.6 : 0.8);
    if (delta < 0) delta *= PATIENCE[palier(e)];
    e.poste.confiance = borner(e.poste.confiance + delta, 0, 100);
  }
}

// ───────────────────────── Titres ─────────────────────────

/** Le titre va au coach en poste du vainqueur (ordinateur ou humain). À appeler à chaque `etat.palmares.push`. */
export function crediterTitre(etat: EtatJeu, pal: Palmares): void {
  const e = coachDuClub(etat, pal.vainqueur);
  if (!e) return;
  const club = etat.clubs[pal.vainqueur];
  const majeur = pal.comp === 'LDC' || CHAMPIONNATS[pal.comp]?.division === 1;
  const exploit = majeur && (club.reputation < 70 || rangAttendu(etat, club).rang >= 5);
  e.titres.push({ saison: pal.saison, comp: pal.comp, nom: pal.nom, club: pal.vainqueur, age: e.age, ...(exploit ? { exploit: true } : {}) });
  const p = periodeEnCours(e);
  if (p && p.club === pal.vainqueur) p.titres++;
  // un titre fait la réputation (LDC +5, D1 +3,3, LE +2,7, coupe nationale +1,3…) ; celle de l'humain suit son manager
  if (!e.manager) e.reputation = arrondi1(Math.min(99, e.reputation + pointsTitre(pal.comp) / 3));
}

/** Nom du coach à ajouter au texte d'un titre majeur. */
export function mentionEntraineur(etat: EtatJeu, clubId: ClubId): string {
  const e = coachDuClub(etat, clubId);
  return e ? ` Entraîneur : ${e.nomComplet}.` : '';
}

// ───────────────────────── Évolution annuelle ─────────────────────────

export type Attendus = Map<ClubId, { rang: number; taille: number }>;

/** Rang de fin de saison d'un club dans son championnat actuel (null si invité ou pas encore classé). */
export function rangFinal(etat: EtatJeu, club: Club): number | null {
  if (!club.ligue) return null;
  return club.historique.find((h) => h.saison === etat.saison && h.comp === club.ligue)?.rang ?? null;
}

/**
 * Fin de saison (après le bilan du board, avant les montées et descentes) : réputation et compétence.
 * Coachs en poste depuis au moins 10 matchs dans la saison : performance par rapport au rang attendu, titres,
 * objectif, relégation. Libres depuis plus de 300 jours : réputation en baisse. Humains : réputation synchronisée.
 */
export function bilanEntraineursSaison(etat: EtatJeu, attendus: Attendus, relegues: Set<ClubId>): void {
  for (const e of entraineursTries(etat)) {
    if (e.statut === 'retraite') continue;
    if (e.manager) {
      const man = etat.managers[e.manager];
      if (man) e.reputation = man.reputation;
      continue;
    }
    let perf = 0;
    const club = e.club ? etat.clubs[e.club] : null;
    const p = periodeEnCours(e);
    if (club && p) e.records.plusLonguePeriode = Math.max(e.records.plusLonguePeriode, dureeSaisons(p, etat.saison));
    if (club && e.poste && e.saisonEnCours?.saison === etat.saison && e.saisonEnCours.club === club.id && e.saisonEnCours.j >= 10) {
      const titres = e.titres.filter((t) => t.saison === etat.saison && t.club === club.id).reduce((s, t) => s + pointsTitre(t.comp), 0);
      perf = titres / 2;
      const rang = rangFinal(etat, club);
      const att = attendus.get(club.id);
      if (rang !== null && att) {
        perf += 10 * (att.rang - rang) / att.taille;
        if (e.poste.objectif) perf += rang <= e.poste.objectif.rangCible ? 2 : -2;
        if (relegues.has(club.id)) perf -= 4;
      }
      let rep = e.reputation + borner(0.8 * perf, -8, 10);
      rep += RAPPEL_REPUTATION * (0.5 * club.reputation + 0.5 * e.competence - rep);
      e.reputation = arrondi1(borner(rep, 1, 99));
    } else if (e.statut === 'libre' && e.libreDepuis !== undefined && etat.jour - e.libreDepuis > 300) {
      e.reputation = arrondi1(borner(e.reputation - 2, 1, 99));
    }
    const r = rng(etat.graine, 'entraineur-evol', etat.saison, e.id);
    if (e.age < AGE_PROGRESSION && e.competence < e.potentiel) {
      const gain = r.reel(0.5, 2.5) * (palier(e) === 'prometteur' ? 1.5 : 1) + (perf > 3 ? 1 : 0);
      e.competence = arrondi1(Math.min(e.potentiel, e.competence + gain));
    } else if (e.age > 62) {
      e.competence = arrondi1(Math.max(20, e.competence - r.reel(0, 1.5)));
    } else if (perf > 3) {
      // les succès font encore progresser un coach confirmé, au-delà du potentiel prévu (sinon l'élite s'éteint)
      e.competence = arrondi1(Math.min(95, e.competence + r.reel(0.3, 1.2)));
      e.potentiel = Math.max(e.potentiel, e.competence);
    }
  }
}

export function arrondi1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** 1er juillet : tout le monde prend un an (sauf retraités et humains, dont l'âge est inconnu). */
export function vieillirEntraineurs(etat: EtatJeu): void {
  for (const e of Object.values(etat.entraineurs ?? {})) if (e.statut !== 'retraite' && !e.manager) e.age += 1;
}

// ───────────────────────── Retraites ─────────────────────────

export function probaRetraiteEntraineur(etat: EtatJeu, e: Entraineur): number {
  let p = probaRetraiteAge(e.age);
  if (p >= 1) return 1;
  if (e.statut === 'libre' && e.libreDepuis !== undefined) {
    // sans poste depuis longtemps : il finit par quitter le métier, à tout âge (sinon le vivier gonfle sans fin)
    const libre = etat.jour - e.libreDepuis;
    if (libre >= 2 * 365) p = Math.max(e.age >= 50 ? p * 3 : p, 0.2);
    else if (libre >= 365) p = Math.max(e.age >= 50 ? p * 1.5 : p, 0.05);
  }
  if (e.statut === 'poste' && e.reputation >= 80) p *= 0.6;
  if (e.licencieSaison === etat.saison && e.age >= 60) p *= 2;
  return Math.min(1, p);
}

/** Fin de saison : retraites des coachs de l'ordinateur (jamais des humains). */
export function retraitesEntraineurs(etat: EtatJeu): Entraineur[] {
  const partis: Entraineur[] = [];
  const candidats = entraineursIAActifs(etat)
    .filter((e) => rng(etat.graine, 'entraineur-retraite', etat.saison, e.id).chance(probaRetraiteEntraineur(etat, e)));
  // une génération d'entraîneurs ne s'en va pas d'un coup : au-delà du plafond, les plus jeunes font une saison de plus
  // (la limite d'âge passe avant le plafond : à AGE_MAX, on s'arrête toujours)
  const tries = [...candidats].sort((a, b) => b.age - a.age);
  const obliges = tries.filter((e) => e.age >= AGE_MAX).length;
  const retenus = new Set(tries.slice(0, Math.max(obliges, MAX_RETRAITES_SAISON)));
  for (const e of candidats.filter((x) => retenus.has(x))) {
    if (e.statut === 'poste') quitterClub(etat, e, 'retraite');
    e.statut = 'retraite';
    e.club = null;
    e.poste = null;
    e.libreDepuis = undefined;
    e.retraite = { saison: etat.saison, age: e.age };
    statsEntraineurs(etat).retraites++;
    partis.push(e);
    const majeurs = e.titres.filter((t) => titreMajeur(t.comp)).length;
    if (e.reputation >= 75 || e.pantheon || majeurs >= 3) {
      actuEntraineur(etat, 'entraineur', `${e.nomComplet} met fin à sa carrière d'entraîneur à ${e.age} ans (${e.titres.length} titre${e.titres.length > 1 ? 's' : ''}).`, [], e);
    }
  }
  return partis;
}

