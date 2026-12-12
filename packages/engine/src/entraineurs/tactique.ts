/**
 * Décisions en match des entraîneurs de l'ordinateur (lot 2). Les clubs humains et les clubs sans entraîneur
 * n'en prennent pas : ils gardent les changements automatiques habituels.
 *
 * - Avant le match : style choisi d'après le rapport de force perçu (`styleAvantMatch`).
 * - Pendant le match, à quelques points de décision (46, 58, 68, 76, 84 ; 91 et 106 en prolongation) :
 *   - choix tactique : « ne rien changer » est comparé à quelques options adaptées au contexte (style, formation,
 *     remplacement offensif, renfort du milieu ou de la défense, réorganisation après un rouge). Chaque option est
 *     évaluée par les points qu'elle rapporte en moyenne d'ici la fin, avec les forces et la loi de Poisson de la
 *     simulation : le coach ne choisit donc jamais une option absurde, seulement parfois une moins bonne ;
 *   - rotation : remplacements poste pour poste des titulaires les plus fatigués (≈ 3 par match, comme avant).
 * - La compétence règle la qualité : lecture du rapport de force, bruit d'évaluation, réaction tardive, erreurs
 *   (mauvais remplaçant, sortant peu pertinent, option moins bonne), réserve d'un changement pour les blessures.
 *
 * Fonctions déterministes : tout tirage vient du `Rng` passé par la simulation (clé propre à chaque point).
 */
import { besoinsFormation, forceEquipe, lignesDesTitulaires, noteEffective, ordonnerOnze, ORDRE_LIGNES, type Force } from '../club/compo';
import { lambdas, poissonPmf } from '../match/poisson';
import { ENERGIE, MATCH, STYLES } from '../reglages';
import { borner, type Rng } from '../rng';
import type { ClubId, CompId, EtatJeu, Formation, JoueurId, Ligne, Match, Style } from '../types';

// ───────────────────────── Réglages ─────────────────────────

/** Points de décision en temps réglementaire, puis en prolongation. */
export const POINTS_DECISION = [46, 58, 68, 76, 84];
export const POINTS_PROLONGATION = [91, 106];
/** Points où le coach fait tourner son effectif (remplacements de fatigue). */
const POINTS_ROTATION = [58, 68, 76, 84];
/** Part des remplacements de rotation faits à chaque point (cumulée). */
const PART_ROTATION: Record<number, number> = { 58: 0.25, 68: 0.55, 76: 0.85, 84: 1 };
const PART_ROTATION_PRESSE: Record<number, number> = { 58: 0.7, 68: 1, 76: 1, 84: 1 };
/** Énergie estimée sous laquelle un joueur est remplacé en priorité. */
const SEUIL_EPUISE = 45;
/** Un titulaire n'est pas remplacé par un remplaçant bien moins bon, sauf s'il est épuisé. */
const ECART_ROTATION_MAX = 12;
/** Coût d'un changement tactique et d'un remplacement (points attendus) : évite de tout changer pour rien. */
const COUT_TACTIQUE = 0.004;
const COUT_REMPLACEMENT = 0.003;
/** Temps additionnel attendu après la dernière minute réglementaire (90e, 120e). */
const AJOUT_ATTENDU: Record<number, number> = { 90: 4, 120: 1.5 };

/** Probabilité d'une erreur dans une action décidée (0 à partir de 70). */
export function probaErreur(competence: number): number {
  return borner((70 - competence) / 150, 0, 0.25);
}

/** Probabilité de ne pas réagir à un point de décision (réaction tardive). */
export function probaRetard(competence: number): number {
  return borner((75 - competence) / 100, 0, 0.35);
}

/** Erreur type de lecture du rapport de force (points de force). */
export function sigmaPerception(competence: number): number {
  return (100 - competence) / 12;
}

/** Bruit sur l'évaluation des options (points attendus). */
export function bruitEvaluation(competence: number): number {
  return 0.0005 * (100 - competence);
}

// ───────────────────────── Types ─────────────────────────

/** Ce que la simulation retient d'un entraîneur pour le match. */
export interface CoachMatch { competence: number; style: Style }

/** Mémoire du coach pendant le match (tirée avant le coup d'envoi). */
export interface MemoireCoach {
  /** erreur de lecture du rapport de force, constante sur le match (points de force, + = surestime son équipe) */
  perception: number;
  /** remplacements de rotation prévus sur le match */
  rotation: number;
  /** coach peu compétent qui grille ses changements avant la 70e */
  presse: boolean;
  /** expulsions déjà prises en compte */
  exclusVus: number;
}

/** État d'une équipe au moment d'une décision. */
export interface EquipeCoach {
  club: ClubId;
  formation: Formation;
  style: Style;
  /** joueurs sur le terrain */
  surLeTerrain: JoueurId[];
  /** ligne jouée par chaque joueur */
  lignes: Record<JoueurId, Ligne>;
  /** remplaçants pas encore entrés */
  banc: JoueurId[];
  /** instant d'entrée de chaque joueur (0 : titulaire) */
  entree: Record<JoueurId, number>;
  changements: number;
  exclus: number;
  /** bonus de l'entraîneur, déjà compris dans `force` */
  bonus: number;
  force: Force;
  /** `force` correspond aux joueurs sur le terrain (aucun remplacement depuis son calcul) : on évite de la recalculer */
  forceAJour?: boolean;
}

export interface ContexteCoach {
  /** minute du point de décision */
  minute: number;
  /** dernière minute réglementaire du match en cours (90, ou 120 en prolongation) */
  fin: number;
  /** buts pour − buts contre (score cumulé avec l'aller en match retour) */
  ecart: number;
  /** le nul ne suffit pas à départager (prolongation ou tirs au but) */
  elimination: boolean;
  neutre: boolean;
  domicile: boolean;
  /** match à enjeu (finale, retour, fin de championnat serrée) */
  importance: boolean;
  equipe: EquipeCoach;
  adverse: Force;
}

export interface Remplacement { sort: JoueurId; entre: JoueurId; motif: 'tactique' | 'fatigue' }

export type ErreurCoach = 'remplacant' | 'sortant' | 'option' | 'rotation' | 'style';

export interface DecisionCoach {
  minute: number;
  formation: Formation;
  style: Style;
  /** onze à aligner, dans l'ordre de la formation, quand la tactique change ; null : simple rotation */
  titulaires: JoueurId[] | null;
  remplacements: Remplacement[];
  /** erreurs commises à ce point (pour les tests et le journal) */
  erreurs: ErreurCoach[];
  /** résumé lisible du choix tactique (vide pour une simple rotation) */
  texte: string;
}

// ───────────────────────── Évaluation ─────────────────────────

/**
 * Points attendus d'ici la fin : 3 / 1 / 0, et 1,5 pour un nul quand il faut un vainqueur (prolongation ou tirs
 * au but, à pile ou face). `la`, `lb` : buts attendus sur un match entier ; `restant` : minutes à jouer.
 */
export function pointsAttendus(ecart: number, la: number, lb: number, restant: number, elimination: boolean): number {
  const ma = la * restant / MATCH.minutesMoyennes, mb = lb * restant / MATCH.minutesMoyennes;
  const K = 7;
  const pa: number[] = [poissonPmf(ma, 0)], pb: number[] = [poissonPmf(mb, 0)];
  for (let k = 1; k <= K; k++) { pa.push(pa[k - 1] * ma / k); pb.push(pb[k - 1] * mb / k); }
  const nul = elimination ? 1.5 : 1;
  let u = 0;
  for (let a = 0; a <= K; a++) {
    for (let b = 0; b <= K; b++) {
      const d = ecart + a - b;
      u += pa[a] * pb[b] * (d > 0 ? 3 : d === 0 ? nul : 0);
    }
  }
  return u;
}

/** Force d'un onze rangé dans l'ordre d'une formation : le même calcul que la simulation après une intervention. */
export function forceDuOnze(etat: EtatJeu, ordre: JoueurId[], formation: Formation, style: Style, exclus: number, bonus: number): Force {
  const lf = lignesFormation(formation);
  const f = exclus > 0
    ? forceEquipe(etat, ordre, formation, style, ordre.map((id, i) => lf[i] ?? etat.joueurs[id].ligne), exclus)
    : forceEquipe(etat, ordre, formation, style);
  return { att: f.att + bonus, def: f.def + bonus, moyenne: f.moyenne };
}

/**
 * Range les joueurs dans l'ordre d'une formation (G, D, M, A) : chacun à sa ligne naturelle s'il y a de la place
 * (les meilleurs d'abord), les autres là où ils jouent le mieux. Plus rapide que `ordonnerOnze`, qui sert en
 * infériorité numérique (il faut alors déplacer plusieurs joueurs).
 */
export function rangerOnze(etat: EtatJeu, ids: JoueurId[], formation: Formation, exclus = 0): JoueurId[] {
  if (exclus > 0) return ordonnerOnze(etat, ids, formation);
  const besoins = besoinsFormation(formation);
  const parLigne: Record<Ligne, JoueurId[]> = { G: [], D: [], M: [], A: [] };
  const restants: JoueurId[] = [];
  const tri = [...ids].sort((a, b) => etat.joueurs[b].note - etat.joueurs[a].note);
  let place = ids.length;
  const besoin: Record<Ligne, number> = { G: 0, D: 0, M: 0, A: 0 };
  for (const l of ORDRE_LIGNES) { besoin[l] = Math.min(besoins[l], place); place -= besoin[l]; }
  for (const id of tri) {
    const l = etat.joueurs[id].ligne;
    if (parLigne[l].length < besoin[l]) parLigne[l].push(id); else restants.push(id);
  }
  for (const l of ORDRE_LIGNES) {
    while (parLigne[l].length < besoin[l] && restants.length) {
      let k = 0, mieux = -Infinity;
      restants.forEach((id, i) => { const v = noteEffective(etat.joueurs[id], l); if (v > mieux) { mieux = v; k = i; } });
      parLigne[l].push(restants.splice(k, 1)[0]);
    }
  }
  return [...parLigne.G, ...parLigne.D, ...parLigne.M, ...parLigne.A, ...restants];
}

/** Énergie estimée d'un joueur à l'instant donné (il s'use pendant le match). */
export function energieEstimee(etat: EtatJeu, id: JoueurId, entree: number, instant: number): number {
  const j = etat.joueurs[id];
  return j.energie - ENERGIE.perteMatch * (Math.max(0, instant - entree) / 90) / j.traits.physique;
}

interface Option {
  formation: Formation;
  style: Style;
  ordre: JoueurId[];
  remplacements: Remplacement[];
  u: number;
}

// ───────────────────────── Avant le match ─────────────────────────

/** Mémoire du coach pour ce match (tirage `match`, id, `coach-avant`, club). */
export function preparerCoach(coach: CoachMatch, r: Rng): MemoireCoach {
  const perception = r.normal(0, sigmaPerception(coach.competence));
  const presse = coach.competence < 50 && r.chance(0.2);
  const rotation = presse ? 5 : r.entier(2, 4);
  return { perception, rotation, presse, exclusVus: 0 };
}

/**
 * Style de départ. `rForce` : avantage de force réel (points, positif = plus fort), lu avec l'erreur de perception
 * du coach. Favori net : offensif ; outsider net (ou un peu moins net dans un match à enjeu) : défensif ;
 * sinon le style préféré du coach une fois sur trois, l'équilibre sinon. Un coach faible se trompe parfois
 * d'un cran (moins ambitieux en favori, plus ouvert en outsider).
 */
export function styleAvantMatch(coach: CoachMatch, memoire: MemoireCoach, rForce: number, domicile: boolean, neutre: boolean, importance: boolean, r: Rng): { style: Style; erreur: boolean } {
  const lu = rForce + (neutre ? 0 : domicile ? 1.5 : -1.5) + memoire.perception;
  let style: Style;
  if (lu >= 4 && coach.style !== 'defensif') style = 'offensif';
  else if ((lu <= -4 || (importance && lu <= -2)) && coach.style !== 'offensif') style = 'defensif';
  else style = r.chance(0.3) ? coach.style : 'equilibre';
  if (!r.chance(probaErreur(coach.competence))) return { style, erreur: false };
  // un cran dans le mauvais sens
  const versDefense = lu >= 0;
  if (style === 'offensif') style = 'equilibre';
  else if (style === 'defensif') style = 'equilibre';
  else style = versDefense ? 'defensif' : 'offensif';
  return { style, erreur: true };
}

// ───────────────────────── Pendant le match ─────────────────────────

const RANG_LIGNE: Record<Ligne, number> = { G: 0, D: 1, M: 2, A: 3 };
const LIGNES_FORMATION = new Map<Formation, Ligne[]>();
function lignesFormation(f: Formation): Ligne[] {
  let l = LIGNES_FORMATION.get(f);
  if (!l) { l = lignesDesTitulaires(f); LIGNES_FORMATION.set(f, l); }
  return l;
}

/**
 * Travail d'une décision (une instance par point de décision) : notes effectives en cache, options tactiques.
 * Une classe plutôt que des fonctions imbriquées : la décision est prise des milliers de fois par journée.
 */
class Reflexion {
  readonly e: EquipeCoach;
  readonly m: number;
  readonly options: Option[] = [];
  readonly ordreActuel: JoueurId[];
  /** style à ne jamais choisir (à contre-sens du score) */
  readonly interdit: Style | null;
  private readonly notes: Partial<Record<Ligne, Map<JoueurId, number>>> = {};
  private readonly restant: number;
  private readonly facteur: number;

  constructor(readonly etat: EtatJeu, readonly ctx: ContexteCoach, readonly coach: CoachMatch, memoire: MemoireCoach, readonly nouvelExclu: boolean) {
    this.e = ctx.equipe;
    this.m = ctx.minute;
    this.restant = ctx.fin - ctx.minute + 1 + (AJOUT_ATTENDU[ctx.fin] ?? 2);
    this.facteur = Math.exp(memoire.perception / MATCH.diviseur);
    const lignes = this.e.lignes;
    this.ordreActuel = [...this.e.surLeTerrain].sort((a, b) => RANG_LIGNE[lignes[a]] - RANG_LIGNE[lignes[b]]);
    // jamais à contre-sens : pas d'attaque à outrance quand on mène en fin de match, pas de repli quand on est mené
    this.interdit = ctx.ecart > 0 && ctx.minute >= 68 ? 'offensif' : ctx.ecart < 0 && ctx.minute >= 58 ? 'defensif' : null;
  }

  /** Note effective (en cache le temps de la décision). */
  note(id: JoueurId, l: Ligne): number {
    const c = (this.notes[l] ??= new Map());
    let v = c.get(id);
    if (v === undefined) { v = noteEffective(this.etat.joueurs[id], l); c.set(id, v); }
    return v;
  }

  /** Points attendus d'ici la fin avec cette force (lue avec l'erreur de perception du coach). */
  utilite(f: Force): number {
    const c = this.ctx;
    if (c.domicile || c.neutre) {
      const [la, lb] = lambdas(f, c.adverse, c.neutre);
      return pointsAttendus(c.ecart, la * this.facteur, lb / this.facteur, this.restant, c.elimination);
    }
    const [lb, la] = lambdas(c.adverse, f, c.neutre);
    return pointsAttendus(c.ecart, la * this.facteur, lb / this.facteur, this.restant, c.elimination);
  }

  ajouter(formation: Formation, styles: Style[], onze: JoueurId[], remplacements: Remplacement[]): void {
    const e = this.e;
    const tel = formation === e.formation && !remplacements.length && !this.nouvelExclu;
    const ordre = tel ? this.ordreActuel : rangerOnze(this.etat, onze, formation, e.exclus);
    for (let i = 0; i < styles.length; i++) {
      const style = styles[i];
      if (styles.indexOf(style) !== i) continue;
      if (style === this.interdit && style !== e.style) continue;
      if (tel && style === e.style) continue;
      this.options.push({ formation, style, ordre, remplacements, u: 0 });
    }
  }

  ligne(l: Ligne, sortables = false): JoueurId[] {
    const e = this.e;
    const res: JoueurId[] = [];
    // on ne fait pas ressortir un joueur entré en jeu
    for (const id of e.surLeTerrain) if (e.lignes[id] === l && (!sortables || e.entree[id] === 0)) res.push(id);
    return res;
  }

  plusFaible(ids: JoueurId[]): JoueurId | null {
    let res: JoueurId | null = null, min = Infinity;
    for (const id of ids) { const v = this.note(id, this.e.lignes[id]); if (v < min) { min = v; res = id; } }
    return res;
  }

  /** Remplaçants de cette ligne (naturelle), du meilleur au moins bon. */
  banc(l: Ligne): JoueurId[] {
    const res = this.e.banc.filter((id) => this.etat.joueurs[id].ligne === l);
    if (res.length > 1) res.sort((a, b) => this.note(b, l) - this.note(a, l));
    return res;
  }

  sans(sortants: JoueurId[], entrants: JoueurId[]): JoueurId[] {
    return this.e.surLeTerrain.filter((id) => !sortants.includes(id)).concat(entrants);
  }

  /** Options tactiques adaptées au contexte (le « ne rien changer » est évalué à part). */
  construireOptions(dispo: number): void {
    const { e, m, ctx } = this;
    // 1. le style seul
    for (const s of STYLES_LISTE) if (s !== e.style) this.ajouter(e.formation, [s], e.surLeTerrain, []);

    // 2. après un rouge : se réorganiser (formation), et sortir un attaquant pour un défenseur ou un milieu
    if (this.nouvelExclu) {
      const repli: Style = ctx.ecart >= 0 ? 'defensif' : e.style;
      for (const f of FORMATIONS_REPLI) this.ajouter(f, [e.style, repli], e.surLeTerrain, []);
      const att = this.ligne('A', true);
      const sortant = this.plusFaible(att);
      if (dispo >= 1 && this.ligne('A').length >= 2 && sortant) {
        for (const [l, fs] of REMPLACEMENTS_REPLI) {
          const entrant = this.banc(l)[0];
          if (!entrant) continue;
          const rp: Remplacement[] = [{ sort: sortant, entre: entrant, motif: 'tactique' }];
          const onze = this.sans([sortant], [entrant]);
          for (const f of fs) this.ajouter(f, [e.style, repli], onze, rp);
        }
      }
      return;
    }
    if (m >= 91) return;

    // 3. mené : plus d'attaquants (un milieu sort : 4-3-3 ; un défenseur sort : 3-5-2)
    if (ctx.ecart < 0 && m >= 68 && dispo >= 1) {
      const attaquants = this.banc('A');
      if (attaquants.length) {
        const mil = this.ligne('M').length >= 3 ? this.plusFaible(this.ligne('M', true)) : null;
        const def = this.ligne('D').length >= 4 ? this.plusFaible(this.ligne('D', true)) : null;
        if (mil) this.ajouter('4-3-3', [e.style, 'offensif'], this.sans([mil], [attaquants[0]]), [{ sort: mil, entre: attaquants[0], motif: 'tactique' }]);
        if (def) this.ajouter('3-5-2', [e.style, 'offensif'], this.sans([def], [attaquants[0]]), [{ sort: def, entre: attaquants[0], motif: 'tactique' }]);
        // mené de deux buts ou plus en fin de match : tout pour l'attaque
        if (ctx.ecart <= -2 && m >= 84 && dispo >= 2 && attaquants.length >= 2 && mil && def) {
          this.ajouter('4-3-3', ['offensif'], this.sans([mil, def], [attaquants[0], attaquants[1]]), [
            { sort: mil, entre: attaquants[0], motif: 'tactique' }, { sort: def, entre: attaquants[1], motif: 'tactique' },
          ]);
        }
      }
    }

    // 4. mène : renforcer le milieu ou la défense (l'attaquant le plus fatigué sort) ; un coach offensif attend la fin
    const tot = this.coach.style === 'offensif' ? 84 : ctx.importance || this.coach.style === 'defensif' ? 68 : 76;
    if (ctx.ecart > 0 && m >= tot && dispo >= 1) {
      let sortant: JoueurId | null = null, min = Infinity;
      for (const id of this.ligne('A', true)) { const en = energieEstimee(this.etat, id, e.entree[id], m); if (en < min) { min = en; sortant = id; } }
      if (sortant) {
        for (const [l, f] of REMPLACEMENTS_PRUDENTS) {
          const entrant = this.banc(l)[0];
          if (entrant) this.ajouter(f, [e.style, 'defensif'], this.sans([sortant], [entrant]), [{ sort: sortant, entre: entrant, motif: 'tactique' }]);
        }
      }
    }
  }
}

const STYLES_LISTE = Object.keys(STYLES) as Style[];
const FORMATIONS_REPLI: Formation[] = ['4-4-2', '4-5-1', '5-3-2', '4-3-3'];
const REMPLACEMENTS_REPLI: [Ligne, Formation[]][] = [['D', ['4-4-2', '5-3-2']], ['M', ['4-4-2', '4-5-1']]];
const REMPLACEMENTS_PRUDENTS: [Ligne, Formation][] = [['M', '4-5-1'], ['D', '5-3-2']];

/**
 * Décision du coach à un point de décision : `null` s'il ne change rien. Les remplacements respectent les cinq
 * changements, ne concernent que des joueurs sur le terrain (sortants) et des remplaçants pas encore entrés.
 */
export function deciderCoach(etat: EtatJeu, ctx: ContexteCoach, coach: CoachMatch, memoire: MemoireCoach, r: Rng): DecisionCoach | null {
  const e = ctx.equipe;
  const comp = coach.competence;
  const m = ctx.minute;
  const erreurs: ErreurCoach[] = [];
  const nouvelExclu = e.exclus > memoire.exclusVus;
  memoire.exclusVus = e.exclus;
  const rotationPossible = m === 46 || POINTS_ROTATION.includes(m);

  // ── choix tactique ──
  let choix: Option | null = null;
  let x: Reflexion | null = null;
  // rien à changer : 0-0 à la mi-temps, ou match plié (3 buts d'écart) ; un rouge fait toujours réagir ;
  // sinon, un coach lent laisse parfois passer le point
  const calme = !nouvelExclu && ((m === 46 && ctx.ecart === 0 && !ctx.importance) || Math.abs(ctx.ecart) >= 3);
  if (!calme && (nouvelExclu || !r.chance(probaRetard(comp) * (ctx.importance ? 0.5 : 1)))) {
    x = new Reflexion(etat, ctx, coach, memoire, nouvelExclu);
    const reserve = m < 80 && !memoire.presse && !(ctx.ecart < 0 && m >= 76) ? 1 : 0;
    x.construireOptions(5 - e.changements - reserve);
    const uRien = x.utilite(e.force);
    const bruit = bruitEvaluation(comp);
    let meilleur = uRien + r.normal(0, bruit);
    // la force ne dépend du style que par un décalage : un seul calcul par onze rangé
    const bases = new Map<JoueurId[], Force>();
    if (e.forceAJour && e.exclus === 0) bases.set(x.ordreActuel, { att: e.force.att - STYLES[e.style].att, def: e.force.def - STYLES[e.style].def, moyenne: e.force.moyenne });
    for (const o of x.options) {
      let b = bases.get(o.ordre);
      if (!b) { b = forceDuOnze(etat, o.ordre, o.formation, 'equilibre', e.exclus, e.bonus); bases.set(o.ordre, b); }
      o.u = x.utilite({ att: b.att + STYLES[o.style].att, def: b.def + STYLES[o.style].def, moyenne: b.moyenne })
        - COUT_TACTIQUE - COUT_REMPLACEMENT * o.remplacements.length;
      const note = o.u + r.normal(0, bruit);
      if (note > meilleur) { meilleur = note; choix = o; }
    }
    if (choix && r.chance(probaErreur(comp))) choix = degrader(etat, ctx, choix, x.options, uRien, r, erreurs);
    // une « décision » qui ne change rien de visible (formation, style, remplacement ou poste) n'en est pas une
    if (choix && !texteDecision(etat, e, choix)) choix = null;
  }

  // ── rotation (remplacements de fatigue, poste pour poste) ──
  const rotation: Remplacement[] = [];
  if (rotationPossible) {
    const nTactique = choix ? choix.remplacements.length : 0;
    const reserve = m < 80 && !memoire.presse ? 1 : 0;
    const part = (memoire.presse ? PART_ROTATION_PRESSE : PART_ROTATION)[m] ?? 0;
    const cible = Math.round(memoire.rotation * part) - e.changements - nTactique;
    let n = Math.min(2, 5 - e.changements - nTactique - reserve);
    // titulaires de champ encore là, du plus fatigué au plus frais
    const fatigues: { id: JoueurId; en: number }[] = [];
    let epuises = 0;
    for (const id of e.surLeTerrain) {
      if (e.entree[id] !== 0 || e.lignes[id] === 'G' || choix?.remplacements.some((rp) => rp.sort === id)) continue;
      const en = energieEstimee(etat, id, 0, m);
      if (en < SEUIL_EPUISE) epuises++;
      fatigues.push({ id, en });
    }
    n = Math.min(n, Math.max(epuises, cible));
    if (n > 0) {
      fatigues.sort((a, b) => a.en - b.en);
      x ??= new Reflexion(etat, ctx, coach, memoire, nouvelExclu);
      const banc = e.banc.filter((id) => !choix?.remplacements.some((rp) => rp.entre === id));
      const lf = choix ? lignesFormation(choix.formation) : null;
      for (let i = 0; i < fatigues.length && n > 0 && banc.length; i++) {
        let k = i;
        // erreur : ce n'est pas le plus fatigué qui sort
        if (i === 0 && fatigues.length > 2 && r.chance(probaErreur(comp))) { k = r.entier(1, Math.min(3, fatigues.length - 1)); erreurs.push('rotation'); }
        const f = fatigues[k];
        if (rotation.some((rp) => rp.sort === f.id)) continue;
        const l = (choix ? lf![choix.ordre.indexOf(f.id)] : e.lignes[f.id]) ?? etat.joueurs[f.id].ligne;
        let entrant = banc[0];
        for (const id of banc) if (x.note(id, l) > x.note(entrant, l)) entrant = id;
        if (f.en >= SEUIL_EPUISE && x.note(entrant, l) < x.note(f.id, l) - ECART_ROTATION_MAX) continue;
        rotation.push({ sort: f.id, entre: entrant, motif: 'fatigue' });
        banc.splice(banc.indexOf(entrant), 1);
        n--;
      }
    }
  }

  if (!choix && !rotation.length) return null;
  const c = choix as Option | null;
  return {
    minute: m,
    formation: c?.formation ?? e.formation,
    style: c?.style ?? e.style,
    // la rotation remplace poste pour poste : l'entrant prend la place du sortant dans le onze
    titulaires: c ? c.ordre.map((id) => rotation.find((rp) => rp.sort === id)?.entre ?? id) : null,
    remplacements: [...(c?.remplacements ?? []), ...rotation],
    erreurs,
    texte: c ? texteDecision(etat, e, c) : '',
  };
}

/** Erreur d'un coach : l'action décidée est dégradée (sans jamais devenir absurde). */
function degrader(etat: EtatJeu, ctx: ContexteCoach, choix: Option, evaluees: Option[], uRien: number, r: Rng, erreurs: ErreurCoach[]): Option {
  const e = ctx.equipe;
  const J = (id: JoueurId) => etat.joueurs[id];
  const type = r.entier(0, 2);
  const rp = choix.remplacements[0];
  if (type === 0 && rp) {
    // remplaçant mal choisi : le 2e ou le 3e de sa ligne sur le banc
    const l = J(rp.entre).ligne;
    const autres = e.banc.filter((id) => J(id).ligne === l && id !== rp.entre && !choix.remplacements.some((x) => x.entre === id))
      .sort((a, b) => noteEffective(J(b), l) - noteEffective(J(a), l)).slice(0, 2);
    if (autres.length) {
      const entre = r.choisir(autres);
      erreurs.push('remplacant');
      return remplacerDansOption(etat, e, choix, rp.entre, entre, rp.sort, rp.sort);
    }
  }
  if (type === 1 && rp) {
    // sortant peu pertinent : un autre joueur de champ que celui qu'il fallait sortir
    const autres = e.surLeTerrain.filter((id) => e.lignes[id] !== 'G' && e.entree[id] === 0 && id !== rp.sort && !choix.remplacements.some((x) => x.sort === id));
    if (autres.length) {
      const sort = r.choisir(autres);
      erreurs.push('sortant');
      return remplacerDansOption(etat, e, choix, rp.entre, rp.entre, rp.sort, sort);
    }
  }
  // option moins bonne (la 2e de la liste, si elle vaut mieux que ne rien faire), sinon un style mal dosé
  const triees = evaluees.filter((o) => o !== choix).sort((a, b) => b.u - a.u);
  if (triees[0] && triees[0].u > uRien - 0.02) { erreurs.push('option'); return triees[0]; }
  erreurs.push('style');
  return { ...choix, style: choix.style === 'equilibre' ? e.style : 'equilibre' };
}

function remplacerDansOption(etat: EtatJeu, e: EquipeCoach, o: Option, entreAvant: JoueurId, entre: JoueurId, sortAvant: JoueurId, sort: JoueurId): Option {
  const ids = o.ordre.map((id) => (id === entreAvant ? entre : id === sort ? sortAvant : id));
  const remplacements = o.remplacements.map((x) => (x.entre === entreAvant && x.sort === sortAvant ? { ...x, entre, sort } : x));
  return { ...o, ordre: rangerOnze(etat, ids, o.formation, e.exclus), remplacements };
}

const LIBELLE_STYLE: Record<Style, string> = { offensif: "joue l'attaque", equilibre: "revient à l'équilibre", defensif: 'ferme le jeu' };

const NOMBRES: Record<number, string> = { 9: 'neuf', 10: 'dix', 8: 'huit' };
const LIBELLE_POSTE: Record<Ligne, string> = { G: 'dans les buts', D: 'en défense', M: 'au milieu', A: 'en attaque' };

/**
 * Résumé précis de ce qui change : formation, style, remplacements, et à formation inchangée les joueurs qui
 * changent de ligne (par exemple après un rouge). Chaîne vide si rien ne change.
 */
function texteDecision(etat: EtatJeu, e: EquipeCoach, o: Option): string {
  const parts: string[] = [];
  if (o.formation !== e.formation) parts.push(`passe en ${o.formation}`);
  if (o.style !== e.style) parts.push(LIBELLE_STYLE[o.style]);
  for (const rp of o.remplacements) parts.push(`${etat.joueurs[rp.entre]?.nom ?? '?'} remplace ${etat.joueurs[rp.sort]?.nom ?? '?'}`);
  if (o.formation === e.formation) {
    const lf = lignesFormation(o.formation);
    const entrants = new Set(o.remplacements.map((rp) => rp.entre));
    const forme = (ls: Ligne[]) => (['D', 'M', 'A'] as Ligne[]).map((l) => ls.filter((x) => x === l).length).join('-');
    const avant = forme(e.surLeTerrain.map((id) => e.lignes[id]));
    const apres = forme(lf.slice(0, o.ordre.length));
    // à formation inchangée, un onze réduit (rouge) se replace : le dessin change
    if (avant !== apres) parts.push(`se replace en ${apres}${o.ordre.length < 11 ? ` à ${NOMBRES[o.ordre.length] ?? o.ordre.length}` : ''}`);
    const deplaces = avant !== apres ? [] : o.ordre.filter((id, i) => !entrants.has(id) && e.lignes[id] !== undefined && e.lignes[id] !== lf[i]);
    const poste = (id: JoueurId) => `${etat.joueurs[id]?.nom ?? '?'} passe ${LIBELLE_POSTE[lf[o.ordre.indexOf(id)]]}`;
    if (deplaces.length === 1 || deplaces.length === 2) for (const id of deplaces) parts.push(poste(id));
    else if (deplaces.length > 2) parts.push(`${deplaces.length} joueurs changent de poste`);
  }
  const t = parts.join(', ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// ───────────────────────── Enjeu du match ─────────────────────────

interface Instantane { jour: number; ligues: Map<CompId, { pts: Map<ClubId, number>; j: Map<ClubId, number>; ordre: ClubId[] }> }
const instantanes = new WeakMap<EtatJeu, Instantane>();

/**
 * Classement d'un championnat au début de la journée (avant ses matchs du jour) : l'enjeu d'un match ne dépend pas
 * de l'ordre dans lequel la journée est jouée, et le rejeu d'un match du humain ne change rien aux autres.
 * À appeler pour chaque match, avant de le jouer.
 */
export function noterClassementDuJour(etat: EtatJeu, m: Match): void {
  const comp = etat.competitions[m.comp];
  if (!comp || comp.type !== 'championnat') return;
  let inst = instantanes.get(etat);
  if (!inst || inst.jour !== etat.jour) { inst = { jour: etat.jour, ligues: new Map() }; instantanes.set(etat, inst); }
  if (inst.ligues.has(comp.id)) return;
  inst.ligues.set(comp.id, {
    pts: new Map(comp.classement.map((l) => [l.club, l.pts])),
    j: new Map(comp.classement.map((l) => [l.club, l.j])),
    ordre: comp.classement.map((l) => l.club),
  });
}

/** Match à enjeu pour ce club : finale, match retour, ou fin de championnat (6 journées) à 3 points d'un titre ou d'une relégation. */
export function matchImportant(etat: EtatJeu, m: Match, club: ClubId): boolean {
  if (m.tour === 'Finale' || m.aller) return true;
  const comp = etat.competitions[m.comp];
  if (!comp || comp.type !== 'championnat') return false;
  const c = instantanes.get(etat)?.ligues.get(comp.id);
  if (!c || instantanes.get(etat)!.jour !== etat.jour) return false;
  const n = c.ordre.length;
  const restantes = 2 * (n - 1) - (c.j.get(club) ?? 0);
  if (restantes > 6) return false;
  const pts = c.pts.get(club) ?? 0;
  const ptsRang = (rang: number) => c.pts.get(c.ordre[rang - 1]) ?? 0;
  if (ptsRang(1) - pts <= 3) return true;
  const releg = comp.zones.find((z) => z.type === 'relegation');
  if (releg && releg.de > 1 && releg.de <= n) {
    const rang = c.ordre.indexOf(club) + 1;
    if (rang >= releg.de ? ptsRang(releg.de - 1) - pts <= 3 : pts - ptsRang(releg.de) <= 3) return true;
  }
  return false;
}
