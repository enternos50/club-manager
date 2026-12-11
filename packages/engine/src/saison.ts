/**
 * Déroulement de la saison : après chaque match, barrages, fin de saison, nouvelle saison.
 */
import { cloreArchive, creerArchive, suivreClubsHumains } from './archive';
import { bilanSaison, confianceApresMatch, fixerObjectifs, rangAttendu } from './club/board';
import { meilleureFormation } from './club/compo';
import { annoncerRetoursPretsJeunes } from './club/pret-jeunes';
import { droitsTV, primeParticipationEurope, primeTourEurope, primeVainqueurEurope, primesEuropeMatch, recettesMatch, revenusAnnuelsEstimes } from './club/finances';
import { datesBarrage } from './competitions/calendrier';
import { avancerCoupe, creerConfrontation, majClassement, nouveauTour, nouvelleCompetition, rangDans, trierClassement } from './competitions/competition';
import { CHAMPIONNATS, COUPES_NATIONALES, creerCompetitionsSaison, finPhaseEurope, hoteCoupe, tirageEurope } from './competitions/creation';
import { jourDe, libelleSaison } from './dates';
import { retraites } from './joueurs/cycle';
import { decisionOptionAchat, garantirEffectifs, prolongationsIA } from './marche/ia';
import { finDesContrats, finDesPrets } from './marche/offres';
import { facteurEconomique, mettreAJourValeurs } from './marche/valeur';
import { borner, rng } from './rng';
import { difficulteClub } from './reglages';
import { actualite, enregistrerMouvement, nouvellesStats } from './util';
import { crediterTitre, enregistrerMatchEntraineurs, mentionEntraineur } from './entraineurs/carriere';
import { finSaisonEntraineurs, intersaisonEntraineurs, nouvelleSaisonEntraineurs } from './entraineurs/marche';
import type { ClubId, Competition, EtatJeu, Match, TourCoupe } from './types';

const D1 = ['L1', 'PL', 'LIGA', 'SA', 'BL'];

export function apresMatch(etat: EtatJeu, m: Match): void {
  const comp = etat.competitions[m.comp];
  recettesMatch(etat, m);
  confianceApresMatch(etat, m);
  enregistrerMatchEntraineurs(etat, m);
  if (!comp) return;
  if (comp.type === 'championnat') { majClassement(comp, m); return; }
  if (comp.type === 'europe' && comp.tourActuel === -1) {
    majClassement(comp, m);
    primesEuropeMatch(etat, m);
    if (comp.matchs.every((id) => etat.matchs[id].joue)) {
      finPhaseEurope(etat, comp);
      actualite(etat, 'europe', `${comp.nom} : fin de la phase de ligue. ${etat.clubs[comp.classement[0].club].nom} termine en tête.`, comp.classement.slice(0, 8).map((l) => l.club));
    }
    return;
  }
  progressionCoupe(etat, comp);
}

function progressionCoupe(etat: EtatJeu, comp: Competition): void {
  const tourAvant = comp.tours[comp.tourActuel];
  const hote = comp.type === 'coupe' ? hoteCoupe(etat, rng(etat.graine, 'hote', comp.id, comp.saison, comp.tourActuel)) : undefined;
  const special = comp.type === 'europe' ? tirageEurope(etat, comp)
    : comp.id.startsWith('PO-') ? (tour: TourCoupe) => apparierPlayoff(etat, comp, tour) : undefined;
  const vainqueurs = avancerCoupe(etat, comp, hote, special);
  if (!vainqueurs.length) return;
  if (comp.type === 'europe') {
    const suivant = comp.tours[comp.tourActuel];
    if (!comp.termine && suivant) for (const c of vainqueurs) primeTourEurope(etat, comp.id, suivant.nom, c);
    if (comp.termine) primeVainqueurEurope(etat, comp.id as 'LDC' | 'LE' | 'LC', comp.vainqueur!);
  }
  if (comp.termine && comp.vainqueur) {
    const finale = tourAvant.confrontations[0];
    const perdant = finale.a === comp.vainqueur ? finale.b : finale.a;
    if (comp.type === 'coupe') {
      enregistrerMouvement(etat, etat.clubs[comp.vainqueur], 'recettes', 'primes', 4e6 * Math.max(0.3, facteurEconomique(etat.clubs[comp.vainqueur]).prime));
    }
    if (comp.type !== 'barrage') {
      const coach = comp.id === 'LDC' ? mentionEntraineur(etat, comp.vainqueur) : '';
      actualite(etat, 'trophee', `${etat.clubs[comp.vainqueur].nom} remporte la ${comp.nom} ${libelleSaison(comp.saison)} face à ${etat.clubs[perdant].nom} !${coach}`, [comp.vainqueur, perdant]);
      etat.palmares.push({ saison: comp.saison, comp: comp.id, nom: comp.nom, vainqueur: comp.vainqueur, finaliste: perdant });
      crediterTitre(etat, etat.palmares[etat.palmares.length - 1]);
    }
  }
}

/**
 * Barrages de fin de saison, au format réel de chaque pays (les deuxièmes divisions finissent le 23 mai) :
 * - France : 4e – 5e de Ligue 2 (match sec chez le 4e), le vainqueur chez le 3e, puis barrage aller-retour contre le 16e de Ligue 1 ;
 * - Allemagne : 16e de Bundesliga contre 3e de 2. Bundesliga, aller-retour ;
 * - Angleterre : 3e à 6e de Championship, demi-finales aller-retour, finale sur terrain neutre ;
 * - Espagne : 3e à 6e de LaLiga 2, demi-finales et finale aller-retour ;
 * - Italie : 5e – 8e et 6e – 7e de Serie B (match sec), puis 3e et 4e entrent en demi-finales, demies et finale aller-retour ;
 *   pas de barrages si le 3e a 15 points d'avance sur le 4e (il monte directement).
 * Le meilleur classé reçoit (au retour, en aller-retour). Les équipes réserves ne peuvent pas monter.
 */
interface TourPO { nom: string; jours: [number, number, number][]; entrent: number[]; neutre?: boolean }
const PLAYOFFS: Record<string, { d1: string; tours: TourPO[]; versBarrage?: boolean; ecart15?: boolean }> = {
  L2: { d1: 'L1', versBarrage: true, tours: [
    { nom: 'Barrages L2 (1er tour)', jours: [[5, 25, 0]], entrent: [4, 5] },
    { nom: 'Barrages L2 (2e tour)', jours: [[5, 27, 0]], entrent: [3] },
  ] },
  CH: { d1: 'PL', tours: [
    { nom: 'Play-offs (demi-finales)', jours: [[5, 25, 0], [5, 28, 0]], entrent: [3, 4, 5, 6] },
    { nom: 'Play-offs (finale)', jours: [[6, 1, 0]], entrent: [], neutre: true },
  ] },
  LIGA2: { d1: 'LIGA', tours: [
    { nom: 'Play-offs (demi-finales)', jours: [[5, 25, 0], [5, 28, 0]], entrent: [3, 4, 5, 6] },
    { nom: 'Play-offs (finale)', jours: [[5, 31, 0], [6, 2, 0]], entrent: [] },
  ] },
  SB: { d1: 'SA', ecart15: true, tours: [
    { nom: 'Play-offs (tour préliminaire)', jours: [[5, 25, 0]], entrent: [5, 6, 7, 8] },
    { nom: 'Play-offs (demi-finales)', jours: [[5, 27, 0], [5, 29, 0]], entrent: [3, 4] },
    { nom: 'Play-offs (finale)', jours: [[5, 31, 0], [6, 2, 0]], entrent: [] },
  ] },
};

/** Clubs d'un championnat terminé, réserves exclues (rang 1 = premier). */
function classementSansReserves(etat: EtatJeu, id: string): ClubId[] {
  return classementFinal(etat, id).filter((c) => !etat.clubs[c].reserve);
}

/** Les qualifiés du tour (vainqueurs + entrants), le meilleur classé contre le moins bon. */
function apparierPlayoff(etat: EtatJeu, comp: Competition, tour: TourCoupe): boolean {
  const def = PLAYOFFS[comp.id.slice(3)];
  if (!def) return false;
  const rang = classementSansReserves(etat, comp.id.slice(3));
  const clubs = [...tour.qualifies, ...tour.exemptes].sort((a, b) => rang.indexOf(a) - rang.indexOf(b));
  const neutre = def.tours[comp.tours.indexOf(tour)]?.neutre ?? false;
  for (let i = 0; i < clubs.length / 2; i++) creerConfrontation(etat, comp, tour, clubs[i], clubs[clubs.length - 1 - i], neutre);
  return true;
}

function playoffsPrets(etat: EtatJeu, ...ids: string[]): boolean {
  return ids.every((id) => {
    const c = etat.competitions[id];
    return !!c && c.matchs.every((m) => etat.matchs[m].joue);
  });
}

/** Crée les barrages quand les championnats concernés sont terminés (appelé après chaque journée de matchs). */
export function verifierBarrages(etat: EtatJeu): void {
  // Play-offs de deuxième division
  for (const [d2, def] of Object.entries(PLAYOFFS)) {
    const id = `PO-${d2}`;
    if (etat.competitions[id] || !playoffsPrets(etat, d2)) continue;
    const rang = classementSansReserves(etat, d2);
    const c2 = etat.competitions[d2];
    if (def.ecart15) {
      const pts = (k: number) => c2.classement.find((l) => l.club === rang[k - 1])?.pts ?? 0;
      if (pts(3) - pts(4) >= 15) {
        actualite(etat, 'barrage', `${c2.nom} : ${etat.clubs[rang[2]].nom} a 15 points d'avance sur le 4e, il monte directement. Pas de play-offs cette saison.`, [rang[2]]);
        continue;
      }
    }
    const participants = def.tours.flatMap((t) => t.entrent).map((k) => rang[k - 1]).filter(Boolean);
    const comp = nouvelleCompetition(id, 'barrage', `Play-offs ${c2.nom}`, etat.saison, participants, { classement: [] });
    comp.tours = def.tours.map((t, i) => nouveauTour(t.nom, t.jours.map(([m, j]) => jourDe(etat.saison + 1, m, j)), i === def.tours.length - 1));
    def.tours.forEach((t, i) => comp.tours[i].exemptes.push(...t.entrent.map((k) => rang[k - 1]).filter(Boolean)));
    etat.competitions[id] = comp;
    apparierPlayoff(etat, comp, comp.tours[0]);
    actualite(etat, 'barrage', `${comp.nom} : ${participants.map((c) => etat.clubs[c].nom).join(', ')} se disputent ${def.versBarrage ? 'une place en barrage' : 'la dernière montée'}.`, participants);
  }
  // Barrages D1 / D2 : France (contre le vainqueur des play-offs de Ligue 2) et Allemagne (contre le 3e)
  for (const [d1, d2] of [['L1', 'L2'], ['BL', 'BL2']]) {
    const id = `BAR-${d1}`;
    if (etat.competitions[id] || !playoffsPrets(etat, d1, d2)) continue;
    const c1 = etat.competitions[d1], c2 = etat.competitions[d2];
    let barragiste2: ClubId | undefined;
    let dates: number[];
    if (PLAYOFFS[d2]?.versBarrage) {
      const po = etat.competitions[`PO-${d2}`];
      if (!po) continue; // ancienne sauvegarde ou play-offs pas encore créés
      if (!po.termine) continue;
      barragiste2 = po.vainqueur ?? undefined;
      dates = [jourDe(etat.saison + 1, 5, 30), jourDe(etat.saison + 1, 6, 2)];
    } else {
      barragiste2 = classementSansReserves(etat, d2)[2];
      dates = datesBarrage(etat.saison);
    }
    if (!barragiste2) continue;
    const barragiste1 = c1.classement[c1.classement.length - 3].club;
    const comp = nouvelleCompetition(id, 'barrage', `Barrage ${c1.nom} / ${c2.nom}`, etat.saison, [barragiste1, barragiste2], { classement: [] });
    comp.tours = [nouveauTour('Barrage', dates, true)];
    etat.competitions[id] = comp;
    creerConfrontation(etat, comp, comp.tours[0], barragiste1, barragiste2);
    actualite(etat, 'barrage', `Barrage : ${etat.clubs[barragiste1].nom} (${c1.nom}) contre ${etat.clubs[barragiste2].nom} (${c2.nom}).`, [barragiste1, barragiste2]);
  }
}

function classementFinal(etat: EtatJeu, id: string): ClubId[] {
  const c = etat.competitions[id];
  trierClassement(c.classement);
  return c.classement.map((l) => l.club);
}

/** Qualifiés européens pour la saison suivante. */
function qualificationsEurope(etat: EtatJeu): Record<'LDC' | 'LE' | 'LC', ClubId[]> {
  const res: Record<'LDC' | 'LE' | 'LC', ClubId[]> = { LDC: [], LE: [], LC: [] };
  for (const id of D1) {
    const rang = classementFinal(etat, id);
    const pays = CHAMPIONNATS[id].pays;
    const coupe = etat.competitions[COUPES_NATIONALES[pays].id];
    res.LDC.push(...rang.slice(0, 4));
    const le: ClubId[] = [rang[4]];
    let suivant = 5;
    const vainqueurCoupe = coupe?.vainqueur;
    if (vainqueurCoupe && !res.LDC.includes(vainqueurCoupe) && !le.includes(vainqueurCoupe) && !etat.clubs[vainqueurCoupe].reserve) le.push(vainqueurCoupe);
    else le.push(rang[suivant++]);
    res.LE.push(...le);
    while (le.includes(rang[suivant]) || res.LDC.includes(rang[suivant])) suivant++;
    res.LC.push(rang[suivant]);
  }
  for (const id of ['LDC', 'LE'] as const) {
    const v = etat.competitions[id]?.vainqueur;
    if (v && !res.LDC.includes(v)) { res.LDC.push(v); res.LE = res.LE.filter((c) => c !== v); res.LC = res.LC.filter((c) => c !== v); }
  }
  return res;
}

function montees(etat: EtatJeu): { montent: ClubId[]; descendent: ClubId[] } {
  const montent: ClubId[] = [], descendent: ClubId[] = [];
  for (const d1 of D1) {
    const d2 = CHAMPIONNATS[d1].d2!;
    const r1 = classementFinal(etat, d1);
    const r2 = classementSansReserves(etat, d2);
    if (d1 === 'L1' || d1 === 'BL') {
      // 2 descentes et 2 montées directes, puis barrage entre le 16e et le barragiste de D2
      descendent.push(...r1.slice(-2));
      montent.push(...r2.slice(0, 2));
      const v = etat.competitions[`BAR-${d1}`]?.vainqueur;
      if (v && etat.clubs[v].ligue === d2) { montent.push(v); descendent.push(r1[r1.length - 3]); }
    } else {
      // 3 descentes, 2 montées directes et le vainqueur des play-offs (le 3e sans play-offs)
      descendent.push(...r1.slice(-3));
      montent.push(...r2.slice(0, 2));
      const po = etat.competitions[`PO-${d2}`];
      montent.push(po?.vainqueur ?? r2[2]);
    }
  }
  return { montent, descendent };
}

/** Fin de saison : palmarès, bilan du board, qualifications, montées et descentes, finances, retraites. */
export function finDeSaison(etat: EtatJeu): void {
  // clubs humains au moment du bilan (un manager licencié garde l'archive de son ancien club)
  const humains = Object.values(etat.managers).filter((m) => m.club).map((m) => ({ manager: m.id, club: m.club! }));
  // Championnats : historique et palmarès.
  for (const id of Object.keys(CHAMPIONNATS)) {
    const c = etat.competitions[id];
    if (!c) continue;
    const rang = classementFinal(etat, id);
    rang.forEach((club, i) => etat.clubs[club].historique.push({ saison: etat.saison, comp: id, rang: i + 1 }));
    etat.palmares.push({ saison: etat.saison, comp: id, nom: c.nom, vainqueur: rang[0], finaliste: rang[1] });
    crediterTitre(etat, etat.palmares[etat.palmares.length - 1]);
    const coach = CHAMPIONNATS[id].division === 1 ? mentionEntraineur(etat, rang[0]) : '';
    actualite(etat, 'trophee', `${etat.clubs[rang[0]].nom} est champion (${c.nom} ${libelleSaison(etat.saison)}).${coach}`, [rang[0]]);
  }
  bilanSaison(etat);
  etat.qualifiesEurope = qualificationsEurope(etat);

  // Primes de classement, droits TV et réputation pour la saison suivante.
  const { montent, descendent } = montees(etat);
  // entraîneurs : évolution, distinctions, licenciements et contrats (championnats encore ceux de la saison)
  finSaisonEntraineurs(etat, descendent);
  for (const id of Object.keys(CHAMPIONNATS)) {
    const rang = classementFinal(etat, id);
    rang.forEach((clubId, i) => {
      const club = etat.clubs[clubId];
      const eco = facteurEconomique(club);
      enregistrerMouvement(etat, club, 'recettes', 'prime de classement', eco.prime * (rang.length - i) * 0.4e6 * difficulteClub(etat, club).argent);
      const attendu = rangAttendu(etat, club).rang;
      const delta = borner((attendu - (i + 1)) * 0.5, -4, 4) + (i === 0 ? 2 : 0);
      club.reputation = borner(club.reputation + delta, 5, 99);
      club.finances.revenusCommerciaux *= 1 + delta / 60;
      club.finances.parachute = 0;
      club.finances.droitsTV = droitsTV(club, i + 1, rang.length);
    });
  }
  for (const c of descendent) {
    const club = etat.clubs[c];
    club.finances.parachute = club.finances.droitsTV * 0.45;
    club.ligue = CHAMPIONNATS[club.ligue!].d2!;
    club.reputation = Math.max(5, club.reputation - 4);
    club.finances.droitsTV = droitsTV(club, 10, 20);
    actualite(etat, 'relegation', `${club.nom} est relégué en ${CHAMPIONNATS[club.ligue].nom}.`, [c]);
  }
  for (const c of montent) {
    const club = etat.clubs[c];
    club.ligue = CHAMPIONNATS[club.ligue!].d1!;
    club.reputation = Math.min(99, club.reputation + 3);
    club.finances.droitsTV = droitsTV(club, 18, 20);
    actualite(etat, 'promotion', `${club.nom} monte en ${CHAMPIONNATS[club.ligue].nom} !`, [c]);
  }
  // Clubs invités : réputation et budget selon le parcours européen.
  for (const club of Object.values(etat.clubs)) {
    club.finances.budgetSalarial = Math.round((revenusAnnuelsEstimes(etat, club) * 0.68 + Math.max(0, club.finances.solde) * 0.05) / 1e5) * 1e5;
  }
  // photo de la saison, avant que les retraités ne quittent la partie
  creerArchive(etat, humains, montent, descendent);
  const retraites_ = retraites(etat);
  // retraites des entraîneurs, reconversions des joueurs, Panthéon, carrousel
  intersaisonEntraineurs(etat, retraites_);
}

/** 1er juillet : nouvelle saison. */
export function nouvelleSaison(etat: EtatJeu): void {
  etat.saison += 1;
  for (const j of Object.values(etat.joueurs)) {
    j.age += 1;
    if (j.stats.matchs > 0 || j.clubId) j.carriere.push({ ...j.stats, note: Math.round(j.note) });
    if (j.carriere.length > 30) j.carriere.shift();
  }
  annoncerRetoursPretsJeunes(etat);
  finDesPrets(etat, (j, accueil) => decisionOptionAchat(etat, j, accueil));
  finDesContrats(etat);
  // mouvements et finances de la saison écoulée, avant leur remise à zéro
  cloreArchive(etat, etat.saison - 1);
  for (const j of Object.values(etat.joueurs)) { j.stats = nouvellesStats(etat.saison, j.clubId); j.cumulJaunes = 0; }
  for (const c of Object.values(etat.clubs)) c.finances.saison = { recettes: {}, depenses: {} };
  etat.stats.depuisSaison = etat.saison;
  garantirEffectifs(etat);
  prolongationsIA(etat);
  mettreAJourValeurs(etat);
  for (const c of Object.values(etat.clubs)) if (!c.manager) c.tactique.formation = meilleureFormation(etat, c);
  creerCompetitionsSaison(etat, etat.saison);
  for (const id of ['LDC', 'LE', 'LC'] as const) for (const c of etat.competitions[id].clubs) primeParticipationEurope(etat, id, c);
  fixerObjectifs(etat);
  nouvelleSaisonEntraineurs(etat);
  actualite(etat, 'saison', `La saison ${libelleSaison(etat.saison)} commence. Le mercato d'été est ouvert jusqu'au 31 août.`);
  // Les offres terminées de la saison passée sont oubliées.
  etat.offres = etat.offres.filter((o) => ['attente_club', 'contre_club', 'attente_joueur', 'contre_joueur'].includes(o.statut));
  suivreClubsHumains(etat, false);
}

export { rangDans };
