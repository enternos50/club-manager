/**
 * Simulation d'un match : buts (loi de Poisson), buteurs, passeurs, remplacements,
 * blessures, prolongation et tirs au but, notes des joueurs, fatigue, forme, moral.
 */
import { ajouterMessage } from '../boite';
import { bonusEntraineur } from '../entraineurs/influence';
import {
  deciderCoach, matchImportant, noterClassementDuJour, POINTS_DECISION, POINTS_PROLONGATION, preparerCoach, styleAvantMatch,
  type CoachMatch, type DecisionCoach, type MemoireCoach,
} from '../entraineurs/tactique';
import { compoAuto, forceEquipe, lignesDesTitulaires, noteEffective, validerCompo, type Force } from '../club/compo';
import { attribut, attributsCarte } from '../joueurs/attributs';
import { blesser, probaBlessureMatch } from '../joueurs/blessures';
import { DISCIPLINE, ENERGIE, MATCH, STYLES, TEMPS_ADDITIONNEL } from '../reglages';
import { borner, rng, type Rng } from '../rng';
import { actualiteSiHumain, estHumain, moyenne } from '../util';
import type { Club, ClubId, EtatJeu, EvenementMatch, Formation, Intervention, Joueur, JoueurId, Ligne, Match, Style } from '../types';

/** Instant du match, pour trier et comparer : 45+2 s'écrit 45,02 (après 45, avant 46). */
export function instantMatch(minute: number, ajout = 0): number {
  return Math.round((minute + ajout / 100) * 100) / 100;
}

/** Instant d'un événement du match. */
export function instantEvenement(ev: { minute: number; ajout?: number }): number {
  return instantMatch(ev.minute, ev.ajout ?? 0);
}

/** Minute telle qu'on l'affiche : « 90+3' ». */
export function libelleMinute(ev: { minute: number; ajout?: number }): string {
  return ev.ajout ? `${ev.minute}+${ev.ajout}'` : `${ev.minute}'`;
}

/** Instant (45,02…) rendu lisible : « 45+2' ». */
export function libelleInstant(instant: number): string {
  const minute = Math.floor(instant + 1e-6);
  return libelleMinute({ minute, ajout: Math.round((instant - minute) * 100) });
}

import { cotes, lambdas } from './poisson';

export { cotes, lambdas } from './poisson';

interface Equipe {
  club: Club;
  force: Force;
  titulaires: JoueurId[];
  lignes: Record<JoueurId, Ligne>;
  remplacants: JoueurId[];
  entree: Record<JoueurId, number>;
  sortie: Record<JoueurId, number>;
  changements: number;
  formation: Formation;
  style: Style;
  /** joueurs expulsés, non remplacés */
  exclus: number;
  /** bonus (ou malus) de l'entraîneur, compris dans `force` et gardé après chaque changement */
  bonus: number;
  /** `force` correspond aux joueurs sur le terrain (pas de remplacement depuis le dernier calcul) */
  aJour: boolean;
}

function avecBonus(f: Force, bonus: number): Force {
  return bonus ? { att: f.att + bonus, def: f.def + bonus, moyenne: f.moyenne } : f;
}

/** Entraîneur de l'ordinateur qui dirige le club (null : club humain, poste vacant ou partie sans entraîneurs). */
export function coachIA(etat: EtatJeu, club: Club): CoachMatch | null {
  if (club.manager || !club.entraineur) return null;
  return etat.entraineurs?.[club.entraineur] ?? null;
}

/** Prépare la composition d'un club pour le match (automatique pour l'ordinateur). */
export function preparerEquipe(etat: EtatJeu, club: Club): Equipe {
  if (!club.manager) {
    Object.assign(club.tactique, compoAuto(etat, club));
    // sans entraîneur, l'ordinateur joue l'équilibre (le style choisi par un coach parti ne reste pas)
    if (!coachIA(etat, club)) club.tactique.style = 'equilibre';
  } else {
    const changements = validerCompo(etat, club);
    if (changements.length) {
      ajouterMessage(etat, {
        manager: club.manager, categorie: 'joueur', expediteur: 'Entraîneur adjoint', lien: 'tactique',
        sujet: 'Composition modifiée',
        corps: `J'ai dû changer l'équipe : ${changements.join(' ; ')}. Pense à remettre les titulaires dans la page Tactique à leur retour.`,
      });
    }
  }
  const t = club.tactique;
  const lignesF = lignesDesTitulaires(t.formation);
  const lignes: Record<JoueurId, Ligne> = {};
  t.titulaires.forEach((id, i) => { lignes[id] = lignesF[i] ?? etat.joueurs[id].ligne; });
  const entree: Record<JoueurId, number> = {};
  for (const id of t.titulaires) entree[id] = 0;
  const bonus = bonusEntraineur(etat, club);
  return {
    club, force: avecBonus(forceEquipe(etat, t.titulaires, t.formation, t.style), bonus), titulaires: [...t.titulaires], lignes,
    remplacants: [...t.remplacants], entree, sortie: {}, changements: 0,
    formation: t.formation, style: t.style, exclus: 0, bonus, aJour: true,
  };
}

function surLeTerrain(e: Equipe, minute: number): JoueurId[] {
  return Object.keys(e.entree).filter((id) => e.entree[id] <= minute && (e.sortie[id] ?? 999) > minute);
}

function remplacer(etat: EtatJeu, e: Equipe, sortant: JoueurId, minute: number, evts: EvenementMatch[]): void {
  e.sortie[sortant] = minute;
  e.aJour = false;
  if (e.changements >= 5) return;
  const l = e.lignes[sortant];
  const candidats = e.remplacants.filter((id) => !(id in e.entree));
  if (!candidats.length) return;
  const entrant = candidats.sort((a, b) => noteEffective(etat.joueurs[b], l) - noteEffective(etat.joueurs[a], l))[0];
  e.entree[entrant] = minute;
  e.lignes[entrant] = l;
  e.changements++;
  evts.push({ minute, type: 'remplacement', club: e.club.id, joueur: entrant, remplace: sortant });
}

/** Force de l'équipe avec les joueurs donnés ; en infériorité numérique, chaque joueur compte à sa vraie ligne. */
function forceActuelle(etat: EtatJeu, e: Equipe, ids: JoueurId[]): Force {
  return avecBonus(e.exclus > 0
    ? forceEquipe(etat, ids, e.formation, e.style, ids.map((id) => e.lignes[id]), e.exclus)
    : forceEquipe(etat, ids, e.formation, e.style), e.bonus);
}

/** Choix pondéré d'un joueur sur le terrain : ligne, puis moitié note globale, moitié attribut clé (TIR pour marquer, PAS pour la passe). */
function choisirJoueur(etat: EtatJeu, r: Rng, e: Equipe, minute: number, poids: Record<Ligne, number>, cle: 'TIR' | 'PAS', exclure?: JoueurId): JoueurId | undefined {
  const ids = surLeTerrain(e, minute).filter((id) => id !== exclure);
  if (!ids.length) return undefined;
  const w = new Map(ids.map((id) => { const j = etat.joueurs[id]; const v = j.ligne === 'G' ? j.note : (j.note + attribut(j, cle)) / 2; return [id, poids[e.lignes[id]] * Math.pow(Math.max(30, v) / 70, 4)]; }));
  if (cle === 'TIR') {
    // un avant-centre seul en pointe ne marque pas la moitié des buts de son équipe : part plafonnée (hors penalties)
    const [top, wTop] = [...w].sort((a, b) => b[1] - a[1])[0];
    const reste = [...w.values()].reduce((a, b) => a + b, 0) - wTop;
    const plafond = (MATCH.partMaxButeur * reste) / (1 - MATCH.partMaxButeur);
    if (wTop > plafond && reste > 0) w.set(top, plafond);
  }
  return r.choisirPondere(ids, (id) => w.get(id)!);
}

/** Tirs au but, avec les joueurs encore sur le terrain à l'instant `fin` (dernière minute jouée). */
function tirsAuBut(etat: EtatJeu, r: Rng, a: Equipe, b: Equipe, evts: EvenementMatch[], fin: number): [number, number] {
  const tireurs = (e: Equipe) => surLeTerrain(e, fin).filter((id) => e.lignes[id] !== 'G').sort((x, y) => etat.joueurs[y].note - etat.joueurs[x].note);
  const gardien = (e: Equipe) => surLeTerrain(e, fin).find((id) => e.lignes[id] === 'G');
  const ta = tireurs(a), tb = tireurs(b);
  const ga = etat.joueurs[gardien(a) ?? ta[0]], gb = etat.joueurs[gardien(b) ?? tb[0]];
  let sa = 0, sb = 0;
  const tir = (e: Equipe, liste: JoueurId[], i: number, gardienAdverse: Joueur) => {
    const id = liste[i % liste.length];
    const p = borner(MATCH.reussiteTab + (etat.joueurs[id].note - gardienAdverse.note) / 200, 0.5, 0.92);
    const ok = r.chance(p);
    evts.push({ minute: 121, type: 'tab', club: e.club.id, joueur: id, reussi: ok });
    return ok ? 1 : 0;
  };
  for (let i = 0; i < 5; i++) {
    sa += tir(a, ta, i, gb);
    if (sa > sb + (5 - i)) break;
    sb += tir(b, tb, i, ga);
    if (sb > sa + (4 - i) || sa > sb + (4 - i)) break;
  }
  let i = 5;
  while (sa === sb && i < 40) { sa += tir(a, ta, i, gb); sb += tir(b, tb, i, ga); i++; }
  if (sa === sb) sa++;
  return [sa, sb];
}

/** Score cumulé d'une double confrontation (du point de vue du club à domicile du match retour). */
function cumulAller(etat: EtatJeu, m: Match): [number, number] {
  if (!m.aller) return [0, 0];
  const a = etat.matchs[m.aller];
  if (!a?.score) return [0, 0];
  // au retour, l'équipe « dom » était « ext » à l'aller
  return [a.score[1], a.score[0]];
}

/** Minutes de temps additionnel d'une période, d'après le temps perdu par ses arrêts de jeu. */
function tempsAdditionnel(r: Rng, periode: number, evts: EvenementMatch[]): number {
  const T = TEMPS_ADDITIONNEL;
  const n = (type: EvenementMatch['type']) => evts.filter((ev) => ev.type === type).length;
  const perdu = T.base[periode] + T.parBut * n('but') + T.parChangement * n('remplacement') + T.parBlessure * n('blessure')
    + T.parCarton * n('jaune') + T.parRouge * n('rouge') + T.parPenalty * n('penalty') + r.normal(0, 0.6);
  return Math.round(borner(perdu, T.min[periode], T.max[periode]));
}

export interface OptionsMatch {
  /** garder les consignes des entraîneurs même sans club humain ni finale (tests, outils) */
  consignes?: boolean;
  /** journal des décisions des entraîneurs de l'ordinateur (minute 0 : style de départ) */
  journal?: (DecisionCoach & { club: ClubId })[];
  /** false : les entraîneurs ne prennent aucune décision (leur bonus reste) — mesures et tests */
  decisions?: boolean;
}

/**
 * Simulation minute par minute, temps additionnel compris. Chaque minute a son propre tirage aléatoire : ce qui
 * se passe avant une intervention en direct (changement de tactique, remplacement) reste identique quand on
 * rejoue le match avec cette intervention ; seule la suite change.
 */
export function simulerMatch(etat: EtatJeu, m: Match, options: OptionsMatch = {}): void {
  noterClassementDuJour(etat, m);
  const dom = preparerEquipe(etat, etat.clubs[m.dom]);
  const ext = preparerEquipe(etat, etat.clubs[m.ext]);
  const equipes: [Equipe, Equipe] = [dom, ext];

  // Entraîneurs de l'ordinateur : style de départ d'après le rapport de force perçu, puis décisions en match.
  const coachs = equipes.map((e) => (options.decisions === false ? null : coachIA(etat, e.club)));
  const memoires: (MemoireCoach | null)[] = [null, null];
  const importances = [false, false];
  const consignes: { minute: number; club: string; texte: string }[] = [];
  const garderConsignes = !!options.consignes || m.tour === 'Finale' || !!dom.club.manager || !!ext.club.manager;
  const sansStyle = equipes.map((e) => ({ att: e.force.att - STYLES[e.style].att, def: e.force.def - STYLES[e.style].def }));
  const stylesDepart = equipes.map((e, k) => {
    const coach = coachs[k];
    if (!coach) return e.style;
    const r0 = rng(etat.graine, 'match', m.id, 'coach-avant', e.club.id);
    const memo = preparerCoach(coach, r0);
    memoires[k] = memo;
    const o = sansStyle[k], a = sansStyle[1 - k];
    const rForce = ((o.att - a.def) - (a.att - o.def)) / 2;
    importances[k] = matchImportant(etat, m, e.club.id);
    const choix = styleAvantMatch(coach, memo, rForce, k === 0, m.neutre, importances[k], r0);
    options.journal?.push({ club: e.club.id, minute: 0, formation: e.formation, style: choix.style, titulaires: null, remplacements: [], erreurs: choix.erreur ? ['style'] : [], texte: '' });
    return choix.style;
  });
  equipes.forEach((e, k) => {
    if (!coachs[k] || stylesDepart[k] === e.style) return;
    const s = stylesDepart[k];
    e.force = { att: sansStyle[k].att + STYLES[s].att, def: sansStyle[k].def + STYLES[s].def, moyenne: e.force.moyenne };
    e.style = s;
    e.club.tactique.style = s;
    consignes.push({ minute: 0, club: e.club.id, texte: s === 'offensif' ? "Plan de jeu : attaquer d'entrée" : 'Plan de jeu : bloc bas et contres' });
  });
  equipes.forEach((e, k) => { if (coachs[k]) e.club.tactique.style = e.style; });

  let [ld, le] = lambdas(dom.force, ext.force, m.neutre);
  m.cotes = cotes(ld, le);
  const evts: EvenementMatch[] = [];
  const blesses = new Set<JoueurId>();
  const interventions = [...(m.interventions ?? [])].sort((a, b) => a.minute - b.minute);
  // Un humain qui intervient prend la main : plus de changements automatiques pour son club ensuite.
  const priseEnMain: Record<string, number> = {};
  for (const iv of interventions) priseEnMain[iv.club] ??= iv.minute;

  // Changements « de fatigue » prévus d'avance (minutes tirées une fois pour toutes).
  const prevus = equipes.map((e) => {
    const r0 = rng(etat.graine, 'match', m.id, 'changements', e.club.id);
    return Array.from({ length: r0.entier(2, 4) }, () => r0.entier(55, 85)).sort((a, b) => a - b);
  });

  const appliquerIntervention = (iv: Intervention, minute: number) => {
    const e = iv.club === dom.club.id ? dom : iv.club === ext.club.id ? ext : null;
    if (!e) return;
    const presents = surLeTerrain(e, minute);
    const voulus = iv.titulaires.filter((id, i, l) => l.indexOf(id) === i);
    const sortants = presents.filter((id) => !voulus.includes(id));
    const entrants = voulus.filter((id) => !presents.includes(id) && e.remplacants.includes(id) && !(id in e.entree));
    for (let k = 0; k < entrants.length && k < sortants.length && e.changements < 5; k++) {
      e.sortie[sortants[k]] = minute;
      e.entree[entrants[k]] = minute;
      e.changements++;
      evts.push({ minute, type: 'remplacement', club: e.club.id, joueur: entrants[k], remplace: sortants[k] });
    }
    const onze = surLeTerrain(e, minute);
    const ordre = voulus.filter((id) => onze.includes(id)).concat(onze.filter((id) => !voulus.includes(id)));
    const lignesF = lignesDesTitulaires(iv.formation);
    ordre.forEach((id, i) => { e.lignes[id] = lignesF[i] ?? etat.joueurs[id].ligne; });
    e.formation = iv.formation; e.style = iv.style;
    e.force = forceActuelle(etat, e, ordre);
    e.aJour = e.exclus === 0;
    [ld, le] = lambdas(dom.force, ext.force, m.neutre);
  };

  const buts: [number, number] = [0, 0];
  const jaunesMatch = new Set<JoueurId>();

  /** Joueur fautif : plutôt défenseur ou milieu, plutôt costaud, un peu moins s'il est déjà averti. */
  const choisirFautif = (rd: Rng, e: Equipe, minute: number): JoueurId | undefined => {
    const ids = surLeTerrain(e, minute).filter((id) => e.lignes[id] !== 'G');
    if (!ids.length) return undefined;
    return rd.choisirPondere(ids, (id) => {
      const j = etat.joueurs[id];
      return DISCIPLINE.poidsLigneJaune[e.lignes[id]] * (1 + Math.max(0, attribut(j, 'PHY') - 60) / 60) * (1 + Math.max(0, 70 - attribut(j, 'DEF')) / 100) * (jaunesMatch.has(id) ? 0.3 : 1);
    });
  };

  const expulser = (e: Equipe, id: JoueurId, minute: number) => {
    e.sortie[id] = minute;
    e.exclus++;
    e.force = forceActuelle(etat, e, surLeTerrain(e, minute));
    e.aJour = false;
    [ld, le] = lambdas(dom.force, ext.force, m.neutre);
  };

  /** Carton jaune ; le deuxième du match devient un rouge. */
  const jaune = (e: Equipe, id: JoueurId, minute: number) => {
    evts.push({ minute, type: 'jaune', club: e.club.id, joueur: id });
    if (jaunesMatch.has(id)) {
      evts.push({ minute, type: 'rouge', club: e.club.id, joueur: id, secondeJaune: true });
      expulser(e, id, minute);
    } else jaunesMatch.add(id);
  };
  const rouge = (e: Equipe, id: JoueurId, minute: number) => {
    evts.push({ minute, type: 'rouge', club: e.club.id, joueur: id });
    expulser(e, id, minute);
  };

  /** Fautes de l'instant `minute` (45,02 pendant le temps additionnel) ; `cle` : clé de son tirage aléatoire. */
  const discipline = (minute: number, cle: number | string) => {
    const rd = rng(etat.graine, 'match', m.id, 'discipline', cle);
    // taux d'un match entier (les deux équipes), répartis sur sa durée moyenne
    const parMinute = 1 / (2 * MATCH.minutesMoyennes);
    equipes.forEach((e, k) => {
      const adv = equipes[1 - k];
      const lPropre = k === 0 ? ld : le, lAdv = k === 0 ? le : ld;
      const pj = DISCIPLINE.jaunesParMatch * parMinute * DISCIPLINE.facteurStyle[e.style] * Math.pow(lAdv / 1.3, 0.3);
      if (rd.chance(pj)) { const id = choisirFautif(rd, e, minute); if (id) jaune(e, id, minute); }
      if (rd.chance(DISCIPLINE.rougesDirectsParMatch * parMinute)) { const id = choisirFautif(rd, e, minute); if (id) rouge(e, id, minute); }
      // penalty accordé à cette équipe
      if (rd.chance(DISCIPLINE.penaltiesParMatch * parMinute * Math.pow(lPropre / 1.3, 0.5))) {
        const tireurs = surLeTerrain(e, minute).filter((id) => e.lignes[id] !== 'G');
        const tireur = tireurs.sort((a, b) => attribut(etat.joueurs[b], 'TIR') - attribut(etat.joueurs[a], 'TIR') || etat.joueurs[b].note - etat.joueurs[a].note)[0];
        const fautif = choisirFautif(rd, adv, minute);
        const gardienId = surLeTerrain(adv, minute).find((id) => adv.lignes[id] === 'G');
        if (tireur && fautif) {
          const ref = gardienId ? (attributsCarte(etat.joueurs[gardienId]).valeurs.find(([c]) => c === 'REF')?.[1] ?? 70) : 20;
          const p = borner(DISCIPLINE.conversionPenalty + (attribut(etat.joueurs[tireur], 'TIR') - ref) / 300, 0.55, 0.92);
          const reussi = rd.chance(p);
          evts.push({ minute, type: 'penalty', club: e.club.id, joueur: tireur, fautif, reussi });
          if (reussi) { evts.push({ minute, type: 'but', club: e.club.id, joueur: tireur, penalty: true }); buts[k]++; }
          if (rd.chance(DISCIPLINE.rougeSurPenalty)) rouge(adv, fautif, minute);
          else if (rd.chance(DISCIPLINE.jauneSurPenalty)) jaune(adv, fautif, minute);
        }
      }
    });
  };

  /** Applique la décision d'un coach : remplacements (poste pour poste), puis la nouvelle tactique comme une intervention. */
  const appliquerDecision = (e: Equipe, d: DecisionCoach, instant: number) => {
    for (const rp of d.remplacements) {
      const present = rp.sort in e.entree && e.entree[rp.sort] <= instant && (e.sortie[rp.sort] ?? 999) > instant;
      if (e.changements >= 5 || !present || rp.entre in e.entree || !e.remplacants.includes(rp.entre)) continue;
      e.sortie[rp.sort] = instant;
      e.entree[rp.entre] = instant;
      e.lignes[rp.entre] = e.lignes[rp.sort];
      e.changements++;
      e.aJour = false;
      evts.push({ minute: instant, type: 'remplacement', club: e.club.id, joueur: rp.entre, remplace: rp.sort });
    }
    // une simple rotation ne change pas la force, comme les changements automatiques ; une décision tactique
    // passe par le mécanisme des interventions (lignes, force, buts attendus recalculés)
    if (d.titulaires) appliquerIntervention({ minute: instant, club: e.club.id, formation: d.formation, style: d.style, titulaires: d.titulaires }, instant);
  };

  /** Points de décision d'un coach de l'ordinateur (et la minute qui suit un rouge). */
  const decisionCoach = (e: Equipe, k: number, minute: number, instant: number) => {
    const coach = coachs[k], memo = memoires[k];
    if (!coach || !memo) return;
    const point = minute <= 90 ? POINTS_DECISION.includes(minute) : POINTS_PROLONGATION.includes(minute);
    if (!point && e.exclus <= memo.exclusVus) return;
    const [ca, cb] = m.elimination ? cumulAller(etat, m) : [0, 0];
    const total = [buts[0] + ca, buts[1] + cb];
    const adv = equipes[1 - k];
    const d = deciderCoach(etat, {
      minute, fin: minute <= 90 ? 90 : 120, ecart: total[k] - total[1 - k], elimination: m.elimination,
      neutre: m.neutre, domicile: k === 0, importance: importances[k],
      equipe: {
        club: e.club.id, formation: e.formation, style: e.style, surLeTerrain: surLeTerrain(e, instant), lignes: e.lignes,
        banc: e.remplacants.filter((id) => !(id in e.entree)), entree: e.entree, changements: e.changements,
        exclus: e.exclus, bonus: e.bonus, force: e.force, forceAJour: e.aJour,
      },
      adverse: adv.force,
    }, coach, memo, rng(etat.graine, 'match', m.id, 'coach', e.club.id, minute));
    if (!d) return;
    appliquerDecision(e, d, instant);
    options.journal?.push({ ...d, club: e.club.id });
    if (d.texte) consignes.push({ minute: instant, club: e.club.id, texte: d.texte });
  };

  // les taux d'un match entier, répartis sur sa durée moyenne (temps additionnel compris)
  const parMinute = 1 / MATCH.minutesMoyennes;
  /** dernier instant joué (45,03 pendant le temps additionnel de la 1re mi-temps) */
  let dernier = 0;

  /**
   * Une minute de jeu : `minute` est celle affichée, `ajout` la minute de temps additionnel (0 sinon).
   * En interne, présences et interventions se repèrent à l'instant (45,02) ; les événements gardent minute + ajout.
   */
  const jouerMinute = (minute: number, ajout: number) => {
    const instant = instantMatch(minute, ajout);
    dernier = instant;
    const debut = evts.length;
    for (const iv of interventions) if (iv.minute === instant) appliquerIntervention(iv, instant);
    if (!ajout) equipes.forEach((e, k) => decisionCoach(e, k, minute, instant));
    equipes.forEach((e, k) => {
      // un club de l'ordinateur avec entraîneur : c'est le coach qui fait tourner (voir decisionCoach)
      if (ajout || coachs[k] || instant >= (priseEnMain[e.club.id] ?? 999)) return;
      if (e.club.tactique.changementsAuto === false && estHumain(etat, e.club.id)) return;
      for (const mp of prevus[k]) {
        if (mp !== minute || e.changements >= 5) continue;
        const fatigues = surLeTerrain(e, instant).filter((id) => e.lignes[id] !== 'G' && e.entree[id] === 0 && !(id in e.sortie))
          .sort((x, y) => etat.joueurs[x].energie - etat.joueurs[y].energie);
        if (fatigues.length) remplacer(etat, e, fatigues[0], instant, evts);
      }
    });
    const cle = ajout ? `${minute}+${ajout}` : minute;
    const r = rng(etat.graine, 'match', m.id, 'minute', cle);
    equipes.forEach((e, k) => {
      const l = k === 0 ? ld : le;
      if (minute <= 90) {
        for (const id of surLeTerrain(e, instant)) {
          if (blesses.has(id) || e.entree[id] !== 0 || !r.chance(probaBlessureMatch(etat, etat.joueurs[id], 90) * parMinute)) continue;
          blesses.add(id);
          evts.push({ minute: instant, type: 'blessure', club: e.club.id, joueur: id });
          remplacer(etat, e, id, instant, evts);
        }
      }
      if (r.chance(l * parMinute)) {
        const buteur = choisirJoueur(etat, r, e, instant, MATCH.poidsButeur, 'TIR');
        if (buteur) {
          const passeur = r.chance(MATCH.partPasse) ? choisirJoueur(etat, r, e, instant, MATCH.poidsPasseur, 'PAS', buteur) : undefined;
          evts.push({ minute: instant, type: 'but', club: e.club.id, joueur: buteur, passeur });
          buts[k]++;
        }
      }
      if (minute <= 90 && r.chance(l * 1.6 * parMinute)) {
        const joueur = choisirJoueur(etat, r, e, instant, MATCH.poidsButeur, 'TIR');
        if (joueur) evts.push({ minute: instant, type: r.choisir(['occasion', 'arret', 'arret', 'poteau'] as const), club: e.club.id, joueur });
      }
    });
    discipline(instant, cle);
    // les événements de cette minute affichent la minute (et le temps additionnel), pas l'instant interne
    for (let i = debut; i < evts.length; i++) { evts[i].minute = minute; if (ajout) evts[i].ajout = ajout; }
  };

  /** Une période (minutes `de` à `a`), puis son temps additionnel, décidé d'après ses arrêts de jeu. */
  const ajouts: number[] = [];
  const jouerPeriode = (periode: number, de: number, a: number) => {
    const debut = evts.length;
    for (let minute = de; minute <= a; minute++) jouerMinute(minute, 0);
    const n = tempsAdditionnel(rng(etat.graine, 'match', m.id, 'ajout', periode), periode, evts.slice(debut));
    ajouts.push(n);
    for (let k = 1; k <= n; k++) jouerMinute(a, k);
  };

  jouerPeriode(0, 1, 45);
  jouerPeriode(1, 46, 90);
  let dureeMatch = 90;
  m.prolongation = false; m.tab = null;
  if (m.elimination) {
    const [ca, cb] = cumulAller(etat, m);
    if (buts[0] + ca === buts[1] + cb) {
      m.prolongation = true; dureeMatch = 120;
      jouerPeriode(2, 91, 105);
      jouerPeriode(3, 106, 120);
      if (buts[0] + ca === buts[1] + cb) m.tab = tirsAuBut(etat, rng(etat.graine, 'match', m.id, 'tab'), dom, ext, evts, dernier);
    }
  }
  m.tempsAdditionnel = ajouts;
  const [bd, be] = buts;
  m.score = [bd, be];
  m.evenements = evts.sort((a, b) => instantEvenement(a) - instantEvenement(b));
  m.joue = true;
  if (garderConsignes && consignes.length) m.consignes = consignes.sort((a, b) => a.minute - b.minute);
  else delete m.consignes;

  // Notes, statistiques et état des joueurs.
  const r = rng(etat.graine, 'match', m.id, 'notes');
  m.notes = {};
  m.compos = { dom: Object.keys(dom.entree), ext: Object.keys(ext.entree) };
  for (const [e, bp, bc] of [[dom, bd, be], [ext, be, bd]] as [Equipe, number, number][]) {
    appliquerApresMatch(etat, r, m, e, bp, bc, dureeMatch);
  }
  for (const id of blesses) {
    const libelle = blesser(etat, etat.joueurs[id], rng(etat.graine, 'blessure', m.id, id), 'match');
    for (const ev of evts) if (ev.type === 'blessure' && ev.joueur === id) ev.libelle = libelle;
  }
  appliquerSuspensions(etat, m, [dom.club, ext.club]);
}

/** Suspensions : décompte pour les absents, puis sanctions de ce match (rouge direct 1 à 3 matchs, 2e jaune 1 match, cumul de jaunes). */
function appliquerSuspensions(etat: EtatJeu, m: Match, clubs: Club[]): void {
  for (const c of clubs) {
    for (const id of c.effectif) {
      const j = etat.joueurs[id];
      if (j?.suspension && j.suspension > 0) j.suspension--;
    }
  }
  const r = rng(etat.graine, 'match', m.id, 'suspensions');
  const jaunes = new Map<JoueurId, number>();
  const secondes = new Set<JoueurId>();
  for (const ev of m.evenements) {
    if (!ev.joueur || !etat.joueurs[ev.joueur]) continue;
    const j = etat.joueurs[ev.joueur];
    if (ev.type === 'jaune') { j.stats.jaunes = (j.stats.jaunes ?? 0) + 1; jaunes.set(ev.joueur, (jaunes.get(ev.joueur) ?? 0) + 1); }
    if (ev.type === 'rouge') {
      j.stats.rouges = (j.stats.rouges ?? 0) + 1;
      if (ev.secondeJaune) { secondes.add(ev.joueur); j.suspension = Math.max(j.suspension ?? 0, 1); }
      else j.suspension = Math.max(j.suspension ?? 0, r.choisirPondere([1, 2, 3], (n) => (n === 1 ? 70 : n === 2 ? 22 : 8)));
      const n = j.suspension ?? 1;
      actualiteSiHumain(etat, 'carton', `${j.nom} est expulsé${ev.secondeJaune ? ' (deuxième jaune)' : ''} et manquera ${n} match${n > 1 ? 's' : ''}.`, [ev.club]);
    }
  }
  for (const [id, n] of jaunes) {
    const j = etat.joueurs[id];
    // un deuxième jaune qui devient rouge n'entre pas dans le cumul
    const comptes = secondes.has(id) ? n - 1 : n;
    if (comptes <= 0) continue;
    j.cumulJaunes = (j.cumulJaunes ?? 0) + comptes;
    if (j.cumulJaunes >= DISCIPLINE.jaunesPourSuspension) {
      j.cumulJaunes = 0;
      j.suspension = Math.max(j.suspension ?? 0, 1);
      actualiteSiHumain(etat, 'carton', `${j.nom} est suspendu un match (cumul de cartons jaunes).`, j.clubId ? [j.clubId] : []);
    }
  }
}


function appliquerApresMatch(etat: EtatJeu, r: Rng, m: Match, e: Equipe, bp: number, bc: number, duree: number): void {
  const resultat = bp > bc ? 1 : bp < bc ? -1 : 0;
  const ids = Object.keys(e.entree);
  const moyenneEquipe = moyenne(ids.map((id) => etat.joueurs[id].note));
  const buts: Record<string, number> = {}, passes: Record<string, number> = {};
  for (const ev of m.evenements) {
    if (ev.type !== 'but' || ev.club !== e.club.id) continue;
    if (ev.joueur) buts[ev.joueur] = (buts[ev.joueur] ?? 0) + 1;
    if (ev.passeur) passes[ev.passeur] = (passes[ev.passeur] ?? 0) + 1;
  }
  const fatigueStyle = STYLES[e.club.tactique.style].fatigue;
  // minutes jouées sur 90 (ou 120) : le temps additionnel ne compte pas en plus, comme dans les statistiques officielles
  const minutesJouees = (id: JoueurId) => Math.max(1, Math.round(Math.min(duree, e.sortie[id] ?? duree) - Math.min(duree, e.entree[id])));
  for (const id of ids) {
    const j = etat.joueurs[id];
    const minutes = minutesJouees(id);
    const l = e.lignes[id];
    let note = 6.3 + 0.4 * resultat + 0.9 * (buts[id] ?? 0) + 0.5 * (passes[id] ?? 0) + (j.note - moyenneEquipe) / 20 + r.normal(0, 0.4);
    for (const ev of m.evenements) {
      if (ev.joueur !== id) continue;
      if (ev.type === 'jaune') note -= 0.2;
      else if (ev.type === 'rouge') note -= 1.2;
      else if (ev.type === 'penalty' && !ev.reussi) note -= 0.5;
    }
    if ((l === 'G' || l === 'D') && bc === 0) note += 0.5;
    if (l === 'G' || l === 'D') note += 0.2 - 0.25 * bc;
    note = borner(Math.round(note * 10) / 10, 3, 10);
    m.notes![id] = note;
    const s = j.stats;
    s.matchs++; s.minutes += minutes; s.buts += buts[id] ?? 0; s.passes += passes[id] ?? 0; s.sommeNotes += note;
    if (e.entree[id] === 0) s.titularisations++;
    const perte = (ENERGIE.perteMatch + fatigueStyle + (j.age > 30 ? 2 : 0)) * (minutes / 90) / j.traits.physique;
    j.energie = Math.max(0, j.energie - perte);
    j.forme = borner(j.forme * 0.7 + (note - 6.45) * 0.6, -3, 3);
    j.perf = j.perf * 0.85 + 0.15 * (note - 6.5);
  }
  // Temps de jeu et moral de tout l'effectif.
  const joues = new Set(ids);
  const seuilTitulaire = [...e.club.effectif].map((id) => etat.joueurs[id]?.note ?? 0).sort((a, b) => b - a)[10] ?? 0;
  for (const id of e.club.effectif) {
    const j = etat.joueurs[id];
    if (!j) continue;
    const minutes = joues.has(id) ? minutesJouees(id) : 0;
    const blesse = j.blessure && j.blessure.jusqua > etat.jour;
    if (!blesse) j.tempsJeu = j.tempsJeu * 0.88 + 0.12 * Math.min(1, minutes / 90);
    j.moral = borner(j.moral + 2 * resultat + (joues.has(id) ? 0.5 : 0) - (!joues.has(id) && !blesse && j.note >= seuilTitulaire ? 1.5 : 0), 5, 100);
    if (!joues.has(id)) j.forme *= 0.92;
  }
}
