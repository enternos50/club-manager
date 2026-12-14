/**
 * Marché des entraîneurs des clubs de l'ordinateur : objectifs et confiance de la direction, licenciements,
 * fins de contrat, recrutement des clubs vacants (offres, choix du coach, débauchage en chaîne), adjoints promus.
 * Plus les crochets appelés par la boucle de jeu (hebdo, mensuel, fin de saison, intersaison).
 */
import { objectifPour } from '../club/board';
import { forceReference } from '../club/compo';
import { bonusEntraineur } from './influence';
import { CHAMPIONNATS, clubsDuChampionnat } from '../competitions/creation';
import { dateDe, jourDe, saisonDe } from '../dates';
import { NATIONALITE_PAYS } from '../donnees/nationalites';
import { rng, type Rng } from '../rng';
import { actuEntraineur } from '../util';
import type { Club, ClubId, EntraineurId, EtatJeu, Entraineur, Joueur } from '../types';
import {
  annoncerMouvement, bilanEntraineursSaison, comparerIds, entraineursIAActifs, nommer, palier, periodeEnCours,
  quitterClub, rangFinal, retraitesEntraineurs, statsEntraineurs, vieillirEntraineurs, type Attendus,
} from './carriere';
import { ECART_DEPART, INERTIE, MANCHES, PART_BUDGET_COACH, PATIENCE, POIDS_AMBITION, PROBA_LICENCIEMENT, SEUIL_LICENCIEMENT, demandeSalariale } from './constantes';
import { creerAdjoint, nouvellesGenerations, reconversionsJoueurs } from './generation';
import { compacterEntraineurs, distinctionsSaison, verifierPantheon } from './pantheon';

// ───────────────────────── Rangs attendus (cache) ─────────────────────────

/**
 * Rang attendu de chaque club dans son championnat (même calcul que `rangAttendu`, une seule passe :
 * `forceReference` n'est calculée qu'une fois par club). Invités : rang 1 sur 1.
 * `avecCoach` (bilan de fin de saison des coachs, lot 2) : la force tient compte de l'apport attendu du coach sur
 * le terrain (son bonus de force, majoré de moitié pour ses choix en match), pour que cet apport ne soit pas compté
 * comme une surperformance qui le ferait encore progresser (sinon la compétence moyenne dérive vers le haut).
 */
export function rangsAttendus(etat: EtatJeu, avecCoach = false): Attendus {
  const res: Attendus = new Map();
  const force = new Map<ClubId, number>();
  for (const id of Object.keys(CHAMPIONNATS)) {
    const ids = clubsDuChampionnat(etat, id);
    for (const c of ids) force.set(c, forceReference(etat, etat.clubs[c]) + (avecCoach ? 1.5 * bonusEntraineur(etat, c) : 0));
    const tri = [...ids].sort((a, b) => force.get(b)! - force.get(a)!);
    tri.forEach((c, i) => {
      const club = etat.clubs[c];
      let rang = i + 1;
      const precedent = club.historique.find((h) => h.saison === etat.saison - 1 && h.comp === club.ligue);
      if (precedent) rang = Math.max(1, Math.round((2 * rang + precedent.rang) / 3));
      res.set(c, { rang, taille: ids.length });
    });
  }
  for (const c of Object.values(etat.clubs)) if (!res.has(c.id)) res.set(c.id, { rang: 1, taille: 1 });
  return res;
}

// ───────────────────────── Objectifs, licenciements, contrats ─────────────────────────

/** Début de saison (après la création des compétitions) : objectif de chaque coach de l'ordinateur en poste. */
export function fixerObjectifsIA(etat: EtatJeu): void {
  if (!etat.entraineurs) return;
  const attendus = rangsAttendus(etat);
  for (const e of entraineursIAActifs(etat)) {
    if (!e.poste || !e.club) continue;
    const club = etat.clubs[e.club];
    e.poste.objectif = club.ligue ? objectifPour(etat, club, 0, attendus.get(club.id)) : null;
    e.poste.confiance = Math.max(e.poste.confiance, 45);
  }
}

/** Le club IA n'a plus d'entraîneur parce qu'il l'a licencié : promotion éventuelle de l'adjoint. */
function formationInterne(etat: EtatJeu, club: Club): void {
  if (club.manager || club.entraineur) return;
  // un de ses anciens joueurs est libre : le marché le favorisera (+8)
  if (entraineursIAActifs(etat).some((e) => e.statut === 'libre' && e.ancienJoueur?.dernierClub === club.id)) return;
  const r = rng(etat.graine, 'adjoint', etat.jour, club.id);
  if (!r.chance(club.reserve ? 0.25 : 0.08 + 0.03 * club.installations.formation)) return;
  const e = creerAdjoint(etat, club, r);
  nommer(etat, e, club, { finContrat: etat.saison + 1, salaire: Math.round(demandeSalariale(e.reputation) / 1000) * 1000 });
  annoncerMouvement(etat, e, club, `${club.nom} promeut son adjoint ${e.nomComplet} au poste d'entraîneur principal.`);
}

/** Licenciement d'un coach de l'ordinateur par sa direction. */
export function licencierEntraineur(etat: EtatJeu, e: Entraineur, enCoursDeSaison: boolean): void {
  const club = quitterClub(etat, e, 'licencie');
  e.reputation = Math.max(1, e.reputation - 5);
  e.licencieSaison = etat.saison;
  statsEntraineurs(etat).licenciements++;
  if (!club) return;
  annoncerMouvement(etat, e, club, `${club.nom} se sépare de son entraîneur ${e.nomComplet}.`, enCoursDeSaison);
  formationInterne(etat, club);
}

/**
 * Le 1er du mois, de septembre à avril : confiance sous le seuil du palier, au moins 10 matchs au club et
 * 8 journées jouées → licenciement une fois sur deux. Les invités européens ne sont jamais licenciés.
 */
export function licenciementsMensuels(etat: EtatJeu): void {
  if (!etat.entraineurs) return;
  const mois = dateDe(etat.jour).mois;
  if (mois > 4 && mois < 9) return;
  for (const e of entraineursIAActifs(etat)) {
    if (!e.poste || !e.club) continue;
    const club = etat.clubs[e.club];
    if (!club.ligue || e.poste.matchsAuClub < 10 || e.poste.confiance >= SEUIL_LICENCIEMENT[palier(e)]) continue;
    const joues = etat.competitions[club.ligue]?.classement.find((l) => l.club === club.id)?.j ?? 0;
    if (joues < 8) continue;
    if (rng(etat.graine, 'entraineur-licenc', etat.jour, e.id).chance(PROBA_LICENCIEMENT)) licencierEntraineur(etat, e, true);
  }
}

/** Fin de saison : objectif manqué avec une confiance sous 30, ou relégation (3 fois sur 4, sauf arrivée après le 1er janvier). */
function licenciementsFinSaison(etat: EtatJeu, relegues: Set<ClubId>): void {
  const janvier = jourDe(etat.saison + 1, 1, 1);
  for (const e of entraineursIAActifs(etat)) {
    if (!e.poste || !e.club) continue;
    const club = etat.clubs[e.club];
    if (!club.ligue) continue;
    const rang = rangFinal(etat, club);
    const manque = rang !== null && !!e.poste.objectif && rang > e.poste.objectif.rangCible;
    // bilan de la direction, comme pour le manager humain (objectif atteint : +15 ; manqué : jusqu'à -30)
    if (rang !== null && e.poste.objectif) {
      const delta = manque ? -Math.min(30, (rang - e.poste.objectif.rangCible) * 4) * PATIENCE[palier(e)] : 15;
      e.poste.confiance = Math.max(0, Math.min(100, e.poste.confiance + delta));
    }
    let renvoi = manque && e.poste.confiance < 30;
    if (!renvoi && relegues.has(club.id) && e.poste.depuis < janvier) renvoi = rng(etat.graine, 'entraineur-licenc', etat.jour, e.id).chance(0.75);
    if (renvoi) licencierEntraineur(etat, e, false);
  }
}

/** Contrats qui se terminent : le club renouvelle si la confiance est d'au moins 50, sauf refus d'un carriériste trop grand pour le club. */
function finsDeContrat(etat: EtatJeu): void {
  for (const e of entraineursIAActifs(etat)) {
    if (!e.poste || !e.club || e.poste.finContrat > etat.saison) continue;
    const club = etat.clubs[e.club];
    const refuse = e.ambition === 'carrieriste' && e.reputation > club.reputation + 15;
    if (e.poste.confiance >= 50 && !refuse) {
      e.poste.finContrat = etat.saison + rng(etat.graine, 'entraineur-contrat', etat.saison, e.id).entier(1, 3);
      continue;
    }
    quitterClub(etat, e, 'fin-contrat');
    annoncerMouvement(etat, e, club, refuse
      ? `${e.nomComplet} refuse de prolonger et quitte ${club.nom}.`
      : `${club.nom} ne prolonge pas son entraîneur ${e.nomComplet}.`);
  }
}

// ───────────────────────── Recrutement ─────────────────────────

export type PhaseMarche = 'hebdo' | 'intersaison';

interface Proposition { club: Club; salaire: number }

function joursLibre(etat: EtatJeu, e: Entraineur): number {
  return e.statut === 'libre' && e.libreDepuis !== undefined ? etat.jour - e.libreDepuis : 0;
}

/** Candidats d'un club vacant, du meilleur au moins bon (au plus 3). */
export function candidatsPour(etat: EtatJeu, club: Club, coachs: Entraineur[], phase: PhaseMarche, exclus: Set<EntraineurId> | undefined, r: Rng): Entraineur[] {
  const vacance = club.vacantDepuis !== undefined ? etat.jour - club.vacantDepuis : 0;
  const semaines = Math.floor(vacance / 7);
  const min = club.reputation - 25 - 5 * semaines, max = club.reputation + 20;
  const debauche = phase === 'intersaison' || vacance >= 21;
  const ecart = phase === 'intersaison' ? 8 : 15;
  const notes: { e: Entraineur; v: number }[] = [];
  for (const e of coachs) {
    if (exclus?.has(e.id) || e.statut === 'retraite' || e.manager) continue;
    if (e.dernierMouvement !== undefined && e.dernierMouvement >= etat.saison) continue;
    if (e.reputation < min || e.reputation > max) continue;
    if (club.reserve && (e.age > 50 || e.reputation > 45)) continue;
    if (e.statut === 'poste') {
      if (!debauche || !e.club || e.club === club.id) continue;
      const actuel = etat.clubs[e.club];
      const p = periodeEnCours(e);
      // les invités européens ne perdent leur coach qu'en fin de contrat ou à la retraite
      if (actuel.manager || !actuel.ligue || actuel.reputation > club.reputation - ecart || !p || saisonDe(p.debut) >= etat.saison) continue; // nommé pendant la saison civile en cours (intersaison comprise)
    }
    let v = 0.6 * e.reputation + 0.4 * (e.competence + r.normal(0, 6));
    // « pari » des petits clubs : jeune prometteur ou ancien joueur sans expérience
    if (club.reputation < 55 && (palier(e) === 'prometteur' || (e.ancienJoueur && !e.periodes.length))) v += 5;
    if (e.ancienJoueur?.dernierClub === club.id) v += 8;
    // renouvellement : les clubs modestes tentent des visages neufs, et un coach oublié depuis longtemps perd la cote
    if (club.reputation < 70 && !e.periodes.length) v += 3;
    v -= Math.min(6, (joursLibre(etat, e) / 365) * 4);
    notes.push({ e, v });
  }
  return notes.sort((a, b) => b.v - a.v || comparerIds(a.e.id, b.e.id)).slice(0, 3).map((x) => x.e);
}

/** Le coach refuse d'emblée : club trop petit pour lui, ou salaire trop bas (sauf s'il est libre depuis longtemps). */
export function offreAcceptable(etat: EtatJeu, e: Entraineur, club: Club, salaire: number): boolean {
  const libre = joursLibre(etat, e);
  if (club.reputation < e.reputation - (libre >= 182 ? 40 : 25)) return false;
  if (salaire < 0.7 * demandeSalariale(e.reputation) && libre < 140) return false;
  return true;
}

/** Attrait d'un poste pour un coach : prestige, projet sportif, salaire, stabilité (avec un bruit N(0, 4)). */
export function utilitePoste(etat: EtatJeu, e: Entraineur, club: Club, salaire: number, attendus: Attendus, r: Rng): number {
  const w = POIDS_AMBITION[e.ambition];
  let projet: number;
  const att = attendus.get(club.id) ?? { rang: 1, taille: 1 };
  if (!club.ligue) projet = club.reputation / 2;
  else if (CHAMPIONNATS[club.ligue].division === 1) {
    const europe = (['LDC', 'LE', 'LC'] as const).some((c) => etat.qualifiesEurope[c]?.includes(club.id));
    projet = 100 - 80 * (att.rang - 1) / Math.max(1, att.taille - 1) + (europe ? 8 : 0);
  } else projet = 40 - 2 * att.rang;
  const argent = 100 * Math.min(1.3, salaire / demandeSalariale(e.reputation)) / 1.3;
  const stabilite = e.club === club.id ? 100 : e.nationalite === NATIONALITE_PAYS[club.pays] ? 60 : 30;
  return w.p * club.reputation + w.j * projet + w.s * argent + w.t * stabilite + r.normal(0, 4);
}

function clubsVacants(etat: EtatJeu): Club[] {
  return Object.values(etat.clubs).filter((c) => !c.manager && !c.entraineur).sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
}

/**
 * Recrutement des clubs vacants. `hebdo` (chaque lundi) : seulement les libres, sauf vacance de 21 jours ou plus
 * (débauchage dans un club plus petit d'au moins 15). `intersaison` : débauchage ouvert (club plus petit d'au moins 8,
 * au moins une saison au club). Au plus 3 manches ; un club dont le coach vient d'être débauché entre dans la manche
 * suivante. Un coach ne change de club qu'une fois par saison.
 */
export function marcheEntraineurs(etat: EtatJeu, phase: PhaseMarche): void {
  if (!etat.entraineurs) return;
  let vacants = clubsVacants(etat);
  if (!vacants.length) return;
  const coachs = entraineursIAActifs(etat);
  let attendus: Attendus | null = null;
  const refus = new Map<ClubId, Set<EntraineurId>>();
  const annonces = new Set<EntraineurId>();
  const stats = statsEntraineurs(etat);
  for (let manche = 0; manche < MANCHES && vacants.length; manche++) {
    const r = rng(etat.graine, 'entraineurs-marche', etat.jour, phase, manche);
    const offres = new Map<EntraineurId, Proposition[]>();
    for (const club of vacants) {
      const e = candidatsPour(etat, club, coachs, phase, refus.get(club.id), r)[0];
      if (!e) continue;
      const salaire = Math.round(Math.min(PART_BUDGET_COACH * club.finances.budgetSalarial, demandeSalariale(e.reputation) * r.reel(0.9, 1.2)) / 1000) * 1000;
      if (!offres.has(e.id)) offres.set(e.id, []);
      offres.get(e.id)!.push({ club, salaire });
    }
    if (!offres.size) break;
    attendus ??= rangsAttendus(etat);
    for (const id of [...offres.keys()].sort(comparerIds)) {
      const e = etat.entraineurs[id];
      const props = offres.get(id)!;
      let choix: { o: Proposition; u: number } | null = null;
      for (const o of props) {
        if (!offreAcceptable(etat, e, o.club, o.salaire)) continue;
        const u = utilitePoste(etat, e, o.club, o.salaire, attendus, r);
        if (!choix || u > choix.u) choix = { o, u };
      }
      if (choix && e.poste && e.club) {
        const actuel = etat.clubs[e.club];
        const u = utilitePoste(etat, e, actuel, e.poste.salaire, attendus, r) + INERTIE + (e.poste.finContrat - etat.saison > 1 ? 4 : 0);
        if (choix.u <= u + ECART_DEPART) choix = null;
      }
      for (const o of props) {
        if (choix?.o === o) continue;
        if (!refus.has(o.club.id)) refus.set(o.club.id, new Set());
        refus.get(o.club.id)!.add(e.id);
        stats.refus++;
        // refus d'un grand nom à un grand club : publié une fois par appel du carrousel d'intersaison
        if (phase === 'intersaison' && !annonces.has(e.id) && e.reputation >= 80 && o.club.reputation >= 80) {
          annonces.add(e.id);
          actuEntraineur(etat, 'entraineur', `${e.nomComplet} décline l'offre de ${o.club.nom}.`, [o.club.id], e);
        }
      }
      if (!choix) continue;
      const club = choix.o.club;
      if (e.statut === 'poste') {
        const ancien = quitterClub(etat, e, 'depart');
        if (ancien) annoncerMouvement(etat, e, ancien, `${e.nomComplet} quitte ${ancien.nom} pour ${club.nom}.`);
      }
      nommer(etat, e, club, { finContrat: etat.saison + r.entier(1, 3), salaire: choix.o.salaire });
      annoncerMouvement(etat, e, club, `${e.nomComplet} est le nouvel entraîneur de ${club.nom}.`);
    }
    vacants = clubsVacants(etat);
  }
}

// ───────────────────────── Crochets de la boucle de jeu ─────────────────────────

/**
 * Fin de saison, après le bilan du board et avant les montées et descentes (les championnats sont encore ceux
 * de la saison) : évolution des coachs, distinctions, licenciements de fin de saison, fins de contrat.
 */
export function finSaisonEntraineurs(etat: EtatJeu, relegues: ClubId[]): void {
  if (!etat.entraineurs) return;
  const attendus = rangsAttendus(etat);
  const rel = new Set(relegues);
  bilanEntraineursSaison(etat, rangsAttendus(etat, true), rel);
  distinctionsSaison(etat, attendus);
  licenciementsFinSaison(etat, rel);
  finsDeContrat(etat);
}

/**
 * Fin de saison, après les retraites des joueurs : retraites des coachs, reconversions des joueurs retraités,
 * nouvelles générations, Panthéon, compaction, puis première manche du carrousel d'intersaison.
 */
export function intersaisonEntraineurs(etat: EtatJeu, joueursRetraites: Joueur[]): void {
  if (!etat.entraineurs) return;
  retraitesEntraineurs(etat);
  reconversionsJoueurs(etat, joueursRetraites);
  nouvellesGenerations(etat);
  verifierPantheon(etat);
  compacterEntraineurs(etat);
  marcheEntraineurs(etat, 'intersaison');
}

/** 1er juillet, après la création des compétitions : un an de plus, carrousel, objectifs de la saison. */
export function nouvelleSaisonEntraineurs(etat: EtatJeu): void {
  if (!etat.entraineurs) return;
  vieillirEntraineurs(etat);
  marcheEntraineurs(etat, 'intersaison');
  fixerObjectifsIA(etat);
}

/** Boucle de jeu : marché hebdomadaire (lundi), licenciements (1er du mois), carrousel des 15 juin et 15 juillet. */
export function jourEntraineurs(etat: EtatJeu): void {
  if (!etat.entraineurs) return;
  const d = dateDe(etat.jour);
  if (d.jour === 1) licenciementsMensuels(etat);
  if (d.jour === 15 && (d.mois === 6 || d.mois === 7)) marcheEntraineurs(etat, 'intersaison');
  else if (d.jourSemaine === 1) marcheEntraineurs(etat, 'hebdo');
}
