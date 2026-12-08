/**
 * Déroulement de la saison : après chaque match, barrages, fin de saison, nouvelle saison.
 */
import { bilanSaison, confianceApresMatch, fixerObjectifs, rangAttendu } from './club/board';
import { meilleureFormation } from './club/compo';
import { droitsTV, primeParticipationEurope, primeTourEurope, primeVainqueurEurope, primesEuropeMatch, recettesMatch, revenusAnnuelsEstimes } from './club/finances';
import { datesBarrage } from './competitions/calendrier';
import { avancerCoupe, creerConfrontation, majClassement, nouveauTour, nouvelleCompetition, rangDans, trierClassement } from './competitions/competition';
import { CHAMPIONNATS, COUPES_NATIONALES, creerCompetitionsSaison, finPhaseEurope, hoteCoupe, tirageEurope } from './competitions/creation';
import { libelleSaison } from './dates';
import { retraites } from './joueurs/cycle';
import { decisionOptionAchat, garantirEffectifs, prolongationsIA } from './marche/ia';
import { finDesContrats, finDesPrets } from './marche/offres';
import { facteurEconomique, mettreAJourValeurs } from './marche/valeur';
import { borner, rng } from './rng';
import { actualite, enregistrerMouvement, nouvellesStats } from './util';
import type { ClubId, Competition, EtatJeu, Match } from './types';

const D1 = ['L1', 'PL', 'LIGA', 'SA', 'BL'];

export function apresMatch(etat: EtatJeu, m: Match): void {
  const comp = etat.competitions[m.comp];
  recettesMatch(etat, m);
  confianceApresMatch(etat, m);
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
  const special = comp.type === 'europe' ? tirageEurope(etat, comp) : undefined;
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
      actualite(etat, 'trophee', `${etat.clubs[comp.vainqueur].nom} remporte la ${comp.nom} ${libelleSaison(comp.saison)} face à ${etat.clubs[perdant].nom} !`, [comp.vainqueur, perdant]);
      etat.palmares.push({ saison: comp.saison, comp: comp.id, nom: comp.nom, vainqueur: comp.vainqueur, finaliste: perdant });
    }
  }
}

/** Crée les barrages D1/D2 (Ligue 1 et Bundesliga) quand les deux championnats sont terminés. */
export function verifierBarrages(etat: EtatJeu): void {
  for (const [d1, d2] of [['L1', 'L2'], ['BL', 'BL2']]) {
    const id = `BAR-${d1}`;
    if (etat.competitions[id]) continue;
    const c1 = etat.competitions[d1], c2 = etat.competitions[d2];
    if (!c1 || !c2) continue;
    if (!c1.matchs.every((m) => etat.matchs[m].joue) || !c2.matchs.every((m) => etat.matchs[m].joue)) continue;
    const barragiste1 = c1.classement[c1.classement.length - 3].club;
    const barragiste2 = c2.classement.map((l) => l.club).filter((c) => !etat.clubs[c].reserve)[2];
    const comp = nouvelleCompetition(id, 'barrage', `Barrage ${c1.nom} / ${c2.nom}`, etat.saison, [barragiste1, barragiste2], { classement: [] });
    comp.tours = [nouveauTour('Barrage', datesBarrage(etat.saison), true)];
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
    const r2 = classementFinal(etat, d2).filter((c) => !etat.clubs[c].reserve);
    const barrage = etat.competitions[`BAR-${d1}`];
    if (barrage) {
      descendent.push(...r1.slice(-2));
      montent.push(...r2.slice(0, 2));
      const v = barrage.vainqueur;
      if (v && etat.clubs[v].ligue === d2) { montent.push(v); descendent.push(r1[r1.length - 3]); }
    } else {
      descendent.push(...r1.slice(-3));
      montent.push(...r2.slice(0, 3));
    }
  }
  return { montent, descendent };
}

/** Fin de saison : palmarès, bilan du board, qualifications, montées et descentes, finances, retraites. */
export function finDeSaison(etat: EtatJeu): void {
  // Championnats : historique et palmarès.
  for (const id of Object.keys(CHAMPIONNATS)) {
    const c = etat.competitions[id];
    if (!c) continue;
    const rang = classementFinal(etat, id);
    rang.forEach((club, i) => etat.clubs[club].historique.push({ saison: etat.saison, comp: id, rang: i + 1 }));
    etat.palmares.push({ saison: etat.saison, comp: id, nom: c.nom, vainqueur: rang[0], finaliste: rang[1] });
    actualite(etat, 'trophee', `${etat.clubs[rang[0]].nom} est champion (${c.nom} ${libelleSaison(etat.saison)}).`, [rang[0]]);
  }
  bilanSaison(etat);
  etat.qualifiesEurope = qualificationsEurope(etat);

  // Primes de classement, droits TV et réputation pour la saison suivante.
  const { montent, descendent } = montees(etat);
  for (const id of Object.keys(CHAMPIONNATS)) {
    const rang = classementFinal(etat, id);
    rang.forEach((clubId, i) => {
      const club = etat.clubs[clubId];
      const eco = facteurEconomique(club);
      enregistrerMouvement(etat, club, 'recettes', 'prime de classement', eco.prime * (rang.length - i) * 0.4e6);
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
  retraites(etat);
}

/** 1er juillet : nouvelle saison. */
export function nouvelleSaison(etat: EtatJeu): void {
  etat.saison += 1;
  for (const j of Object.values(etat.joueurs)) {
    j.age += 1;
    if (j.stats.matchs > 0 || j.clubId) j.carriere.push({ ...j.stats, note: Math.round(j.note) });
    if (j.carriere.length > 25) j.carriere.shift();
  }
  finDesPrets(etat, (j, accueil) => decisionOptionAchat(etat, j, accueil));
  finDesContrats(etat);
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
  actualite(etat, 'saison', `La saison ${libelleSaison(etat.saison)} commence. Le mercato d'été est ouvert jusqu'au 31 août.`);
  // Les offres terminées de la saison passée sont oubliées.
  etat.offres = etat.offres.filter((o) => ['attente_club', 'contre_club', 'attente_joueur', 'contre_joueur'].includes(o.statut));
}

export { rangDans };
