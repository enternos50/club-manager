/**
 * Centre de formation : les jeunes (15-18 ans) restent dans l'académie du club (`club.academie`),
 * séparés de l'effectif professionnel, jusqu'à ce que le manager les promeuve, les libère ou les prête.
 *
 * Qualité réaliste : la plupart des jeunes sont faibles ou moyens pour le niveau du club, quelques-uns
 * corrects, un bon de temps en temps, un talent exceptionnel très rarement. Le potentiel n'est connu
 * que par une fourchette qui se resserre avec le temps passé à l'académie et la supervision.
 */
import { ajouterMessage } from '../boite';
import { contratInitial, genererNom, genererPostes, genererTraits, joueurVierge, lignAleatoire, nationaliteJeune, nouvelIdJoueur } from '../joueurs/generation';
import { calculerValeur } from '../marche/valeur';
import { EFFECTIF, PROGRESSION, ecartPotentielMoyen } from '../reglages';
import { borner, rng, type Rng } from '../rng';
import { actualite, nouvellesStats } from '../util';
import type { Club, EtatJeu, JeuneAcademie, Joueur, ManagerId } from '../types';
import { forceReference } from './compo';
import { programmeDe } from './entrainement';

export const TAILLE_MAX_ACADEMIE = 16;
/** répartition de base des classes : faible, moyen, correct, bon, exceptionnel */
export const REPARTITION_CLASSES = [0.35, 0.35, 0.25, 0.044, 0.006];
export const LIBELLE_CLASSES = ['faible', 'moyen', 'correct', 'bon', 'exceptionnel'];

export function academieDe(club: Club): JeuneAcademie[] {
  return (club.academie ??= []);
}

/** Tire la classe d'un jeune : les bons centres et les clubs réputés sortent un peu plus de bons profils. */
export function tirerClasse(r: Rng, formation: number, reputation: number): number {
  const f = borner(1 + 0.15 * (formation - 3) + 0.004 * (reputation - 50), 0.5, 1.6);
  const p = [...REPARTITION_CLASSES];
  p[3] *= f; p[4] *= f;
  p[0] = Math.max(0.05, p[0] - (p[3] - REPARTITION_CLASSES[3]) - (p[4] - REPARTITION_CLASSES[4]));
  return r.indicePondere(p);
}

/** Niveau de référence du club, pour juger un potentiel. */
export function niveauClub(etat: EtatJeu, club: Club): number {
  return forceReference(etat, club);
}

export function genererJeune(etat: EtatJeu, r: Rng, club: Club, id: string): JeuneAcademie {
  const classe = tirerClasse(r, club.installations.formation, club.reputation);
  const N = niveauClub(etat, club);
  let pot: number;
  switch (classe) {
    case 0: pot = N - 18 + r.normal(0, 3); break;
    case 1: pot = N - 10 + r.normal(0, 3); break;
    case 2: pot = N - 3 + r.normal(0, 2.5); break;
    case 3: pot = Math.max(N + 4, 68) + r.normal(0, 2); break;
    default: pot = Math.max(N + 10, 80) + r.reel(0, 6);
  }
  pot = borner(Math.round(pot), 45, 92);
  const age = r.indicePondere([0.2, 0.4, 0.4]) + 15;
  const ligne = lignAleatoire(r);
  const gap = Math.max(3, ecartPotentielMoyen(age) * (classe >= 3 ? 1 : 0.75) + r.normal(0, 2.5));
  const note = borner(Math.round(pot - gap), 32, pot - 2);
  const nationalite = nationaliteJeune(r, club.pays);
  const nom = genererNom(etat, nationalite, r);
  return {
    id, nom: nom.nom, nomComplet: nom.nomComplet, nationalite, age, ligne, postes: genererPostes(r, ligne),
    note, plafond: pot, classe, traits: genererTraits(r),
    connaissance: Math.min(90, 40 + 3 * club.installations.recrutement + r.entier(0, 8)),
    arrivee: etat.jour,
  };
}

/** Fourchette de potentiel vue par le manager : se resserre avec la connaissance du jeune. */
export function estimationJeune(etat: EtatJeu, y: JeuneAcademie): { min: number; max: number; connaissance: number } {
  const incertitude = 1 - y.connaissance / 100;
  const biais = borner(rng(etat.graine, 'biais-academie', y.id).normal(0, 4), -7.5, 7.5) * incertitude;
  const marge = 1.5 + 9 * incertitude;
  const centre = y.plafond + biais;
  const min = Math.max(Math.round(y.note), Math.round(centre - marge));
  const max = Math.max(min, Math.min(PROGRESSION.plafondMax, Math.round(centre + marge)));
  return { min, max, connaissance: y.connaissance };
}

export type AvisJeune = 'garder' | 'suivre' | 'limite';

/**
 * Avis simple sur un jeune, à partir de ce que le manager voit seulement : niveau actuel, fourchette estimée,
 * âge et niveau de l'équipe première. Le potentiel réel n'entre jamais dans le calcul.
 */
export function avisJeune(vu: { note: number; age: number; min: number; max: number }, niveau: number): AvisJeune {
  const centre = (vu.min + vu.max) / 2;
  if (vu.note >= niveau - 6 || centre >= niveau - 2) return 'garder';
  // à 19 ans il n'est plus temps d'attendre : il faut trancher
  if (vu.age >= 19) return centre >= niveau - 6 ? 'garder' : 'limite';
  return centre >= niveau - 9 && vu.max >= niveau - 3 ? 'suivre' : 'limite';
}

function managerDe(club: Club): ManagerId | null {
  return club.manager;
}

// ───────────────────────── Arrivées ─────────────────────────

function tailleArrivee(r: Rng, formation: number): number {
  return borner(Math.round(3.5 + 0.6 * (formation - 3) + r.normal(0, 0.8)), 2, 6);
}

/** Jugement honnête du directeur du centre sur la fournée, à partir de ce qu'il voit (les estimations). */
function messageArrivee(etat: EtatJeu, club: Club, nouveaux: JeuneAcademie[], saisonnier: boolean): void {
  const manager = managerDe(club);
  if (!manager || !nouveaux.length) return;
  const N = niveauClub(etat, club);
  const vus = nouveaux.map((y) => ({ y, e: estimationJeune(etat, y) })).map((x) => ({ ...x, centre: (x.e.min + x.e.max) / 2 })).sort((a, b) => b.centre - a.centre);
  const meilleur = vus[0];
  const liste = nouveaux.map((y) => `${y.nom} (${y.age} ans, ${y.ligne})`).join(', ');
  let avis: string;
  if (meilleur.centre >= N + 6) avis = `${meilleur.y.nom} nous a vraiment impressionnés : un profil rare, à suivre de très près. Pour les autres, rien d'extraordinaire.`;
  else if (meilleur.centre >= N) avis = `${meilleur.y.nom} se détache du lot et pourrait un jour viser l'équipe première. Le reste du groupe est dans la moyenne.`;
  else if (meilleur.centre >= N - 6) avis = `Quelques garçons corrects, ${meilleur.y.nom} en tête, mais rien d'exceptionnel cette année.`;
  else avis = `Une fournée modeste : rien d'exceptionnel cette année. Ils ont besoin de temps et de travail.`;
  ajouterMessage(etat, {
    manager, categorie: 'formation', expediteur: 'Directeur du centre de formation', lien: 'formation',
    sujet: saisonnier ? `Nouvelle promotion du centre (${nouveaux.length} jeunes)` : `Un jeune rejoint le centre de formation`,
    corps: `${saisonnier ? 'Voici la nouvelle fournée' : 'Un jeune talent nous a rejoints en cours de saison'} : ${liste}. ${avis} Il faudra du temps pour juger leur vrai potentiel.`,
  });
}

/** Arrivée de jeunes dans les académies des clubs humains (1er juillet : fournée ; 1er janvier : un jeune éventuel). */
export function arriveeJeunes(etat: EtatJeu, saisonnier: boolean, silencieux = false): void {
  for (const club of Object.values(etat.clubs)) {
    if (!club.manager) continue;
    const ac = academieDe(club);
    const r = rng(etat.graine, 'academie-arrivee', etat.saison, saisonnier ? 'ete' : 'hiver', club.id);
    let n: number;
    if (saisonnier) n = tailleArrivee(r, club.installations.formation);
    else n = r.chance(0.3 + 0.08 * club.installations.formation) ? 1 : 0;
    n = Math.min(n, TAILLE_MAX_ACADEMIE - ac.length);
    const nouveaux: JeuneAcademie[] = [];
    for (let i = 0; i < n; i++) nouveaux.push(genererJeune(etat, r, club, `ac-${club.id}-${etat.saison}${saisonnier ? 'e' : 'h'}-${i}`));
    ac.push(...nouveaux);
    etat.stats.jeunes += nouveaux.length;
    if (!silencieux) messageArrivee(etat, club, nouveaux, saisonnier);
  }
}

// ───────────────────────── Vie de l'académie ─────────────────────────

/** Chaque lundi : progression, connaissance. */
export function academieHebdo(etat: EtatJeu): void {
  const semaine = Math.floor(etat.jour / 7);
  for (const club of Object.values(etat.clubs)) {
    if (!club.academie?.length) continue;
    const prog = programmeDe(club);
    const fProg = prog === 'repos' ? 0.9 : prog === 'equilibre' ? 1 : 1.05;
    const fForm = 0.9 + 0.05 * club.installations.formation;
    for (const y of club.academie) {
      const r = rng(etat.graine, 'academie-prog', semaine, y.id);
      const k = PROGRESSION.k(y.age);
      if (y.plafond > y.note) {
        const gain = (k * (y.plafond - y.note) / 52) * fForm * fProg * y.traits.pro * (y.enPret ? 1.2 : 1) * r.reel(0.5, 1.5);
        y.note = Math.min(y.plafond, y.note + gain);
      }
      // le temps seul plafonne à 85 %, sans effacer ce que la supervision a appris
      y.connaissance = Math.max(y.connaissance, Math.min(85, y.connaissance + 0.8));
    }
  }
}

/** Utilisé par la supervision : la connaissance d'un jeune augmente nettement. */
export function superviserJeune(club: Club, y: JeuneAcademie): number {
  y.connaissance = Math.min(100, y.connaissance + 25 + 6 * club.installations.recrutement);
  return Math.round(y.connaissance);
}

/** Décision automatique (ordinateur, ou échéance dépassée) : promouvoir si le potentiel est utile au club. */
export function decisionAuto(etat: EtatJeu, club: Club, y: JeuneAcademie): 'promouvoir' | 'liberer' {
  return y.plafond >= niveauClub(etat, club) - 8 && club.effectif.length < EFFECTIF.max - 2 ? 'promouvoir' : 'liberer';
}

/** 1er juillet : les jeunes vieillissent, ceux de 19 ans doivent être promus ou libérés avant fin août. */
export function academieNouvelleSaison(etat: EtatJeu): void {
  for (const club of Object.values(etat.clubs)) {
    if (!club.academie?.length) continue;
    const aDecider: JeuneAcademie[] = [];
    for (const y of club.academie) {
      y.age += 1;
      y.enPret = false;
      if (y.age >= 19) { y.echeance = etat.jour + 60; aDecider.push(y); }
    }
    const manager = managerDe(club);
    if (manager && aDecider.length) {
      ajouterMessage(etat, {
        manager, categorie: 'formation', expediteur: 'Directeur du centre de formation', lien: 'formation',
        sujet: `${aDecider.length > 1 ? `${aDecider.length} jeunes arrivent` : 'Un jeune arrive'} au bout de leur formation`,
        corps: `${aDecider.map((y) => y.nom).join(', ')} ${aDecider.length > 1 ? 'ont' : 'a'} 19 ans : il faut les promouvoir en équipe première ou les libérer avant la fin août, sinon le club décidera seul.`,
      });
    }
  }
}

/** Chaque jour : décisions d'office après l'échéance (et pour les clubs sans manager humain). */
export function academieJour(etat: EtatJeu): void {
  for (const club of Object.values(etat.clubs)) {
    if (!club.academie?.length) continue;
    const signes: string[] = [], partis: string[] = [];
    for (const y of [...club.academie]) {
      if (y.echeance === undefined || y.echeance > etat.jour) continue;
      const d = decisionAuto(etat, club, y);
      if (d === 'promouvoir') {
        const j = promouvoirJeune(etat, club, y.id, true);
        if (typeof j !== 'string') signes.push(`${y.nom} (${Math.round(j.note)}) signe son premier contrat professionnel.`);
        else { retirer(club, y.id); partis.push(`${y.nom} quitte le club : ${j.toLowerCase().replace(/\.$/, '')}.`); }
      } else {
        retirer(club, y.id);
        partis.push(`${y.nom} n'est pas retenu et quitte le club.`);
      }
    }
    // un seul message récapitulatif : qui signe pro, qui part, qui reste
    const manager = managerDe(club);
    if (manager && signes.length + partis.length) {
      const restent = club.academie.length;
      ajouterMessage(etat, {
        manager, categorie: 'formation', expediteur: 'Directeur du centre de formation', lien: 'formation', cle: `academie-bilan:${etat.saison}`,
        sujet: 'Fin de formation : le devenir de nos jeunes',
        corps: [
          'Faute de décision de ta part avant la fin août, le club a tranché :',
          ...signes, ...partis,
          restent ? `${restent} jeune${restent > 1 ? 's restent' : ' reste'} au centre de formation.` : 'Plus aucun jeune au centre pour le moment.',
        ].join('\n'),
      });
    }
  }
}

function retirer(club: Club, id: string): void {
  club.academie = (club.academie ?? []).filter((y) => y.id !== id);
}

// ───────────────────────── Actions ─────────────────────────

/** Fait passer un jeune dans l'effectif professionnel. Renvoie le joueur créé, ou un message d'erreur. */
export function promouvoirJeune(etat: EtatJeu, club: Club, id: string, force = false): Joueur | string {
  const y = academieDe(club).find((x) => x.id === id);
  if (!y) return 'Jeune introuvable.';
  if (!force && y.enPret) return 'Ce jeune joue avec la réserve : rappelle-le avant de le promouvoir.';
  if (club.effectif.length >= EFFECTIF.max) return `Effectif complet (${EFFECTIF.max} joueurs) : libère un joueur avant.`;
  const j = joueurDepuisJeune(etat, club, y);
  club.effectif.push(j.id);
  actualite(etat, 'jeunes', `${club.nom} promeut ${j.nom} (${j.age} ans) du centre de formation.`, [club.id], club.manager);
  return j;
}

/**
 * Transforme un jeune en joueur professionnel du club (premier contrat de 3 saisons) et le retire de l'académie.
 * Le joueur n'est ajouté à aucun effectif : c'est à l'appelant de le placer (promotion ou prêt).
 */
export function joueurDepuisJeune(etat: EtatJeu, club: Club, y: JeuneAcademie): Joueur {
  const r = rng(etat.graine, 'academie-promotion', y.id);
  const j = joueurVierge(nouvelIdJoueur(etat), {
    age: y.age, ligne: y.ligne, note: y.note, plafond: y.plafond, nationalite: y.nationalite, clubId: club.id, jeune: true,
    nom: { nom: y.nom, nomComplet: y.nomComplet }, postes: y.postes,
  }, y.traits, etat.saison, etat.jour);
  j.biaisMarche = r.normal(0, 3);
  j.tempsJeu = 0.3;
  j.contrat = contratInitial(r, j, club, etat.saison, 3);
  j.valeur = calculerValeur(j, etat.saison);
  j.stats = nouvellesStats(etat.saison, club.id);
  j.connaissance[club.id] = Math.max(70, Math.round(y.connaissance));
  etat.joueurs[j.id] = j;
  retirer(club, y.id);
  return j;
}

export function libererJeune(club: Club, id: string): string | null {
  if (!academieDe(club).some((y) => y.id === id)) return 'Jeune introuvable.';
  retirer(club, id);
  return null;
}

/** « En réserve » jusqu'au 1er juillet : le jeune joue davantage (progression +20 %) mais ne peut pas être promu. */
export function preterJeune(club: Club, id: string, pret: boolean): string | null {
  const y = academieDe(club).find((x) => x.id === id);
  if (!y) return 'Jeune introuvable.';
  y.enPret = pret;
  return null;
}
