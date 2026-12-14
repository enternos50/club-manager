/**
 * Création d'une partie à partir des données réelles (data/base-2025-26.json) et des réglages.
 */
import { completerBallonDor } from './ballon-dor';
import { suivreClubsHumains } from './archive';
import { arriveeJeunes } from './club/academie';
import { fixerObjectifs, objectifPour, rangAttendu } from './club/board';
import { forceReference, meilleureFormation } from './club/compo';
import { initialiserFinances, primeParticipationEurope } from './club/finances';
import { clubsDuChampionnat, creerCompetitionsSaison } from './competitions/creation';
import { contratInitial, creerJoueurInvente, genererPlafond, genererTraits, joueurVierge, nationaliteJeune } from './joueurs/generation';
import { plancherOption } from './marche/gardes';
import { actionVente } from './marche/ia';
import { calculerValeur, facteurEconomique, mettreAJourValeurs } from './marche/valeur';
import { difficulte } from './reglages';
import { borner, rng } from './rng';
import { actualite, formaterMontant, joueursDuClub, nouvellesStats } from './util';
import type { Club, ClubCreeConfig, ConfigPartie, EtatJeu, Ligne, NiveauClubCree } from './types';
import { completerAvantReels, genererEntraineursInitiaux, migrerHumains, type EntraineurReel } from './entraineurs/generation';
import { fixerObjectifsIA } from './entraineurs/marche';
import { statsVides } from './entraineurs/constantes';

export interface DonneesBase {
  meta: { source: string; avertissement: string; saison: number };
  clubs: {
    id: string; nom: string; court: string; pays: string; competition: string | null;
    couleurs: [string, string]; stade: { nom: string; capacite: number }; reserve: boolean;
    manques: Record<Ligne, number>;
  }[];
  joueurs: { nom: string; nomComplet: string; nationalite: string; age: number; note: number; postes: string[]; ligne: Ligne; clubId: string | null }[];
  europe2025: Record<'LDC' | 'LE' | 'LC', string[]>;
}

export const VERSION_ETAT = 1;

const BONUS_LIGUE: Record<string, number> = { PL: 8, LIGA: 5, SA: 5, BL: 5, L1: 3 };

function niveauInstallation(x: number): number {
  return borner(Math.round(x), 1, 5);
}

export function configParDefaut(partiel: Partial<ConfigPartie> = {}): ConfigPartie {
  return {
    graine: 'club-manager', mode: 'solo', blessures: 'rares', licenciement: true, niveauClubCree: 'moyen', difficulte: 'moyen',
    managers: [], clubsCrees: [], ...partiel,
  };
}

/**
 * `reels` : contenu de data/entraineurs-2025-26.json (vrais entraîneurs) ; absent, tous les coachs sont inventés.
 */
export function creerPartie(base: DonneesBase, configPartielle: Partial<ConfigPartie> = {}, reels?: EntraineurReel[]): EtatJeu {
  const config = configParDefaut(configPartielle);
  const graine = String(config.graine);
  const saison = base.meta.saison;
  const etat: EtatJeu = {
    version: VERSION_ETAT, config, graine, jour: 0, saison, avertissement: base.meta.avertissement,
    joueurs: {}, clubs: {}, competitions: {}, matchs: {}, offres: [], offresEmploi: [], managers: {},
    actualites: [], boite: [], palmares: [], compteurs: { joueur: 0, offre: 0, match: 0 },
    stats: { blessures: 0, joursBlessure: 0, retraites: 0, jeunes: 0, transferts: 0, prets: 0, libres: 0, depuisSaison: saison },
    qualifiesEurope: base.europe2025, nomsParNationalite: {},
  };

  // Noms de famille par nationalité (pour les joueurs inventés).
  for (const j of base.joueurs) {
    const morceaux = j.nom.split(' ');
    const nom = morceaux.length > 1 && /^[A-ZÀ-Ý]\.$/.test(morceaux[0]) ? morceaux.slice(1).join(' ') : j.nom;
    if (nom.length < 3 || nom.length > 18) continue;
    (etat.nomsParNationalite[j.nationalite] ??= []).push(nom);
  }
  for (const k of Object.keys(etat.nomsParNationalite)) etat.nomsParNationalite[k] = [...new Set(etat.nomsParNationalite[k])];

  // Clubs.
  for (const c of base.clubs) {
    const club: Club = {
      id: c.id, nom: c.nom, court: c.court, pays: c.pays, ligue: c.competition, couleurs: c.couleurs,
      stade: { ...c.stade }, reserve: c.reserve, reputation: 50,
      installations: { stade: 1, formation: 1, medical: 1, recrutement: 1 },
      finances: { solde: 0, budgetSalarial: 0, revenusCommerciaux: 0, droitsTV: 0, parachute: 0, saison: { recettes: {}, depenses: {} } },
      effectif: [], tactique: { formation: '4-4-2', style: 'equilibre', entrainement: 'normal', titulaires: [], remplacants: [], auto: true },
      manager: null, cree: null, historique: [],
    };
    etat.clubs[c.id] = club;
  }

  // Joueurs réels.
  for (const b of base.joueurs) {
    etat.compteurs.joueur += 1;
    const id = `j${etat.compteurs.joueur}`;
    const r = rng(graine, 'joueur-reel', id);
    const j = joueurVierge(id, { age: b.age, ligne: b.ligne, note: b.note, plafond: genererPlafond(r, b.age, b.note), nationalite: b.nationalite, clubId: b.clubId, nom: { nom: b.nom, nomComplet: b.nomComplet }, postes: b.postes }, genererTraits(r), saison, 0);
    j.genere = false;
    j.biaisMarche = r.normal(0, 3);
    j.tempsJeu = 0.55;
    j.arrivee = -r.entier(0, 1500);
    etat.joueurs[id] = j;
    if (b.clubId) etat.clubs[b.clubId].effectif.push(id);
  }

  // Réputation (à partir de la force de l'effectif et du championnat), installations.
  for (const club of Object.values(etat.clubs)) {
    const force = forceReference(etat, club);
    club.reputation = borner(Math.round(20 + (force - 62) * 2.6 + (BONUS_LIGUE[club.ligue ?? ''] ?? 0)), 5, 99);
    const cap = club.stade.capacite;
    club.installations = {
      stade: niveauInstallation(cap < 12000 ? 1 : cap < 25000 ? 2 : cap < 40000 ? 3 : cap < 55000 ? 4 : 5),
      formation: niveauInstallation(club.reputation / 20 + 0.5),
      medical: niveauInstallation(club.reputation / 20 + 0.3),
      recrutement: niveauInstallation(club.reputation / 20),
    };
  }

  // Postes manquants : joueurs inventés au niveau du club.
  const base2 = base.clubs;
  for (const c of base2) {
    const club = etat.clubs[c.id];
    const r = rng(graine, 'manques', c.id);
    const niveau = forceReference(etat, club);
    for (const l of ['G', 'D', 'M', 'A'] as Ligne[]) {
      for (let i = 0; i < (c.manques[l] ?? 0); i++) {
        const note = Math.round(niveau - 6 + r.normal(0, 2));
        creerJoueurInvente(etat, r, { age: r.entier(19, 30), ligne: l, note, plafond: note + r.reel(0, 4), nationalite: nationaliteJeune(r, club.pays), clubId: club.id });
      }
    }
  }

  // Clubs créés par les joueurs humains.
  for (const cc of config.clubsCrees) remplacerParClubCree(etat, cc, config.niveauClubCree);

  // Valeurs, contrats.
  for (const j of Object.values(etat.joueurs)) {
    j.valeur = calculerValeur({ ...j, contrat: { salaire: 0, fin: saison + 3, clause: null, primeBut: 0 } }, saison);
    if (j.clubId && !j.contrat) j.contrat = contratInitial(rng(graine, 'contrat', j.id), j, etat.clubs[j.clubId], saison);
    if (!j.clubId) j.libreDepuis = 0;
  }
  mettreAJourValeurs(etat);

  // Finances équilibrées au départ, tactique de l'ordinateur.
  for (const club of Object.values(etat.clubs)) {
    const { rang, taille } = rangAttendu(etat, club);
    initialiserFinances(etat, club, rang, taille);
    if (club.cree) ajusterFinancesClubCree(club, config.niveauClubCree);
    club.tactique.formation = meilleureFormation(etat, club);
  }

  // Managers humains.
  for (const m of config.managers) {
    const clubCree = config.clubsCrees.find((c) => c.manager === m.id);
    const clubId = clubCree ? idClubCree(clubCree) : m.club ?? null;
    etat.managers[m.id] = {
      id: m.id, nom: m.nom, club: clubId, reputation: clubId ? Math.max(10, etat.clubs[clubId].reputation - 5) : 30,
      confiance: 60, objectif: null, licencie: false, historique: [],
    };
    if (clubId) {
      const club = etat.clubs[clubId];
      club.manager = m.id;
      // compo automatique par défaut ; choisir ses onze repasse en manuel
      for (const id of club.effectif) etat.joueurs[id].connaissance[clubId] = 70;
    }
  }

  creerCompetitionsSaison(etat, saison);
  for (const id of ['LDC', 'LE', 'LC'] as const) for (const c of etat.competitions[id].clubs) primeParticipationEurope(etat, id, c);
  // Difficulté : plus ou moins d'argent de départ (primes européennes comprises) pour les clubs humains.
  const argent = difficulte(etat).argent;
  if (argent !== 1) {
    for (const club of Object.values(etat.clubs)) {
      if (club.manager && club.finances.solde > 0) club.finances.solde = Math.round(club.finances.solde * argent / 1e5) * 1e5;
    }
  }
  // entraîneurs : humains, vrais coachs 2025-26, coachs inventés, vivier de libres
  genererEntraineursInitiaux(etat, reels);
  etat.pantheon = [];
  fixerObjectifs(etat);
  fixerObjectifsIA(etat);
  arriveeJeunes(etat, true, true);
  // Dès le 1er juillet, les clubs de l'ordinateur ont déjà mis leurs joueurs en trop sur le marché.
  for (const club of Object.values(etat.clubs)) if (!club.manager) actionVente(etat, club);
  actualite(etat, 'info', base.meta.avertissement);
  actualite(etat, 'saison', "La saison 2025-26 commence. Le mercato d'été est ouvert jusqu'au 31 août.");
  suivreClubsHumains(etat, false);
  return etat;
}

// ───────────────────────── Créer mon club ─────────────────────────

export function idClubCree(cc: ClubCreeConfig): string {
  return `cree-${cc.manager}`;
}

const NIVEAUX: Record<NiveauClubCree, number> = { faible: 66, moyen: 72, fort: 80 };

/**
 * Modèle d'effectif identique pour tous les clubs créés : 24 places (ligne, écart à la note de
 * référence, âge, marge de potentiel). Seuls les noms et visages changent.
 */
const MODELE: [Ligne, number, number, number][] = [
  ['G', 1, 28, 1], ['D', 3, 27, 1], ['D', 2, 25, 3], ['D', 1, 29, 0], ['D', 0, 23, 5],
  ['M', 3, 26, 2], ['M', 2, 24, 4], ['M', 0, 30, 0], ['M', -1, 22, 6], ['A', 2, 27, 2], ['A', 0, 24, 4],
  ['G', -5, 31, 0], ['G', -12, 19, 12], ['D', -4, 30, 0], ['D', -5, 21, 9], ['D', -7, 19, 13], ['D', -6, 26, 1],
  ['M', -4, 28, 1], ['M', -5, 20, 10], ['M', -8, 18, 15], ['M', -6, 25, 2], ['A', -4, 29, 0], ['A', -6, 20, 11], ['A', -10, 17, 18],
];

function remplacerParClubCree(etat: EtatJeu, cc: ClubCreeConfig, niveau: NiveauClubCree): void {
  const ancien = etat.clubs[cc.remplace];
  if (!ancien) throw new Error(`Club à remplacer inconnu : ${cc.remplace}`);
  const id = idClubCree(cc);
  // Les joueurs du club remplacé deviennent libres.
  for (const jid of ancien.effectif) {
    const j = etat.joueurs[jid];
    j.clubId = null; j.contrat = null; j.libreDepuis = 0;
  }
  const club: Club = {
    ...ancien, id, nom: cc.nom, court: cc.court, couleurs: cc.couleurs, stade: { ...cc.stade },
    effectif: [], reserve: false, historique: [],
    cree: { ville: cc.ville, logo: cc.logo, maillots: cc.maillots },
    tactique: { ...ancien.tactique, titulaires: [], remplacants: [] },
  };
  delete etat.clubs[ancien.id];
  etat.clubs[id] = club;
  for (const comp of ['LDC', 'LE', 'LC'] as const) etat.qualifiesEurope[comp] = etat.qualifiesEurope[comp].filter((c) => c !== ancien.id);
  const ref = NIVEAUX[niveau];
  const ecartMoyen = MODELE.slice(0, 11).reduce((s, x) => s + x[1], 0) / 11;
  MODELE.forEach(([ligne, ecart, age, marge], i) => {
    // Notes identiques pour tous ; noms tirés selon le manager.
    const note = Math.round(ref + ecart - ecartMoyen);
    const r = rng(etat.graine, 'club-cree', cc.manager, i);
    const j = creerJoueurInvente(etat, r, { age, ligne, note, plafond: note + marge, nationalite: nationaliteJeune(r, club.pays), clubId: id, jeune: age <= 19 });
    // Traits et contrat identiques pour l'équité.
    const rEquite = rng(etat.graine, 'club-cree-equite', i);
    j.traits = genererTraits(rEquite);
    j.traits.pro = borner(j.traits.pro, 0.9, 1.15);
    j.biaisMarche = 0;
    j.valeur = calculerValeur(j, etat.saison);
    j.contrat = { salaire: Math.round(1.1e6 * Math.exp((note - 80) / 7) * facteurEconomique(club).salaire / 1000) * 1000, fin: etat.saison + 1 + (i % 3), clause: null, primeBut: 0 };
    j.stats = nouvellesStats(etat.saison, id);
  });
  club.reputation = borner(Math.round(20 + (ref - 62) * 2.6), 10, 80);
  club.installations = { stade: 2, formation: 2, medical: 2, recrutement: 2 };
}

function ajusterFinancesClubCree(club: Club, niveau: NiveauClubCree): void {
  const f = facteurEconomique(club).salaire;
  const solde = { faible: 15e6, moyen: 40e6, fort: 120e6 }[niveau] * Math.max(0.5, f);
  club.finances.solde = Math.round(solde / 1e5) * 1e5;
}

export function clubsDisponibles(etat: EtatJeu, ligue: string): Club[] {
  return clubsDuChampionnat(etat, ligue).map((id) => etat.clubs[id]);
}

export { joueursDuClub, objectifPour };

/**
 * Mise à niveau d'une partie sauvegardée avec une version plus ancienne du jeu.
 * Parties d'avant la mise en vente initiale : si aucun club de l'ordinateur n'a de joueur sur le marché, on le remplit.
 */
/** Prêts signés avant le prix plancher : une option d'achat bradée est relevée à ce plancher (une seule fois). */
function reviserOptionsBradees(etat: EtatJeu): void {
  for (const j of Object.values(etat.joueurs)) {
    const pret = j.pret;
    if (!pret || pret.optionRevue || pret.optionAchat === null) continue;
    pret.optionRevue = true;
    const accueil = j.clubId ? etat.clubs[j.clubId] : null;
    if (!accueil?.manager || etat.clubs[pret.clubPreteur]?.manager || pret.optionAchat >= plancherOption(j)) continue;
    pret.optionAchat = plancherOption(j);
    // il faudra la relever en connaissance du nouveau prix
    delete pret.optionLevee;
    actualite(etat, 'transfert', `${etat.clubs[pret.clubPreteur].nom} a revu l'option d'achat de ${j.nom} : ${formaterMontant(pret.optionAchat)}.`, [accueil.id], accueil.manager);
  }
}

export function mettreAJourPartie(etat: EtatJeu, reels?: EntraineurReel[]): void {
  etat.boite ??= [];
  reviserOptionsBradees(etat);
  // entraîneurs (parties d'avant leur ajout) : générés comme au début d'une partie, humains repris de leur historique
  if (!etat.entraineurs) {
    genererEntraineursInitiaux(etat, reels);
    migrerHumains(etat);
    etat.pantheon = [];
    fixerObjectifsIA(etat);
  } else {
    // carrière d'avant 2025 des vrais entraîneurs, si le fichier la fournit maintenant (idempotent)
    completerAvantReels(etat, reels);
  }
  etat.pantheon ??= [];
  etat.compteurs.entraineur ??= 0;
  etat.stats.entraineurs ??= statsVides();
  etat.scouting ??= {};
  etat.presse ??= {};
  etat.archives ??= [];
  completerBallonDor(etat);
  // anciennes parties : le suivi commence en cours de saison (arrivées et départs incomplets)
  suivreClubsHumains(etat, true);
  for (const c of Object.values(etat.clubs)) {
    c.entraineur ??= null;
    c.academie ??= [];
    c.tactique.programme ??= 'equilibre';
    c.tactique.bonusTactique ??= 0;
  }
  const ia = Object.values(etat.clubs).filter((c) => !c.manager);
  const marcheVide = !ia.some((c) => c.effectif.some((id) => etat.joueurs[id]?.enVente || etat.joueurs[id]?.enPret));
  if (marcheVide) for (const club of ia) actionVente(etat, club);
}
