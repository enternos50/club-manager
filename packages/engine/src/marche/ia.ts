/**
 * Comportement des clubs gérés par l'ordinateur sur le marché : achats, ventes, prêts,
 * prolongations, réponses aux contre-propositions, offres pour les joueurs des humains.
 */
import { forceReference } from '../club/compo';
import { masseSalariale } from '../club/finances';
import { mercatoOuvert } from '../dates';
import { dureeContrat, creerJoueurInvente, nationaliteJeune } from '../joueurs/generation';
import { EFFECTIF } from '../reglages';
import { borner, rng, type Rng } from '../rng';
import { actualite, arrondiMarche, changerClubStats, estHumain, joueursDuClub } from '../util';
import { blocageLevee } from './gardes';
import { prixDemande, rangDansEffectif, reputationAttendue, salaireDemande, utiliteOffre } from './negociation';
import { budgetDisponible, conclure, deposerOffre, libererJoueur, offreActive, passerAuJoueur, proprietaire, vientDeLeVendre } from './offres';
import { noteValeur, plafondPercu, salaireMarche } from './valeur';
import type { Club, EtatJeu, Joueur, Ligne } from '../types';

const CIBLES: Record<Ligne, number> = { G: 2, D: 7, M: 7, A: 4 };
/** titulaires habituels par ligne (formation type) */
const TITULAIRES: Record<Ligne, number> = { G: 1, D: 4, M: 4, A: 2 };

type Index = Record<Ligne, Joueur[]>;

function construireIndex(etat: EtatJeu): Index {
  const idx: Index = { G: [], D: [], M: [], A: [] };
  for (const j of Object.values(etat.joueurs)) {
    if (j.pret || j.refusNegociationJusqua > etat.jour) continue;
    if (j.clubId && estHumain(etat, j.clubId) && !j.enVente && !j.enPret) continue;
    idx[j.ligne].push(j);
  }
  return idx;
}

function niveaux(etat: EtatJeu): Record<string, number> {
  const res: Record<string, number> = {};
  for (const c of Object.values(etat.clubs)) res[c.id] = forceReference(etat, c);
  return res;
}

function margeSalaire(etat: EtatJeu, club: Club): number {
  return club.finances.budgetSalarial - masseSalariale(etat, club) + 0.05 * club.finances.budgetSalarial;
}

/** L'agent est sondé avant toute offre : inutile de démarcher un joueur qui n'envisage pas de venir. */
function ouvertAUnDepart(etat: EtatJeu, j: Joueur, club: Club, seuil: number, type: 'transfert' | 'pret' = 'transfert'): boolean {
  return utiliteOffre(etat, { joueur: j.id, acheteur: club.id, type, salaire: salaireDemande(etat, j, club), duree: 3, tempsDeJeu: 'rotation' }) >= seuil;
}

/** Un club de l'ordinateur cherche à renforcer le poste le plus faible. */
function actionAchat(etat: EtatJeu, club: Club, idx: Index, niv: Record<string, number>, r: Rng, libresSeulement: boolean): void {
  const niveau = niv[club.id];
  const joueurs = joueursDuClub(etat, club.id);
  if (joueurs.length >= EFFECTIF.max - 1) return;
  const compte = (l: Ligne) => joueurs.filter((j) => j.ligne === l && j.note >= niveau - 7).length;
  const lignes: Ligne[] = ['G', 'D', 'M', 'A'];
  let ligne = lignes.sort((a, b) => (CIBLES[b] - compte(b)) - (CIBLES[a] - compte(a)))[0];
  // le moins bon titulaire de la ligne : une recrue doit pouvoir le concurrencer (sinon elle ne change rien à l'équipe)
  const pireTitulaire = (l: Ligne) => joueurs.filter((j) => j.ligne === l).map((j) => j.note).sort((a, b) => b - a)[TITULAIRES[l] - 1] ?? niveau - 8;
  let seuil = Math.max(niveau - 5, pireTitulaire(ligne) - 3);
  if (CIBLES[ligne] - compte(ligne) <= 0) {
    if (!r.chance(0.35)) return;
    // amélioration : la ligne dont le pire titulaire est le plus faible
    ligne = r.choisir(['D', 'M', 'A'] as Ligne[]);
    seuil = Math.max(niveau - 5, pireTitulaire(ligne) + 2);
  }
  const budget = libresSeulement ? 0 : budgetDisponible(etat, club);
  const marge = margeSalaire(etat, club);
  const candidats: { j: Joueur; score: number; prix: number }[] = [];
  const pool = idx[ligne];
  for (let essai = 0; essai < 90 && pool.length; essai++) {
    const j = pool[Math.floor(r.suivant() * pool.length)];
    if (j.clubId === club.id || vientDeLeVendre(etat, club.id, j) || j.note < seuil || j.note > niveau + 6) continue;
    if (libresSeulement && j.clubId) continue;
    if (j.age > (j.clubId ? 31 : 33)) continue;
    if (club.reputation < reputationAttendue(j) - 25) continue;
    const vendeur = j.clubId ? etat.clubs[j.clubId] : null;
    const prix = vendeur ? (estHumain(etat, vendeur.id) ? (j.prixVente ?? j.valeur) : prixDemande(etat, j, vendeur, club)) : 0;
    if (prix > budget) continue;
    const salaire = salaireDemande(etat, j, club);
    if (salaire > marge) continue;
    if (etat.offres.some((o) => o.joueur === j.id && o.acheteur === club.id && offreActive(o))) continue;
    if (!ouvertAUnDepart(etat, j, club, -0.25)) continue;
    const score = j.note + (j.age <= 23 ? 0.35 * (plafondPercu(j) - j.note) : 0) - 4 * (budget > 0 ? prix / budget : 0) + (j.enVente ? 2 : 0) + (!j.clubId ? 1.5 : 0) - (j.age >= 30 ? 2 : 0)
      + (j.note > pireTitulaire(ligne) ? 3 : 0);
    candidats.push({ j, score, prix });
  }
  if (!candidats.length) return;
  const { j, prix } = candidats.sort((a, b) => b.score - a.score)[0];
  deposerOffre(etat, club.id, {
    joueur: j.id, type: j.clubId ? 'transfert' : 'libre', montant: arrondiMarche(prix * r.reel(0.85, 1.0)),
    salaire: arrondiMarche(salaireDemande(etat, j, club) * r.reel(0.95, 1.12)), duree: dureeContrat(r, j.age),
    tempsDeJeu: 'rotation',
  });
}

/** Petits clubs : prendre en prêt un jeune d'un grand club. */
function actionPret(etat: EtatJeu, club: Club, idx: Index, niv: Record<string, number>, r: Rng): void {
  const niveau = niv[club.id];
  if (joueursDuClub(etat, club.id).length >= EFFECTIF.cibleIA + 1) return;
  const ligne = r.choisir(['D', 'M', 'A'] as Ligne[]);
  for (let essai = 0; essai < 60; essai++) {
    const j = r.choisir(idx[ligne]);
    if (!j?.clubId || j.clubId === club.id || j.age > 22) continue;
    const proprio = etat.clubs[j.clubId];
    if (proprio.reputation < club.reputation + 8 || j.note < niveau - 8 || j.note > niveau + 4) continue;
    if (!j.enPret && rangDansEffectif(etat, j, proprio) <= 14) continue;
    if (!ouvertAUnDepart(etat, j, club, 0, 'pret')) continue;
    deposerOffre(etat, club.id, {
      joueur: j.id, type: 'pret', montant: 0, salaire: j.contrat?.salaire ?? 0, duree: 1, tempsDeJeu: 'titulaire',
      pret: { partSalaire: r.choisir([0.5, 0.75, 1]), optionAchat: r.chance(0.3) ? arrondiMarche(j.valeur * 1.2) : null, obligationAchat: false },
    });
    return;
  }
}

/** Mise en vente / au prêt des joueurs en trop. */
export function actionVente(etat: EtatJeu, club: Club): void {
  const joueurs = joueursDuClub(etat, club.id).sort((a, b) => b.note - a.note);
  joueurs.forEach((j, i) => {
    if (j.pret) return;
    if (i >= 22 || (j.age >= 31 && i >= 15)) j.enVente = true;
    if (j.age <= 21 && i >= 16) j.enPret = true;
  });
}

/** Réponses des acheteurs gérés par l'ordinateur aux contre-propositions. */
function reponsesAcheteursIA(etat: EtatJeu): void {
  for (const o of etat.offres) {
    if (!offreActive(o) || estHumain(etat, o.acheteur)) continue;
    const club = etat.clubs[o.acheteur];
    const j = etat.joueurs[o.joueur];
    if (o.statut === 'contre_club') {
      const ok = o.type === 'pret'
        ? margeSalaire(etat, club) >= (j.contrat?.salaire ?? 0)
        : o.contreMontant! <= budgetDisponible(etat, club) + o.montant && o.contreMontant! <= j.valeur * 2.2;
      if (ok) { if (o.type !== 'pret') o.montant = o.contreMontant!; passerAuJoueur(etat, o, 1); }
      else o.statut = 'retiree';
    } else if (o.statut === 'contre_joueur') {
      const ok = o.contreSalaire! <= salaireMarche(j, club) * 1.5 && o.contreSalaire! - o.salaire <= margeSalaire(etat, club);
      if (ok) { o.salaire = o.contreSalaire!; conclure(etat, o); } else o.statut = 'retiree';
    }
  }
}

/** Intérêt que suscite un joueur : environ 0,2 (vieux, faible, remplaçant) à 1,6 (star ou future pépite). */
export function attrait(j: Joueur): number {
  let a = borner(1 + (noteValeur(j) - 74) * 0.06, 0.35, 1.5);
  if (j.age <= 21 && plafondPercu(j) >= 80) a = Math.min(1.6, a * 1.2);
  if (j.age >= 34) a *= 0.4;
  else if (j.age >= 31) a *= 0.65;
  if (j.moisBanc >= 3) a *= 0.6;
  return a;
}

/** Offres de l'ordinateur pour les joueurs des clubs humains (mis en vente ou convoités). */
function offresPourHumains(etat: EtatJeu, niv: Record<string, number>, r: Rng): void {
  const clubsIA = Object.values(etat.clubs).filter((c) => !c.manager && c.ligue);
  for (const club of Object.values(etat.clubs).filter((c) => c.manager)) {
    for (const j of joueursDuClub(etat, club.id)) {
      if (j.pret) continue;
      // Une recrue de moins d'un an n'est pas démarchée, sauf si son club la propose.
      const propose = j.enVente || j.enPret;
      const convoite = noteValeur(j) >= 72 && etat.jour - j.arrivee >= 365;
      if (!propose && !convoite) continue;
      const a = attrait(j);
      // Une première offre peut attirer la concurrence : 3 clubs au plus en même temps.
      const enCours = etat.offres.filter((o) => o.joueur === j.id && offreActive(o)).length;
      if (enCours >= 3) continue;
      const p = enCours ? (propose ? 0.06 : 0.025) * a * a : propose ? 0.045 * a : 0.0018 * a * a;
      if (!r.chance(p)) continue;
      const prix = j.enVente ? (j.prixVente ?? j.valeur) : j.valeur * r.reel(1.1, 1.5);
      // Les clubs visés vont de ceux un peu plus faibles à ceux que le potentiel du joueur intéresse.
      const acheteurs = clubsIA.filter((c) => !vientDeLeVendre(etat, c.id, j)
        && (j.enPret && !j.enVente ? Math.abs(niv[c.id] - j.note) <= 4 && c.reputation < club.reputation && ouvertAUnDepart(etat, j, c, 0, 'pret')
          : j.enPret ? Math.abs(niv[c.id] - j.note) <= 4 && c.reputation < club.reputation
          : niv[c.id] >= j.note - 8 && niv[c.id] <= noteValeur(j) + 6 && budgetDisponible(etat, c) >= prix * 0.55 && ouvertAUnDepart(etat, j, c, -0.45)));
      if (!acheteurs.length) continue;
      const acheteur = r.choisir(acheteurs);
      if (j.enPret && !j.enVente) {
        deposerOffre(etat, acheteur.id, { joueur: j.id, type: 'pret', montant: 0, salaire: j.contrat?.salaire ?? 0, duree: 1, tempsDeJeu: 'titulaire', pret: { partSalaire: r.choisir([0.5, 0.75, 1]), optionAchat: r.chance(0.4) ? arrondiMarche(j.valeur * 1.25) : null, obligationAchat: false } });
      } else {
        deposerOffre(etat, acheteur.id, { joueur: j.id, type: 'transfert', montant: arrondiMarche(Math.min(prix * r.reel(0.75, 1.0), budgetDisponible(etat, acheteur))), salaire: arrondiMarche(salaireDemande(etat, j, acheteur) * r.reel(1, 1.15)), duree: dureeContrat(r, j.age), tempsDeJeu: 'titulaire' });
      }
    }
  }
}

/** Activité quotidienne du marché pour les clubs gérés par l'ordinateur. */
export function mercatoIAJour(etat: EtatJeu): void {
  const fenetre = mercatoOuvert(etat.jour);
  reponsesAcheteursIA(etat);
  if (!fenetre) return;
  const r = rng(etat.graine, 'ia', etat.jour);
  const idx = construireIndex(etat);
  const niv = niveaux(etat);
  const p = fenetre === 'ete' ? 0.14 : 0.08;
  for (const club of Object.values(etat.clubs)) {
    if (club.manager) continue;
    const rc = rng(etat.graine, 'ia', etat.jour, club.id);
    if (rc.chance(0.04)) actionVente(etat, club);
    if (rc.chance(p)) actionAchat(etat, club, idx, niv, rc, false);
    if (club.reputation < 65 && rc.chance(p * 0.5)) actionPret(etat, club, idx, niv, rc);
  }
  offresPourHumains(etat, niv, r);
}

/** Hors mercato : les clubs peuvent signer des joueurs libres pour combler un manque. */
export function joueursLibresIAHebdo(etat: EtatJeu): void {
  if (mercatoOuvert(etat.jour)) return;
  const idx = construireIndex(etat);
  const niv = niveaux(etat);
  for (const club of Object.values(etat.clubs)) {
    if (club.manager) continue;
    const rc = rng(etat.graine, 'ia-libre', etat.jour, club.id);
    if (rc.chance(0.15)) actionAchat(etat, club, idx, niv, rc, true);
  }
}

/** Garantit un minimum de joueurs par ligne (signature immédiate d'un joueur libre ou d'un jeune). */
export function garantirEffectifs(etat: EtatJeu): void {
  const libres = Object.values(etat.joueurs).filter((j) => !j.clubId);
  for (const club of Object.values(etat.clubs)) {
    if (club.manager) continue;
    const joueurs = joueursDuClub(etat, club.id);
    const parLigne = (l: Ligne) => joueurs.filter((j) => j.ligne === l).length;
    const besoins = (['G', 'D', 'M', 'A'] as Ligne[]).map((l) => ({ l, manque: Math.max(0, EFFECTIF.minParLigne[l] - parLigne(l)) }));
    // Au moins 18 joueurs au total : le surplus va aux lignes les moins fournies (hors gardiens).
    let total = joueurs.length + besoins.reduce((s, b) => s + b.manque, 0);
    while (total < 18) {
      const b = besoins.filter((x) => x.l !== 'G').sort((x, y) => (parLigne(x.l) + x.manque) / EFFECTIF.minParLigne[x.l] - (parLigne(y.l) + y.manque) / EFFECTIF.minParLigne[y.l])[0];
      b.manque++; total++;
    }
    for (const { l, manque: m } of besoins) {
      let manque = m;
      while (manque > 0) {
        const r = rng(etat.graine, 'urgence', etat.jour, club.id, l, manque);
        const niveau = forceReference(etat, club);
        const libre = libres.filter((j) => !j.clubId && j.ligne === l && j.note <= niveau + 2).sort((a, b) => b.note - a.note)[0];
        if (libre) {
          libre.contrat = { salaire: salaireMarche(libre, club), fin: etat.saison + 1, clause: null, primeBut: 0 };
          changerClubStats(etat, libre, club.id);
          libre.clubId = null;
          club.effectif.push(libre.id);
          libre.clubId = club.id; libre.libreDepuis = null; libre.arrivee = etat.jour;
        } else {
          const note = Math.max(45, Math.round(niveau - 8 + r.normal(0, 2)));
          creerJoueurInvente(etat, r, { age: r.entier(20, 29), ligne: l, note, plafond: note + r.reel(0, 3), nationalite: nationaliteJeune(r, club.pays), clubId: club.id });
        }
        manque--;
      }
    }
  }
}

/** Prolongations automatiques des clubs gérés par l'ordinateur. */
export function prolongationsIA(etat: EtatJeu): void {
  for (const club of Object.values(etat.clubs)) {
    if (club.manager) continue;
    const joueurs = joueursDuClub(etat, club.id).sort((a, b) => b.note - a.note);
    joueurs.forEach((j, rang) => {
      if (!j.contrat || j.pret || j.contrat.fin > etat.saison) return;
      const r = rng(etat.graine, 'prolong-ia', etat.saison, etat.jour, j.id);
      const garde = (rang < 11 && j.age <= 32 && r.chance(0.9)) || (rang < 18 && j.age <= 32 && r.chance(0.7)) || (rang < 22 && j.age <= 24 && r.chance(0.6)) || (j.age > 32 && rang < 14 && r.chance(0.35));
      if (!garde) return;
      j.contrat = { ...j.contrat, salaire: arrondiMarche(Math.max(j.contrat.salaire, salaireMarche(j, club)) * r.reel(1, 1.15)), fin: etat.saison + dureeContrat(r, j.age) };
    });
  }
}

/** Les clubs de l'ordinateur trop fournis libèrent des joueurs. */
export function allegerEffectifsIA(etat: EtatJeu): void {
  for (const club of Object.values(etat.clubs)) {
    if (club.manager) continue;
    const joueurs = joueursDuClub(etat, club.id).filter((j) => !j.pret);
    if (joueurs.length <= EFFECTIF.max) continue;
    const tri = joueurs.sort((a, b) => (a.valeur + (a.age <= 20 ? 5e6 : 0)) - (b.valeur + (b.age <= 20 ? 5e6 : 0)));
    for (const j of tri.slice(0, joueurs.length - (EFFECTIF.max - 2))) {
      const parLigne = joueursDuClub(etat, club.id).filter((x) => x.ligne === j.ligne).length;
      if (parLigne <= EFFECTIF.minParLigne[j.ligne]) continue;
      libererJoueur(etat, club, j);
    }
  }
}

/** Les joueurs libres depuis longtemps quittent les championnats simulés. */
export function nettoyerLibres(etat: EtatJeu): void {
  for (const j of Object.values(etat.joueurs)) {
    if (j.clubId || j.libreDepuis === null) continue;
    const duree = etat.jour - j.libreDepuis;
    if ((duree > 120 && (j.note < 62 || j.age >= 32)) || duree > 400) {
      if (etat.offres.some((o) => o.joueur === j.id && offreActive(o))) continue;
      delete etat.joueurs[j.id];
      etat.stats.retraites++;
    }
  }
}

/** Décision de l'ordinateur sur une option d'achat en fin de prêt. */
export function decisionOptionAchat(etat: EtatJeu, j: Joueur, accueil: Club): boolean {
  if (accueil.manager) {
    if (!j.pret?.optionLevee) return false;
    const blocage = blocageLevee(etat, j);
    if (blocage) actualite(etat, 'transfert', `Option de ${j.nom} non levée. ${blocage}`, [accueil.id], accueil.manager);
    return !blocage;
  }
  const niveau = forceReference(etat, accueil);
  return j.note >= niveau - 3 && accueil.finances.solde >= (j.pret?.optionAchat ?? Infinity) * 1.2;
}

export { proprietaire };
