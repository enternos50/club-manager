/**
 * Scénario d'un match en 2D : une simulation déterministe des 22 joueurs ET du ballon, enregistrée pas à pas.
 *
 * Le moteur a déjà décidé du match : buts, occasions, arrêts, poteaux, changements, chacun avec sa minute, et la
 * note de chaque joueur. Ici on met tout cela en scène : le ballon ne bouge que par de vraies actions de vrais
 * joueurs (conduite, passe, duel, tir) à partir de leurs positions réelles ; les chances du moteur sont amenées
 * par une construction de jeu qui se termine exactement par ce tir. Le jeu généré ne produit jamais de but.
 * L'écran n'a plus qu'à relire (interpoler) les positions enregistrées.
 *
 * Unités : terrain de 105 × 68 m (lignes à 2 m du bord) ; temps en secondes réelles (4 min par mi-temps).
 */
import { attribut, type Club, type EtatJeu, type EvenementMatch, type Joueur, type Ligne, type Match } from '@club-manager/engine';

export const LONGUEUR = 105;
export const LARGEUR = 68;
/** Secondes réelles par minute de match : 4 minutes réelles pour 45 minutes. */
export const SEC_PAR_MINUTE = 240 / 45;
export const MI_TEMPS = 45 * SEC_PAR_MINUTE;
/** Pas de la simulation (secondes). */
export const DT = 0.1;

export type Point = [number, number];

/** État du ballon enregistré à chaque pas. */
export const BALLE = { PORTE: 0, PASSE: 1, TIR: 2, LIBRE: 3, ARRET: 4 } as const;

export type TypeStat = 'passeOk' | 'passeKo' | 'dribOk' | 'dribKo' | 'tacle' | 'inter' | 'defKo' | 'tir' | 'but' | 'passeD' | 'arret';
export interface StatJoueur { t: number; id: string; type: TypeStat }

export interface Disposition {
  /** à partir de cet instant (secondes) */
  t: number;
  /** onze, dans l'ordre des postes (gardien, défense, milieu, attaque), de gauche à droite */
  titulaires: string[];
  /** ancrage de chaque poste : x (0 = propre but, 1 = but adverse), y (0 = gauche en attaquant, 1 = droite) */
  ancres: Point[];
  lignes: Ligne[];
}

export interface EquipeScene {
  club: Club;
  /** disposition de départ, puis une par changement de tactique en direct */
  phases: Disposition[];
  couleurs: [string, string];
}

export interface Fait { t: number; texte: string; type: EvenementMatch['type'] }

export interface Exclusion {
  /** instant où le joueur disparaît du onze */
  t: number;
  equipe: 0 | 1;
  id: string;
  /** départ et arrivée de sa marche vers la ligne de touche (renseignés quand la simulation l'a retiré) */
  de: Point | null;
  vers: Point | null;
  /** instant de départ de la marche */
  t0: number;
}

export interface Scenario {
  equipes: [EquipeScene, EquipeScene];
  /** remplacements : à partir de t, `entre` prend la place de `sort` */
  changements: { t: number; equipe: 0 | 1; entre: string; sort: string }[];
  faits: Fait[];
  /** buts marqués : instant où le ballon est au fond, buteur, passeur décisif, sur penalty ou non */
  buts: { t: number; equipe: 0 | 1; id?: string; passeur?: string; penalty?: boolean }[];
  /** joueurs expulsés : sortent du terrain à `t` (le onze passe à dix), puis quittent la pelouse en marchant */
  exclusions: Exclusion[];
  /** cartons montrés : affichés au-dessus du joueur pendant ~2 s */
  cartons: { t: number; equipe: 0 | 1; id: string; type: 'jaune' | 'rouge' }[];
  /** coups de sifflet d'arrêt de jeu (fautes, penalties) */
  sifflets: number[];
  /** grandes annonces à l'écran (« PENALTY ! ») */
  annonces: { t: number; texte: string }[];
  duree: number;
  /** noms courts des joueurs présents */
  noms: Record<string, string>;
  /** initiales des joueurs présents */
  initiales: Record<string, string>;
  /** table des identifiants (les index des tableaux ci-dessous y renvoient) */
  ids: string[];
  /** nombre de pas enregistrés */
  n: number;
  /** positions des joueurs par équipe : pas × 11 postes × (x, y), dans l'ordre de `onzeA` à cet instant */
  pos: [Float32Array, Float32Array];
  bx: Float32Array; by: Float32Array; bh: Float32Array;
  /** point de départ de la passe ou du tir en cours */
  ox: Float32Array; oy: Float32Array;
  etat: Uint8Array;
  /** index (dans `ids`) du porteur et du receveur visé, -1 si aucun */
  porteur: Int16Array; receveur: Int16Array;
  /** équipe en possession à chaque pas */
  poss: Uint8Array;
  textes: { t: number; texte: string }[];
  stats: StatJoueur[];
  /** chances du moteur effectivement jouées (tir joué au temps t) */
  chances: { t: number; type: EvenementMatch['type']; id: string }[];
}

/** Générateur pseudo-aléatoire déterministe (mulberry32 sur un hachage FNV). */
function hasard(cle: string) {
  let h = 2166136261;
  for (let i = 0; i < cle.length; i++) { h ^= cle.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    x: f,
    entre: (a: number, b: number) => a + f() * (b - a),
    choisir: <T,>(l: T[]) => l[Math.floor(f() * l.length)],
  };
}

const PROFONDEUR: Record<Ligne, number> = { G: 0.03, D: 0.2, M: 0.43, A: 0.63 };

function coteJoueur(j: Joueur | undefined): number {
  const p = j?.postes[0] ?? '';
  return p.startsWith('L') ? 0 : p.startsWith('R') ? 2 : 1;
}

/** Range un onze sur le terrain : lignes et ancrages, de gauche à droite dans chaque ligne. */
function disposer(etat: EtatJeu, onze: string[], lignesF: Ligne[], t: number): Disposition {
  let lignes = lignesF;
  if (lignes.length !== onze.length) lignes = onze.map((id) => etat.joueurs[id]?.ligne ?? 'M');
  const ordre = onze.map((id, i) => ({ id, l: lignes[i], c: coteJoueur(etat.joueurs[id]), i }))
    .sort((a, b) => 'GDMA'.indexOf(a.l) - 'GDMA'.indexOf(b.l) || a.c - b.c || a.i - b.i);
  const ancres: Point[] = [];
  for (const x of ordre) {
    const memeLigne = ordre.filter((y) => y.l === x.l);
    const k = memeLigne.indexOf(x);
    const n = memeLigne.length;
    const y = n === 1 ? 0.5 : 0.12 + (0.76 * k) / (n - 1);
    const decalage = x.l === 'M' && n >= 4 && (k === 0 || k === n - 1) ? 0.04 : 0;
    ancres.push([PROFONDEUR[x.l] + decalage, y]);
  }
  return { t, titulaires: ordre.map((x) => x.id), ancres, lignes: ordre.map((x) => x.l) };
}

const lignesFormation = (f: string): Ligne[] => {
  const n = f.split('-').map(Number);
  return ['G', ...Array(n[0]).fill('D'), ...Array(n[1]).fill('M'), ...Array(n[2]).fill('A')];
};

/** Onze de départ et dispositions successives d'une équipe pour ce match. */
function preparerEquipe(etat: EtatJeu, m: Match, cote: 'dom' | 'ext', tDe: (minute: number) => number): EquipeScene {
  const club = etat.clubs[m[cote]];
  const entres = new Set(m.evenements.filter((e) => e.type === 'remplacement' && e.club === club.id).map((e) => e.joueur!));
  const onze = (m.compos?.[cote] ?? []).filter((id) => !entres.has(id)).slice(0, 11);
  const ivs = (m.interventions ?? []).filter((iv) => iv.club === club.id).sort((a, b) => a.minute - b.minute);
  // formation de départ : celle d'avant la première intervention (la tactique du club a pu changer depuis)
  const phases = [disposer(etat, onze, lignesFormation(club.tactique.formation), 0)];
  for (const iv of ivs) phases.push(disposer(etat, iv.titulaires, lignesFormation(iv.formation), tDe(iv.minute)));
  return { club, phases, couleurs: [club.couleurs[0], club.couleurs[1]] };
}

/** Disposition en vigueur à l'instant t et onze sur le terrain (remplacements compris). */
export function onzeA(s: Scenario, e: 0 | 1, t: number): { ids: string[]; d: Disposition; orig: number[] } {
  const ph = s.equipes[e].phases;
  let d = ph[0];
  for (const p of ph) if (p.t <= t) d = p;
  const ids = [...d.titulaires];
  for (const c of s.changements) if (c.equipe === e && c.t <= t && c.t >= d.t) { const k = ids.indexOf(c.sort); if (k >= 0) ids[k] = c.entre; }
  // joueurs expulsés : on joue à dix (ou moins) ; `orig[k]` = rang du joueur k dans la disposition (lignes et ancrages)
  const exclus = s.exclusions.filter((x) => x.equipe === e && x.t <= t).map((x) => x.id);
  if (!exclus.length) return { ids, d, orig: ids.map((_, k) => k) };
  const res: string[] = [], orig: number[] = [];
  ids.forEach((id, k) => { if (!exclus.includes(id)) { res.push(id); orig.push(k); } });
  return { ids: res, d, orig };
}

/** Sens d'attaque : domicile vers la droite en 1re mi-temps (et en 1re période de prolongation). */
export function sensAttaque(equipe: 0 | 1, t: number): 1 | -1 {
  const periode = t < MI_TEMPS ? 0 : t < 2 * MI_TEMPS ? 1 : t < 2 * MI_TEMPS + 15 * SEC_PAR_MINUTE ? 0 : 1;
  const domDroite = periode === 0;
  return (equipe === 0) === domDroite ? 1 : -1;
}

// ───────────────────────── Simulation ─────────────────────────

const X0 = 2, X1 = LONGUEUR - 2, Y0 = 2, Y1 = LARGEUR - 2, YC = LARGEUR / 2;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Un joueur dans la simulation. */
interface SJ {
  id: string; e: 0 | 1; slot: number; ligne: Ligne; anc: Point; gk: boolean;
  p: Point; v: Point; cible: Point; sprint: boolean;
  /** prochaine décision de déplacement */
  dec: number;
  /** battu (ralenti) jusqu'à cet instant */
  lent: number;
  duelCd: number;
  force: Point | null; forceT: number;
  vS: number; dri: number; def: number; pas: number; tir: number; phy: number; vit: number;
  /** forme du jour d'après la note du moteur (≈ 0,7 … 1,3) */
  fm: number;
}

interface Vol {
  type: 'passe' | 'tir';
  de: Point;
  passeur: SJ | null;
  rec: SJ | null;
  aim: Point;
  v: number;
  t0: number;
  total: number;
  parcouru: number;
  arc: number;
  kind?: 'but' | 'arret' | 'poteau' | 'hors' | 'contre';
  blocker?: SJ | null;
  gk?: SJ | null;
  ev?: EvenementMatch | null;
  assist?: SJ | null;
  texteBut?: string;
}

interface Arret { type: 'engagement' | 'touche' | 'sortie' | 'corner' | 'but' | 'arret' | 'coupfranc' | 'penalty'; taker: SJ | null; t1: number }
interface Action { k: 'conduire' | 'dribbler' | 'attendre'; cible: Point; until: number; def?: SJ }

/** Faute mise en scène : cartons et/ou penalty du moteur. */
interface Faute {
  te: number; e: 0 | 1; fautif: string; cartes: ('jaune' | 'rouge')[]; penalty: EvenementMatch | null; periode: number;
  tDebut: number; V: SJ | null; F: SJ | null; Z: Point; vole: boolean; phase: 0 | 1;
}

interface Script {
  ev: EvenementMatch; e: 0 | 1; tStart: number; tEff: number; urgent: number; hard: number; Z: Point; F: Point;
  S: SJ | null; P: SJ | null; periode: number;
}

const M_PORTE = 0, M_VOL = 1, M_LIBRE = 3, M_ARRET = 4;

function laneDist(a: Point, b: Point, opps: SJ[]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  let m = 99;
  for (const o of opps) {
    const u = ((o.p[0] - a[0]) * dx + (o.p[1] - a[1]) * dy) / l2;
    if (u < 0.08 || u > 0.97) continue;
    const d = Math.hypot(o.p[0] - (a[0] + dx * u), o.p[1] - (a[1] + dy * u));
    if (d < m) m = d;
  }
  return m;
}

const initiale = (nom: string) => {
  const mots = nom.replace(/\./g, ' ').split(/[\s-]+/).filter(Boolean);
  if (mots.length === 0) return '?';
  if (mots.length === 1) return mots[0].slice(0, 2);
  return (mots[0][0] + mots[mots.length - 1][0]).toUpperCase();
};

export function creerScenario(etat: EtatJeu, m: Match): Scenario {
  const r = hasard(`match2d-${m.id}`);
  const idx = (club: string): 0 | 1 => (club === m.dom ? 0 : 1);
  const finMatch = (m.prolongation || m.tab ? 120 : 90) * SEC_PAR_MINUTE;
  const tDe = (minute: number) => Math.min(finMatch - 1, Math.max(3, (Math.min(minute, 120) - 0.5) * SEC_PAR_MINUTE));
  const equipes: [EquipeScene, EquipeScene] = [preparerEquipe(etat, m, 'dom', tDe), preparerEquipe(etat, m, 'ext', tDe)];

  // force relative des équipes (possession, duels) d'après les cotes d'avant-match
  const cotes = m.cotes ?? [0.4, 0.25, 0.35];
  const forceDom = Math.min(0.68, Math.max(0.32, 0.5 + (cotes[0] - cotes[2]) * 0.45));
  const force = (e: 0 | 1) => (e === 0 ? forceDom : 1 - forceDom);

  const changements = m.evenements.filter((e) => e.type === 'remplacement').map((e) => ({ t: tDe(e.minute), equipe: idx(e.club), entre: e.joueur!, sort: e.remplace! }));
  const faits: Fait[] = [];
  for (const e of m.evenements) {
    if (e.type === 'remplacement') faits.push({ t: tDe(e.minute), type: e.type, texte: `Changement : ${etat.joueurs[e.joueur!]?.nom} remplace ${etat.joueurs[e.remplace!]?.nom}` });
    if (e.type === 'blessure') faits.push({ t: tDe(e.minute), type: e.type, texte: `Blessure : ${etat.joueurs[e.joueur!]?.nom} se blesse` });
  }

  const n = Math.ceil(finMatch / DT) + 3;
  const s: Scenario = {
    equipes, changements, faits, buts: [], exclusions: [], cartons: [], sifflets: [], annonces: [], duree: finMatch, noms: {}, initiales: {}, ids: [], n,
    pos: [new Float32Array(n * 22), new Float32Array(n * 22)],
    bx: new Float32Array(n), by: new Float32Array(n), bh: new Float32Array(n), ox: new Float32Array(n), oy: new Float32Array(n),
    etat: new Uint8Array(n), porteur: new Int16Array(n).fill(-1), receveur: new Int16Array(n).fill(-1), poss: new Uint8Array(n),
    textes: [], stats: [], chances: [],
  };
  const tousIds = new Set<string>([...(m.compos?.dom ?? []), ...(m.compos?.ext ?? []), ...changements.map((c) => c.entre)]);
  for (const e of [0, 1] as const) for (const ph of equipes[e].phases) for (const id of ph.titulaires) tousIds.add(id);
  for (const id of tousIds) { const nom = etat.joueurs[id]?.nom ?? '?'; s.noms[id] = nom; s.initiales[id] = initiale(nom); }
  const tabId = new Map<string, number>();
  const num = (id: string | null | undefined) => {
    if (!id) return -1;
    let k = tabId.get(id);
    if (k === undefined) { k = s.ids.length; s.ids.push(id); tabId.set(id, k); }
    return k;
  };
  const nom = (j: SJ | string | null | undefined) => (j ? s.noms[typeof j === 'string' ? j : j.id] ?? '?' : '?');

  // ── état de la simulation ──
  let t = 0;
  let SENS: [1 | -1, 1 | -1] = [1, -1];
  let finPer = MI_TEMPS;
  let per = -1;
  const tous = new Map<string, SJ>();
  const act: [SJ[], SJ[]] = [[], []];
  let mode = M_ARRET;
  let bp: Point = [LONGUEUR / 2, YC];
  let bv: Point = [0, 0];
  let carrier = null as SJ | null;
  let vol = null as Vol | null;
  let arret = null as Arret | null;
  let pe: 0 | 1 = 0;
  let pePrec: 0 | 1 = 0;
  let lastTouch = null as SJ | null;
  let noCap = null as SJ | null;
  let noCapT = 0;
  let holdUntil = 0;
  let cdec = 0;
  let action = null as Action | null;
  let pending = null as { passeur: SJ; t0: number } | null;
  let typeReprise = null as Arret['type'] | null;
  let sc = null as Script | null;
  let presseur: SJ | null = null;
  let proches: [SJ[], SJ[]] = [[], []];
  let dernierTexte = '';

  const log = (j: SJ | null, type: TypeStat) => { if (j) s.stats.push({ t, id: j.id, type }); };
  const texte = (tx: string) => { if (tx !== dernierTexte) { dernierTexte = tx; s.textes.push({ t, texte: tx }); } };
  const avanceDe = (e: 0 | 1, p: Point) => (SENS[e] === 1 ? p[0] / LONGUEUR : 1 - p[0] / LONGUEUR);
  const gardien = (e: 0 | 1) => act[e].find((x) => x.gk) ?? act[e][0];
  const butX = (e: 0 | 1) => (SENS[e] === 1 ? X1 : X0);

  const creer = (id: string, e: 0 | 1, p: Point): SJ => {
    const j = etat.joueurs[id];
    const note = m.notes?.[id];
    const fm = note == null ? 1 : clamp(1 + (note - 6.5) * 0.09, 0.55, 1.5);
    const g = (a: 'VIT' | 'TIR' | 'PAS' | 'DRI' | 'DEF' | 'PHY') => (j ? attribut(j, a) : 65);
    const vit = g('VIT');
    const sj: SJ = {
      id, e, slot: 0, ligne: j?.ligne ?? 'M', anc: [0.5, 0.5], gk: j?.ligne === 'G',
      p: [p[0], p[1]], v: [0, 0], cible: [p[0], p[1]], sprint: false, dec: t + r.x() * 0.8, lent: 0, duelCd: 0, force: null, forceT: 0,
      vS: j?.ligne === 'G' ? 6 : 6.2 + (vit - 50) * 0.06, dri: g('DRI'), def: g('DEF'), pas: g('PAS'), tir: g('TIR'), phy: g('PHY'), vit, fm,
    };
    tous.set(id, sj);
    num(id);
    return sj;
  };

  /** Met à jour les onze présents (remplacements, changements de tactique). Le entrant apparaît à la place du sortant. */
  const majActifs = () => {
    for (const e of [0, 1] as const) {
      const { ids, d, orig } = onzeA(s, e, t);
      const anciens = act[e];
      const restent = new Set(ids);
      const exclus = new Set(s.exclusions.filter((x) => x.equipe === e && x.t <= t).map((x) => x.id));
      // un expulsé quitte le terrain là où il se trouve, puis marche vers la touche la plus proche
      for (const a of anciens) {
        if (!exclus.has(a.id) || restent.has(a.id)) continue;
        const x = s.exclusions.find((q) => q.id === a.id && q.equipe === e);
        if (x && !x.de) {
          x.de = [a.p[0], a.p[1]];
          x.vers = [clamp(a.p[0], 6, LONGUEUR - 6), a.p[1] < YC ? -4 : LARGEUR + 4];
          x.t0 = t;
        }
        if (carrier === a) carrier = null;
        if (lastTouch === a) lastTouch = null;
      }
      const sortants = anciens.filter((a) => !restent.has(a.id) && !exclus.has(a.id));
      const avant = new Set(anciens.map((a) => a.id));
      const nouveaux: SJ[] = [];
      ids.forEach((id, k) => {
        let j = tous.get(id);
        if (!avant.has(id)) {
          const out = sortants.shift();
          if (!j) j = creer(id, e, out ? out.p : [LONGUEUR / 2, YC]);
          else if (out) { j.p = [out.p[0], out.p[1]]; j.v = [0, 0]; }
          if (out && carrier === out) carrier = j;
          if (out && lastTouch === out) lastTouch = j;
          if (out && arret?.taker === out) arret.taker = j;
        }
        const o = orig[k];
        j!.slot = k; j!.ligne = d.lignes[o]; j!.anc = d.ancres[o]; j!.gk = d.lignes[o] === 'G';
        nouveaux.push(j!);
      });
      act[e] = nouveaux;
    }
  };

  const estActif = (j: SJ | null | undefined): j is SJ => !!j && act[j.e].includes(j);

  /** Position « de base » d'un joueur selon le ballon et la possession (blocs qui coulissent). */
  const zoneDe = (J: SJ, poss: boolean): Point => {
    const sens = SENS[J.e];
    const ax = J.anc[0];
    const ay = sens === 1 ? J.anc[1] : 1 - J.anc[1];
    const avance = avanceDe(J.e, bp);
    const bloc = J.gk ? 0.04 * (avance - 0.5) : 0.5 * (avance - 0.5) + (poss ? 0.07 : -0.05);
    let x = clamp(ax + bloc, 0.02, 0.96);
    if (!J.gk && !poss) x = Math.min(x, avance + 0.08 + (J.ligne === 'A' ? 0.22 : J.ligne === 'M' ? 0.08 : 0));
    const y = J.gk ? 0.5 + (bp[1] / LARGEUR - 0.5) * 0.25 : ay + (bp[1] / LARGEUR - ay) * 0.28;
    const px = sens === 1 ? x * LONGUEUR : (1 - x) * LONGUEUR;
    return [px, clamp(y * LARGEUR, 3, LARGEUR - 3)];
  };

  // ── mise en place : engagement ──
  const placerEngagement = (eq: 0 | 1, teleport: boolean, delai: number, type: Arret['type']) => {
    if (type !== 'but') bp = [LONGUEUR / 2, YC];
    bv = [0, 0];
    carrier = null; vol = null; pending = null; action = null;
    mode = M_ARRET;
    pe = eq; lastTouch = null;
    const kick = act[eq].filter((x) => !x.gk).sort((a, b) => (a.ligne === 'A' ? 0 : 1) - (b.ligne === 'A' ? 0 : 1) || dist(a.p, bp) - dist(b.p, bp))[0] ?? act[eq][1];
    if (teleport) {
      for (const e of [0, 1] as const) for (const J of act[e]) {
        const z = zoneDe(J, e === eq);
        const sens = SENS[e];
        // chacun dans sa moitié ; les adversaires hors du rond central
        let x = sens === 1 ? Math.min(z[0], LONGUEUR / 2 - 1.5) : Math.max(z[0], LONGUEUR / 2 + 1.5);
        if (e !== eq && Math.hypot(x - LONGUEUR / 2, z[1] - YC) < 10) x = LONGUEUR / 2 - sens * 10;
        J.p = [x, z[1]]; J.v = [0, 0]; J.cible = [x, z[1]]; J.lent = 0; J.force = null;
      }
      if (kick) { kick.p = [LONGUEUR / 2 - SENS[eq] * 0.8, YC]; kick.cible = [kick.p[0], kick.p[1]]; }
    }
    arret = { type, taker: kick ?? null, t1: t + delai };
    typeReprise = null;
  };

  /** Le ballon sort : touche, sortie de but ou corner. */
  const sortie = () => {
    const lt = lastTouch ? lastTouch.e : pe;
    const prem = lastTouch;
    pending = null; carrier = null; vol = null; action = null;
    const adv: 0 | 1 = lt === 0 ? 1 : 0;
    let type: Arret['type'];
    let taker: SJ | undefined;
    if (bp[0] >= X0 && bp[0] <= X1) {
      // touche : l'équipe adverse
      bp = [clamp(bp[0], X0 + 2, X1 - 2), bp[1] < YC ? Y0 : Y1];
      type = 'touche';
      pe = adv;
      taker = act[adv].filter((x) => !x.gk).sort((a, b) => dist(a.p, bp) - dist(b.p, bp))[0];
      texte(`Touche pour ${equipes[adv].club.court}`);
    } else {
      const droite = bp[0] > LONGUEUR / 2;
      // l'équipe qui attaque ce côté
      const att: 0 | 1 = (SENS[0] === 1) === droite ? 0 : 1;
      if (lt === att || !prem) {
        // sortie de but pour le défenseur
        const df: 0 | 1 = att === 0 ? 1 : 0;
        bp = [droite ? X1 - 5.5 : X0 + 5.5, YC + r.entre(-6, 6)];
        type = 'sortie'; pe = df; taker = gardien(df);
        texte('Sortie de but');
      } else {
        // corner pour l'attaquant
        bp = [droite ? X1 : X0, bp[1] < YC ? Y0 : Y1];
        type = 'corner'; pe = att;
        taker = act[att].filter((x) => !x.gk).sort((a, b) => dist(a.p, bp) - dist(b.p, bp))[0];
        texte(`Corner pour ${equipes[att].club.court}`);
      }
    }
    bv = [0, 0]; mode = M_ARRET;
    arret = { type, taker: taker ?? null, t1: t + (type === 'corner' ? 2.8 : type === 'sortie' ? 1.8 : 1.5) };
  };

  const prendre = (J: SJ) => {
    carrier = J; mode = M_PORTE; vol = null; arret = null; lastTouch = J; pe = J.e; action = null;
    cdec = t + r.entre(0.3, 0.8); bv = [0, 0];
  };

  // ── tirs ──
  const lancerTir = (C: SJ, kind: NonNullable<Vol['kind']>, ev: EvenementMatch | null, assist: SJ | null) => {
    const e = C.e, sens = SENS[e];
    const ad: 0 | 1 = e === 0 ? 1 : 0;
    const g = gardien(ad);
    const gx = butX(e);
    let aim: Point;
    let blocker: SJ | null = null;
    const t0 = t;
    const gy = g ? g.p[1] : YC;
    if (kind === 'but') {
      const cote = gy > YC + 0.8 ? -1 : gy < YC - 0.8 ? 1 : r.x() < 0.5 ? -1 : 1;
      aim = [gx + sens * 1.2, clamp(YC + cote * r.entre(2.6, 3.4), YC - 3.4, YC + 3.4)];
      if (g) { g.force = [g.p[0], clamp(aim[1] - cote * 2.4, YC - 3.6, YC + 3.6)]; g.forceT = t + 1.2; }
    } else if (kind === 'arret') {
      const dy = (r.x() < 0.5 ? -1 : 1) * r.entre(1.0, 2.2);
      const ay = clamp(gy + dy, YC - 3.4, YC + 3.4);
      aim = [g ? g.p[0] : gx - sens * 1.5, ay];
      if (g) { g.force = [aim[0], aim[1]]; g.forceT = t + 1.4; }
    } else if (kind === 'poteau') {
      aim = [gx, r.x() < 0.5 ? YC - 3.66 : YC + 3.66];
      if (g) { g.force = [g.p[0], clamp(aim[1] + (aim[1] > YC ? -1.5 : 1.5), YC - 3.6, YC + 3.6)]; g.forceT = t + 1.2; }
    } else if (kind === 'contre') {
      const opps = act[ad].filter((x) => !x.gk);
      blocker = opps.sort((a, b) => dist(a.p, C.p) - dist(b.p, C.p)).find((x) => dist(x.p, C.p) > 2.5 && dist(x.p, C.p) < 14) ?? null;
      aim = blocker ? [blocker.p[0], blocker.p[1]] : [gx + sens * 3, YC + r.entre(-10, 10)];
      if (!blocker) kind = 'hors';
    } else {
      const cote = r.x() < 0.5 ? -1 : 1;
      aim = [gx + sens * 2.5, YC + cote * r.entre(4.1, 6.2)];
    }
    const total = dist(bp, aim);
    vol = { type: 'tir', de: [bp[0], bp[1]], passeur: C, rec: null, aim, v: 27, t0, total, parcouru: 0, arc: 0, kind, blocker, gk: g, ev, assist };
    mode = M_VOL; carrier = null; lastTouch = C; action = null; pe = e;
    log(C, 'tir');
    if (kind === 'but') { vol.texteBut = `BUT ! ${nom(C)}${assist ? ` (passe de ${nom(assist)})` : ''}`; texte(`Tir de ${nom(C)}…`); }
    else if (kind === 'arret') texte(`Tir de ${nom(C)}… arrêt de ${nom(g)} !`);
    else if (kind === 'poteau') texte(`Poteau ! Frappe de ${nom(C)}`);
    else if (kind === 'contre') texte(`Frappe de ${nom(C)}, contrée !`);
    else texte(ev ? `Occasion pour ${nom(C)}… à côté !` : `Frappe de ${nom(C)}… à côté`);
  };

  /** Tir « libre » : jamais de but. */
  const tirLibre = (C: SJ) => {
    const ad: 0 | 1 = C.e === 0 ? 1 : 0;
    const bloc = laneDist(C.p, [butX(C.e), YC], act[ad].filter((x) => !x.gk)) < 3;
    const x = r.x();
    const cible = 0.3 + (C.tir - 60) * 0.005;
    const kind: NonNullable<Vol['kind']> = bloc && x < 0.4 ? 'contre' : x < cible + 0.1 ? 'arret' : 'hors';
    lancerTir(C, kind, null, null);
  };

  const tirerScript = (C: SJ) => {
    if (!sc) return;
    const ev = sc.ev;
    const kind = ev.type === 'but' ? 'but' : ev.type === 'arret' ? 'arret' : ev.type === 'poteau' ? 'poteau' : 'hors';
    s.chances.push({ t, type: ev.type, id: C.id });
    if (kind === 'but') log(sc.P, 'passeD');
    lancerTir(C, kind, ev, kind === 'but' ? sc.P : null);
    sc = null;
  };

  // ── passes ──
  const passer = (C: SJ, M: SJ, forcee: boolean) => {
    const e = C.e, ad: 0 | 1 = e === 0 ? 1 : 0;
    const opps = act[ad];
    const d = dist(C.p, M.p);
    const vp = Math.min(25, 12 + d * 0.5);
    const lead = clamp((d / vp) * 0.7, 0, 1);
    let A: Point = [clamp(M.p[0] + M.v[0] * lead, X0 + 1, X1 - 1), clamp(M.p[1] + M.v[1] * lead, Y0 + 1, Y1 - 1)];
    const lane = laneDist(C.p, A, opps);
    let dp = 99;
    for (const o of opps) { const dd = dist(o.p, C.p); if (dd < dp) dp = dd; }
    let pOk = 0.94 - d * 0.0045 + (C.pas - 70) * 0.0042 - (lane < 1.3 ? 0.38 : lane < 2.5 ? 0.2 : lane < 4 ? 0.08 : 0) - (dp < 2.5 ? 0.06 : 0);
    pOk += (force(e) - 0.5) * 0.12;
    pOk *= C.fm;
    pOk = clamp(pOk, 0.2, 0.97);
    if (sc && sc.e !== e && t > sc.tStart + 3) pOk = 0.1;
    const ok = forcee || r.x() < pOk;
    texte(`Passe de ${nom(C)} pour ${nom(M)}`);
    lastTouch = C; carrier = null; action = null; mode = M_VOL; pe = e;
    const arc = d > 22 ? Math.min(1.4, d / 35) : 0;
    if (ok) {
      vol = { type: 'passe', de: [bp[0], bp[1]], passeur: C, rec: M, aim: A, v: vp, t0: t, total: d, parcouru: 0, arc };
      return;
    }
    // passe ratée : interceptée par un adversaire sur la trajectoire, ou mal dosée
    let aim: Point = A;
    const vers = dist(bp, A) || 1;
    const ux = (A[0] - bp[0]) / vers, uy = (A[1] - bp[1]) / vers;
    let inter: SJ | null = null;
    const cands = opps.filter((o) => !o.gk).map((o) => ({ o, ld: laneDist(C.p, A, [o]) })).filter((c) => c.ld < 6).sort((a, b) => a.ld - b.ld);
    for (const c of cands) {
      for (const f of [0.35, 0.5, 0.65, 0.8]) {
        const Q: Point = [bp[0] + (A[0] - bp[0]) * f, bp[1] + (A[1] - bp[1]) * f];
        const tBall = (f * vers) / vp;
        if (dist(c.o.p, Q) / (c.o.vS * 0.95) < tBall + 0.2) { inter = c.o; inter.force = Q; inter.forceT = t + tBall + 0.6; break; }
      }
      if (inter) break;
    }
    if (!inter) {
      // trop long ou de côté
      if (r.x() < 0.55) { const ex = r.entre(7, 14); aim = [A[0] + ux * ex, A[1] + uy * ex]; }
      else { const lat = r.entre(5, 9) * (r.x() < 0.5 ? -1 : 1); aim = [A[0] - uy * lat, A[1] + ux * lat]; }
    }
    const total = dist(bp, aim);
    vol = { type: 'passe', de: [bp[0], bp[1]], passeur: C, rec: null, aim, v: vp, t0: t, total, parcouru: 0, arc };
    pending = { passeur: C, t0: t };
    noCap = C; noCapT = t + 0.5;
  };

  /** Dernier recours : l'équipe de la chance récupère le ballon par une vraie course de balle. */
  const volerBalle = (J: SJ) => {
    carrier = null; arret = null; pending = null; action = null;
    mode = M_VOL;
    vol = { type: 'passe', de: [bp[0], bp[1]], passeur: null, rec: J, aim: [J.p[0], J.p[1]], v: 24, t0: t, total: dist(bp, J.p), parcouru: 0, arc: 0 };
  };

  // ── décisions du porteur ──
  const decisionScript = (C: SJ) => {
    if (!sc) return;
    const S = sc.S, P = sc.P;
    if (!S) return;
    const e = C.e;
    if (C === S) {
      const dg = dist(C.p, [butX(e), YC]);
      if ((t >= sc.tEff - 2.5 && dg < 24) || (t >= sc.tEff - 0.3 && dg < 30) || t >= sc.urgent) { tirerScript(C); return; }
      // arrivé trop tôt : il ne reste pas planté, il cherche l'angle en conduisant le long de la surface
      if (dist(C.p, sc.Z) < 3) sc.Z = [sc.Z[0], clamp(sc.Z[1] + (sc.Z[1] >= YC ? -1 : 1) * r.entre(6, 11), YC - 12, YC + 12)];
      action = { k: 'conduire', cible: sc.Z, until: t + 1 }; cdec = t + 0.3;
      return;
    }
    const finale = !P || C === P;
    if (finale) {
      const d = dist(C.p, S.p);
      if ((t >= sc.tEff - 3.5 || t >= sc.urgent) && d <= 42) { passer(C, S, true); return; }
      if (C === P && dist(C.p, sc.F) < 4) {
        if (t >= sc.tEff - 5.5 && d <= 42) { passer(C, S, true); return; }
        sc.F = [sc.F[0], clamp(sc.F[1] + (sc.F[1] >= YC ? -1 : 1) * r.entre(6, 10), Y0 + 4, Y1 - 4)];
      }
      action = { k: 'conduire', cible: C === P ? sc.F : sc.Z, until: t + 1 }; cdec = t + 0.4;
      return;
    }
    const d = dist(C.p, P.p);
    if (d <= 32 && d >= 6) { passer(C, P, true); return; }
    let best: SJ | null = null, bd = 1e9;
    for (const M of act[e]) {
      if (M === C || M.gk || M === S) continue;
      const dm = dist(C.p, M.p);
      if (dm < 7 || dm > 26) continue;
      const dT = dist(M.p, P.p);
      if (dT > d - 6) continue;
      if (dT < bd) { bd = dT; best = M; }
    }
    if (best) { passer(C, best, true); return; }
    action = { k: 'conduire', cible: P.p, until: t + 1.2 }; cdec = t + 0.5;
  };

  const decider = (C: SJ) => {
    const e = C.e, sens = SENS[e], ad: 0 | 1 = e === 0 ? 1 : 0;
    cdec = t + r.entre(0.6, 1.5);
    if (sc && sc.e === e) { decisionScript(C); return; }
    const mates = act[e].filter((x) => x !== C);
    const opps = act[ad];
    const advC = avanceDe(e, C.p);
    let dp = 99; let dpo: SJ | null = null;
    for (const o of opps) { if (o.gk) continue; const d = dist(o.p, C.p); if (d < dp) { dp = d; dpo = o; } }
    const presse = dp < 3.2;
    const reprise = typeReprise; typeReprise = null;

    if (C.gk) {
      let best: SJ | null = null, bs = -1e9;
      for (const M of mates) {
        if (M.gk) continue;
        const d = dist(C.p, M.p);
        if (d < 10 || d > 55) continue;
        let ouv = 14;
        for (const o of opps) ouv = Math.min(ouv, dist(o.p, M.p));
        const sc2 = ouv * 0.9 + (avanceDe(e, M.p) - advC) * 20 + r.entre(0, 6) - Math.abs(d - 28) * 0.1;
        if (sc2 > bs) { bs = sc2; best = M; }
      }
      if (best) passer(C, best, false);
      else { action = { k: 'attendre', cible: C.p, until: t + 0.8 }; cdec = t + 0.5; }
      return;
    }

    const goal: Point = [butX(e), YC];
    const dGoal = dist(C.p, goal);
    if (!reprise && dGoal < 29 && advC > 0.78 && r.x() < 0.14 + (C.tir - 60) * 0.004) { tirLibre(C); return; }

    // dribble : un adversaire devant, si on sait dribbler
    if (!reprise && dpo && dp > 2.2 && dp < 7 && (dpo.p[0] - C.p[0]) * sens > 0 && r.x() < clamp((C.dri - 58) * 0.012, 0.04, 0.5)) {
      action = { k: 'dribbler', cible: [dpo.p[0] + sens * 6, dpo.p[1] + (YC - dpo.p[1]) * 0.15], until: t + 1.6, def: dpo };
      cdec = t + 1.2;
      return;
    }

    // passes
    let best: SJ | null = null, bs = -1e9;
    const maxD = 20 + C.pas * 0.28;
    const w = clamp(0.25 + (C.pas - 55) * 0.0065, 0.12, 0.6);
    for (const M of mates) {
      const d = dist(C.p, M.p);
      if (d < 5 || d > maxD) continue;
      const aM = avanceDe(e, M.p);
      if (M.gk && advC > 0.45) continue;
      if (reprise === 'corner' && !(aM > 0.8 && Math.abs(M.p[1] - YC) < 17)) continue;
      const gain = (aM - advC) * LONGUEUR;
      let ouv = 14;
      for (const o of opps) ouv = Math.min(ouv, dist(o.p, M.p));
      const lane = Math.min(8, laneDist(C.p, M.p, opps));
      let v = gain * w + ouv * 0.55 + lane * 0.9 - Math.abs(d - 17) * 0.12 + r.entre(0, 7 * (1.25 - C.pas / 100));
      if (M.gk) v -= 6;
      if (presse) v += 3;
      if (v > bs) { bs = v; best = M; }
    }
    let space = 16;
    for (const o of opps) {
      const dx = (o.p[0] - C.p[0]) * sens;
      if (dx < -1) continue;
      space = Math.min(space, dist(o.p, C.p));
    }
    const carryScore = reprise ? -99 : space * 0.9 + (advC < 0.6 ? 4 : 0) + C.dri * 0.05 + r.entre(0, 4) - (presse ? 8 : 0);
    if (best && bs > carryScore - 8) { passer(C, best, false); return; }
    // conduite vers l'avant, en évitant le plus proche adversaire
    const lat = dpo ? clamp((C.p[1] - dpo.p[1]) * 0.4, -6, 6) : r.entre(-5, 5);
    action = { k: 'conduire', cible: [clamp(C.p[0] + sens * r.entre(8, 16), X0 + 2, X1 - 2), clamp(C.p[1] + lat, Y0 + 3, Y1 - 3)], until: t + r.entre(0.9, 1.6) };
    if (r.x() < 0.12) texte(`${nom(C)} accélère`);
  };

  // ── duel ──
  const duel = (C: SJ, D: SJ) => {
    const att = 0.55 * C.dri + 0.2 * C.vit + 0.25 * C.phy;
    const dfn = 0.7 * D.def + 0.3 * D.phy;
    let p = 0.46 + (att - dfn) * 0.01 + (force(C.e) - 0.5) * 0.2 + (action?.k === 'dribbler' ? 0.06 : 0);
    p = clamp(p * (C.fm / D.fm), 0.15, 0.85);
    if (sc && sc.e === C.e) p = 1;
    else if (sc && sc.e === D.e && t > sc.tStart + 2) p = 0;
    if (r.x() < p) {
      D.lent = t + 1.1; C.duelCd = t + 1.3;
      log(C, 'dribOk'); log(D, 'defKo');
      texte(action?.k === 'dribbler' ? `${nom(C)} efface ${nom(D)}` : `${nom(C)} résiste à ${nom(D)}`);
      if (action?.k === 'dribbler') action = { k: 'conduire', cible: [C.p[0] + SENS[C.e] * 12, C.p[1]], until: t + 1.2 };
    } else {
      C.lent = t + 0.7; D.duelCd = t + 1.2; C.duelCd = t + 1.2;
      log(C, 'dribKo'); log(D, 'tacle');
      texte(`Tacle de ${nom(D)}`);
      prendre(D);
      cdec = t + r.entre(0.5, 0.9);
    }
  };

  // ── ballon ──
  const capturer = (rayon: number, rayonAdv: number): SJ | null => {
    let best: SJ | null = null, bd = 1e9;
    for (const e of [0, 1] as const) for (const J of act[e]) {
      if (noCap === J && t < noCapT) continue;
      const d = dist(J.p, bp);
      const rr = vol && vol.passeur && J.e !== vol.passeur.e ? rayonAdv : (pending && J.e !== pending.passeur.e ? rayonAdv : rayon);
      if (d > rr) continue;
      const tt = d / (J.vS + 1);
      if (tt < bd) { bd = tt; best = J; }
    }
    return best;
  };

  const finPasseEnCours = (receveur: SJ | null, perdu: boolean) => {
    if (!pending) return;
    const ok = !perdu && !!receveur && receveur.e === pending.passeur.e;
    log(pending.passeur, ok ? 'passeOk' : 'passeKo');
    if (!ok && receveur && receveur.e !== pending.passeur.e) { log(receveur, 'inter'); texte(`Interception de ${nom(receveur)}`); }
    pending = null;
  };

  const majBalle = () => {
    if (mode === M_PORTE) {
      const C = carrier;
      if (!C) { mode = M_LIBRE; return; }
      const sp = Math.hypot(C.v[0], C.v[1]);
      const dx = sp > 0.8 ? C.v[0] / sp : SENS[C.e], dy = sp > 0.8 ? C.v[1] / sp : 0;
      const cx = C.p[0] + dx * 0.9, cy = C.p[1] + dy * 0.9;
      bp = [bp[0] + (cx - bp[0]) * 0.6, bp[1] + (cy - bp[1]) * 0.6];
      pe = C.e; lastTouch = C;
      if (!C.gk && t >= C.duelCd && t >= holdUntil) {
        let D: SJ | null = null, dd = 99;
        for (const o of act[C.e === 0 ? 1 : 0]) {
          if (o.gk || o.lent > t) continue;
          const d = dist(o.p, C.p);
          if (d < dd) { dd = d; D = o; }
        }
        if (D && dd < 2.8 && t < cdec - 0.4) cdec = t + 0.2;
        if (D && dd < 1.9 && r.x() < 0.4) duel(C, D);
      }
      return;
    }
    if (mode === M_VOL && vol) {
      const V = vol;
      const step = V.v * DT;
      if (V.type === 'passe' && V.rec) {
        const R = V.rec;
        if (!estActif(R)) { mode = M_LIBRE; bv = [0, 0]; vol = null; return; }
        const dR = dist(bp, R.p);
        const lead = clamp((dR / V.v) * 0.7, 0, 1);
        const A: Point = [R.p[0] + R.v[0] * lead, R.p[1] + R.v[1] * lead];
        V.aim = A;
        const dA = dist(bp, A) || 1;
        const mv = Math.min(step, dA);
        const nb: Point = [bp[0] + ((A[0] - bp[0]) / dA) * mv, bp[1] + ((A[1] - bp[1]) / dA) * mv];
        V.parcouru += mv;
        bp = nb;
        if (dist(bp, R.p) < 1.3 || t - V.t0 > 6) {
          if (V.passeur) log(V.passeur, 'passeOk');
          prendre(R);
          cdec = t + r.entre(0.3, 0.7);
        }
        return;
      }
      // trajectoire fixe (passe ratée ou tir)
      const dA = dist(bp, V.aim);
      const mv = Math.min(step, dA);
      const ux = dA > 1e-6 ? (V.aim[0] - bp[0]) / dA : 0, uy = dA > 1e-6 ? (V.aim[1] - bp[1]) / dA : 0;
      bp = [bp[0] + ux * mv, bp[1] + uy * mv];
      V.parcouru += mv;
      if (V.type === 'passe') {
        const J = capturer(1.4, 1.9);
        if (J && !(noCap === J && t < noCapT)) {
          finPasseEnCours(J, false);
          prendre(J);
          return;
        }
        if (bp[0] < X0 || bp[0] > X1 || bp[1] < Y0 || bp[1] > Y1) { finPasseEnCours(null, true); sortie(); return; }
        if (dA <= step) { bv = [ux * V.v * 0.55, uy * V.v * 0.55]; mode = M_LIBRE; vol = null; }
        return;
      }
      // tir
      if (V.kind === 'contre' && V.blocker) {
        const B = V.blocker;
        B.force = [bp[0] + ux * 2, bp[1] + uy * 2]; B.forceT = t + 0.3;
        if (dist(B.p, bp) < 1.9) { log(B, 'inter'); texte(`Frappe contrée par ${nom(B)}`); prendre(B); cdec = t + 0.6; return; }
      }
      if (dA <= step) {
        const sens = V.passeur ? SENS[V.passeur.e] : 1;
        if (V.kind === 'but' && V.passeur) {
          s.buts.push({ t, equipe: V.passeur.e, id: V.passeur.id, passeur: V.assist?.id, penalty: V.ev && (V.ev.type === 'penalty' || V.ev.penalty) ? true : undefined });
          log(V.passeur, 'but');
          if (V.texteBut) texte(V.texteBut);
          const ad: 0 | 1 = V.passeur.e === 0 ? 1 : 0;
          placerEngagement(ad, false, 5.8, 'but');
          // le buteur file célébrer vers le poteau de corner
          V.passeur.force = [V.passeur.p[0] + sens * 4, V.passeur.p[1] < YC ? 8 : LARGEUR - 8]; V.passeur.forceT = t + 3.3;
          bp = [V.aim[0], V.aim[1]];
          if (arret) { arret.taker = act[ad].filter((x) => !x.gk).sort((a, b) => dist(a.p, [LONGUEUR / 2, YC]) - dist(b.p, [LONGUEUR / 2, YC]))[0] ?? arret.taker; }
          vol = null;
        } else if (V.kind === 'arret' && V.gk) {
          log(V.gk, 'arret');
          prendre(V.gk);
          holdUntil = t + 1.6; cdec = t + 1.4;
          arret = null;
        } else if (V.kind === 'poteau') {
          bv = [-sens * 9, (V.aim[1] < YC ? 1 : -1) * 3.5];
          mode = M_LIBRE; vol = null;
          noCap = V.passeur; noCapT = t + 0.8;
        } else {
          bv = [ux * V.v * 0.6, uy * V.v * 0.6]; mode = M_LIBRE; vol = null;
        }
      }
      return;
    }
    if (mode === M_LIBRE) {
      bp = [bp[0] + bv[0] * DT, bp[1] + bv[1] * DT];
      bv = [bv[0] * 0.965, bv[1] * 0.965];
      if (bp[0] < X0 || bp[0] > X1 || bp[1] < Y0 || bp[1] > Y1) {
        if (pending) finPasseEnCours(null, true);
        // but possible uniquement via un tir scénarisé : ici c'est une sortie
        sortie();
        return;
      }
      const J = capturer(1.5, 1.5);
      if (J) { finPasseEnCours(J, false); prendre(J); return; }
      if (pending && t - pending.t0 > 5) finPasseEnCours(null, true);
      return;
    }
    // ballon arrêté : engagement, touche, sortie de but, corner, coup franc, penalty
    const A = arret;
    if (!A) { mode = M_LIBRE; return; }
    const tk = A.taker && estActif(A.taker) ? A.taker : null;
    const pt: Point = A.type === 'but' ? [LONGUEUR / 2, YC] : bp;
    if (A.type === 'penalty') {
      if (t >= A.t1 && tk && (dist(tk.p, bp) < 2 || t >= A.t1 + 2.5)) tirerPenalty(tk);
      else if (t >= A.t1 && !tk) {
        const J = act[pe].filter((x) => !x.gk).sort((a, b) => b.tir - a.tir)[0];
        if (J) A.taker = J;
      }
      return;
    }
    if (t >= A.t1 && tk) {
      if (dist(tk.p, pt) < 1.6 || t >= A.t1 + 2.5) {
        const type = A.type;
        if (type === 'engagement' || type === 'but') bp = [LONGUEUR / 2, YC];
        prendre(tk);
        typeReprise = type === 'corner' || type === 'sortie' || type === 'touche' ? type : null;
        cdec = t + 0.2;
        tk.p = [tk.p[0], tk.p[1]];
      }
    } else if (t >= A.t1 && !tk) {
      const J = act[pe].find((x) => !x.gk);
      if (J) A.taker = J;
    }
  };

  // ── déplacement ──
  const borneJ = (p: Point): Point => [clamp(p[0], 1.5, LONGUEUR - 1.5), clamp(p[1], 1.5, LARGEUR - 1.5)];

  const viser = (J: SJ) => {
    const e = J.e, sens = SENS[e];
    const ad: 0 | 1 = e === 0 ? 1 : 0;
    const poss = pe === e;
    const zone = zoneDe(J, poss);
    let c: Point = zone;
    let sp = false;
    const butP: Point = [sens === 1 ? X0 : X1, YC];
    const rang = proches[e].indexOf(J);
    const volStatique = mode === M_VOL && vol && !vol.rec;
    const chasse = mode === M_LIBRE || (volStatique && vol!.type === 'passe');
    const ref: Point = mode === M_LIBRE ? [bp[0] + bv[0] * 0.8, bp[1] + bv[1] * 0.8] : volStatique && vol ? vol.aim : bp;
    if (J.gk) {
      if (chasse && dist(J.p, bp) < 12 && Math.abs(bp[0] - butP[0]) < 18) { c = [ref[0], ref[1]]; sp = true; }
      else c = [butP[0] + (bp[0] - butP[0]) * 0.12, butP[1] + (bp[1] - butP[1]) * 0.1];
    } else if (mode === M_ARRET) {
      const type = arret?.type;
      if (type === 'corner' && pe === e && J !== arret?.taker && (J.ligne === 'A' || J.ligne === 'M') && rang <= 6) {
        c = [butX(e) - sens * r.entre(5, 13), YC + r.entre(-9, 9)];
      } else if (type === 'corner' && pe !== e && J.ligne !== 'A') {
        c = [(sens === 1 ? X0 : X1) + sens * r.entre(4, 12), YC + r.entre(-8, 8)];
      } else if (type === 'penalty') {
        // tout le monde hors de la surface et du rond de 9,15 m
        const k = Math.max(0, proches[e].indexOf(J));
        c = [butX(pe) - SENS[pe] * (21 + (k % 2) * 1.4), YC + (k - 4.5) * 3.6];
        sp = dist(J.p, c) > 14;
      } else if (type === 'engagement' || type === 'but') {
        const z = zoneDe(J, pe === e);
        let x = sens === 1 ? Math.min(z[0], LONGUEUR / 2 - 1.5) : Math.max(z[0], LONGUEUR / 2 + 1.5);
        if (pe !== e && Math.hypot(x - LONGUEUR / 2, z[1] - YC) < 10) x = LONGUEUR / 2 - sens * 10;
        c = [x, z[1]];
        sp = dist(J.p, c) > 18;
      } else c = [zone[0] + r.entre(-2, 2), zone[1] + r.entre(-2, 2)];
    } else if (chasse) {
      if (rang <= 1) { c = [ref[0], ref[1]]; sp = true; }
      else c = [zone[0] + r.entre(-2, 2), zone[1] + r.entre(-2, 2)];
    } else if (!poss) {
      if (rang === 0) {
        const dx = butP[0] - bp[0], dy = butP[1] - bp[1], nn = Math.hypot(dx, dy) || 1;
        c = [bp[0] + (dx / nn) * 1.5, bp[1] + (dy / nn) * 1.5]; sp = true;
      } else if (rang === 1) {
        c = [bp[0] + (butP[0] - bp[0]) * 0.22, bp[1] + (YC - bp[1]) * 0.25]; sp = true;
      } else if (J.ligne === 'D') {
        let vis: SJ | null = null, vd = 1e9;
        for (const o of act[ad]) { if (o.gk) continue; const d = dist(o.p, zone); if (d < vd) { vd = d; vis = o; } }
        if (vis && vd < 16) {
          const mk: Point = [vis.p[0] - sens * 2, vis.p[1] + (YC - vis.p[1]) * 0.08];
          c = [zone[0] * 0.35 + mk[0] * 0.65, zone[1] * 0.35 + mk[1] * 0.65];
        }
      } else c = [zone[0], zone[1] + (bp[1] - zone[1]) * 0.2];
    } else {
      const proche = dist(zone, bp) < 22;
      const avance = avanceDe(e, bp);
      const couloir = sens === 1 ? J.anc[1] : 1 - J.anc[1];
      const x = r.x();
      if (J.ligne === 'A' && avance > 0.4 && x < 0.55) { c = [zone[0] + sens * r.entre(6, 16), zone[1] + r.entre(-7, 7)]; sp = true; }
      else if (J.ligne === 'A' && x < 0.8) c = [zone[0] - sens * r.entre(6, 12), zone[1] + (bp[1] - zone[1]) * 0.3];
      else if (J.ligne === 'D' && (couloir < 0.25 || couloir > 0.75) && avance > 0.45 && x < 0.5) { c = [zone[0] + sens * r.entre(10, 20), couloir < 0.5 ? r.entre(4, 8) : LARGEUR - r.entre(4, 8)]; sp = true; }
      else if (proche && rang <= 3 && carrier) {
        const ang = r.entre(-Math.PI / 2, Math.PI / 2), rr = r.entre(10, 18);
        c = [bp[0] + sens * Math.cos(ang) * rr * 0.6, bp[1] + Math.sin(ang) * rr];
        sp = r.x() < 0.4;
      } else c = [zone[0] + r.entre(-4.5, 4.5), zone[1] + r.entre(-3.5, 3.5)];
      // hors-jeu : pas plus loin que le dernier défenseur adverse (ou le ballon), jamais dans les 6 m
      let der = -1e9;
      for (const o of act[ad]) if (!o.gk) der = Math.max(der, o.p[0] * sens);
      const lim = Math.min(Math.max(der + 0.5, bp[0] * sens), sens === 1 ? LONGUEUR - 7 : -7);
      if (c[0] * sens > lim) c = [lim * sens, c[1]];
    }
    J.cible = borneJ(c); J.sprint = sp;
  };

  const bouger = (J: SJ, vmaxC: number | null) => {
    const dx = J.cible[0] - J.p[0], dy = J.cible[1] - J.p[1];
    const d = Math.hypot(dx, dy);
    const lent = t < J.lent ? 0.45 : 1;
    const plongeon = J.gk && J.force && t < J.forceT;
    let vmax = vmaxC ?? (J.sprint ? J.vS : 3.4 + Math.min(1.6, d * 0.2));
    if (plongeon) vmax = J.vS * 1.7;
    vmax *= lent;
    const voulu = Math.min(vmax, d * 2.2);
    const vx = d > 0.05 ? (dx / d) * voulu : 0, vy = d > 0.05 ? (dy / d) * voulu : 0;
    const acc = (plongeon ? 14 : carrier === J ? 6.5 : 5.8) * DT;
    let ax = vx - J.v[0], ay = vy - J.v[1];
    const na = Math.hypot(ax, ay);
    if (na > acc) { ax = (ax / na) * acc; ay = (ay / na) * acc; }
    J.v = [J.v[0] + ax, J.v[1] + ay];
    J.p = borneJ([J.p[0] + J.v[0] * DT, J.p[1] + J.v[1] * DT]);
  };

  const etapeJoueurs = () => {
    // classement des joueurs de champ par distance au ballon
    for (const e of [0, 1] as const) proches[e] = act[e].filter((x) => !x.gk).sort((a, b) => dist(a.p, bp) - dist(b.p, bp));
    presseur = null;
    if (sc && sc.S && (sc.ev.type === 'occasion' || sc.ev.type === 'arret') && t >= sc.tEff - 3) {
      const adv = act[sc.e === 0 ? 1 : 0].filter((x) => !x.gk);
      presseur = adv.sort((a, b) => dist(a.p, sc!.S!.p) - dist(b.p, sc!.S!.p))[0] ?? null;
    }
    if (pe !== pePrec) { pePrec = pe; for (const e of [0, 1] as const) for (const J of act[e]) J.dec = Math.min(J.dec, t + r.entre(0.1, 0.6)); }
    for (const e of [0, 1] as const) for (const J of act[e]) {
      let vmaxC: number | null = null;
      const sens = SENS[e];
      if (carrier === J) {
        const a = action;
        if (a && a.until > t) {
          if (a.k === 'dribbler' && a.def && estActif(a.def)) J.cible = [a.def.p[0] + sens * 5, a.def.p[1] + (YC - a.def.p[1]) * 0.1];
          else J.cible = borneJ(a.cible);
          J.sprint = true;
          vmaxC = a.k === 'attendre' ? 3 : a.k === 'dribbler' ? J.vS * 0.95 : J.vS * 0.85;
        } else { J.cible = borneJ([J.p[0] + sens * 8, J.p[1]]); J.sprint = false; vmaxC = 4.6; }
      } else if (mode === M_VOL && vol && vol.rec === J) {
        J.cible = borneJ(vol.aim); J.sprint = true;
      } else if (J.force && t < J.forceT) {
        J.cible = borneJ(J.force); J.sprint = true;
      } else if (presseur === J && sc && sc.S) {
        const gB: Point = [butX(sc.e), YC];
        const d = dist(sc.S.p, gB) || 1;
        J.cible = borneJ([sc.S.p[0] + ((gB[0] - sc.S.p[0]) / d) * 1.8, sc.S.p[1] + ((gB[1] - sc.S.p[1]) / d) * 1.8]); J.sprint = true;
      } else if (sc && sc.e === e && pe === e && (J === sc.S || J === sc.P) && mode !== M_ARRET) {
        if (J === sc.S) { J.cible = borneJ(sc.Z); J.sprint = t >= sc.tEff - 4.5; }
        else { J.cible = borneJ(sc.F); J.sprint = t >= sc.tEff - 5; }
      } else if (t >= J.dec) {
        J.dec = t + r.entre(0.4, 1.2);
        // le plus proche d'un ballon libre réagit tout de suite
        viser(J);
      }
      if (arret && arret.taker === J && mode === M_ARRET) {
        let pt: Point = arret.type === 'but' ? [LONGUEUR / 2, YC] : bp;
        // penalty : élan de quelques mètres, puis frappe
        if (arret.type === 'penalty' && t < arret.t1 - 1.1) pt = [bp[0] - SENS[J.e] * 4.5, bp[1] + 1.5];
        J.cible = [pt[0], pt[1]]; J.sprint = dist(J.p, pt) > 6; vmaxC = null;
      }
      bouger(J, vmaxC);
    }
    // les joueurs ne se marchent pas dessus
    for (let a = 0; a < 2; a++) for (let b = a; b < 2; b++) {
      const la = act[a as 0 | 1], lb = act[b as 0 | 1];
      for (let i = 0; i < la.length; i++) for (let k = a === b ? i + 1 : 0; k < lb.length; k++) {
        const A = la[i], B = lb[k];
        const dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1];
        const d = Math.hypot(dx, dy);
        if (d < 1.3 && d > 1e-6) {
          const pousse = (1.3 - d) * 0.25;
          const ux = (dx / d) * pousse, uy = (dy / d) * pousse;
          A.p = [A.p[0] - ux, A.p[1] - uy]; B.p = [B.p[0] + ux, B.p[1] + uy];
        }
      }
    }
  };

  // ── périodes et chances du moteur ──
  const periodes: [number, number, 0 | 1][] = [[0, MI_TEMPS, 0], [MI_TEMPS, 2 * MI_TEMPS, 1]];
  if (finMatch > 2 * MI_TEMPS) periodes.push([2 * MI_TEMPS, 2 * MI_TEMPS + 15 * SEC_PAR_MINUTE, 0], [2 * MI_TEMPS + 15 * SEC_PAR_MINUTE, finMatch, 1]);
  // les buts sur penalty sont joués par la mise en scène du penalty, pas par une occasion ordinaire
  const evts = m.evenements
    .filter((e) => ((e.type === 'but' && !e.penalty) || e.type === 'occasion' || e.type === 'arret' || e.type === 'poteau') && e.minute <= 120)
    .map((e) => ({ ev: e, te: tDe(e.minute), periode: periodes.findIndex(([a, b]) => tDe(e.minute) >= a && tDe(e.minute) < b) }))
    .sort((a, b) => a.te - b.te);
  let ke = 0;

  /** But du moteur que le temps n'a pas permis de mettre en scène : il est compté sans animation. */
  const butSansScene = (E: { ev: EvenementMatch }) => {
    if (E.ev.type === 'but') s.buts.push({ t, equipe: idx(E.ev.club), id: E.ev.joueur, passeur: E.ev.passeur, penalty: E.ev.penalty || undefined });
  };

  /** Fin d'une période : une chance ou un tir de but encore en cours est compté sans animation, le reste est abandonné. */
  const coupePeriode = () => {
    if (sc) butSansScene({ ev: sc.ev });
    if (vol && vol.kind === 'but' && vol.passeur) {
      const tireur = vol.passeur;
      s.buts.push({ t, equipe: tireur.e, id: tireur.id, passeur: vol.assist?.id, penalty: vol.ev && (vol.ev.type === 'penalty' || vol.ev.penalty) ? true : undefined });
    }
    if (fl && fl.phase === 1 && fl.penalty?.reussi) abandonner({ ...fl, cartes: [] });
    sc = null; fl = null;
  };

  const demarrerScript = (E: { ev: EvenementMatch; te: number; periode: number }) => {
    const e = idx(E.ev.club);
    const sens = SENS[e];
    const tEff = Math.max(t + 1, Math.min(Math.max(E.te, t + 5), finPer - 2));
    const Z: Point = [sens === 1 ? X1 - r.entre(9, 15) : X0 + r.entre(9, 15), YC + r.entre(-8, 8)];
    const F: Point = [Z[0] - sens * 12, Z[1] + (Z[1] >= YC ? -9 : 9)];
    sc = { ev: E.ev, e, tStart: t, tEff, urgent: Math.min(tEff + 4, finPer - 1.4), hard: Math.min(tEff + 8, finPer - 0.5), Z, F, S: null, P: null, periode: E.periode };
  };

  const resoudreScript = () => {
    if (!sc) return;
    const onz = act[sc.e];
    let S = onz.find((x) => x.id === sc!.ev.joueur) ?? null;
    if (!S) {
      const sens = SENS[sc.e];
      S = onz.filter((x) => !x.gk).sort((a, b) => (b.ligne === 'A' ? 1 : 0) - (a.ligne === 'A' ? 1 : 0) || (b.p[0] - a.p[0]) * sens)[0] ?? null;
    }
    sc.S = S;
    sc.P = sc.ev.passeur && sc.ev.passeur !== S?.id ? onz.find((x) => x.id === sc!.ev.passeur) ?? null : null;
  };

  // ── fautes : cartons et penalties du moteur ──
  const fautes: Faute[] = [];
  {
    const evC = m.evenements.filter((e) => e.minute <= 120);
    const pris = new Set<EvenementMatch>();
    const estCarton = (e: EvenementMatch) => e.type === 'jaune' || e.type === 'rouge';
    const ajouter = (ev0: EvenementMatch, e: 0 | 1, fautif: string, cs: EvenementMatch[], penalty: EvenementMatch | null) => {
      const tm = tDe(ev0.minute);
      const p = Math.max(0, periodes.findIndex(([a, b]) => tm >= a && tm < b));
      const [a, b] = periodes[p];
      const te = Math.max(a + 3, Math.min(tm, b - (penalty ? 20 : 8)));
      fautes.push({ te, e, fautif, cartes: cs.map((c) => c.type as 'jaune' | 'rouge'), penalty, periode: p, tDebut: te - (penalty ? 7 : 4), V: null, F: null, Z: [0, 0], vole: false, phase: 0 });
    };
    for (const ev of evC) {
      if (ev.type !== 'penalty' || !ev.fautif) continue;
      const cs = evC.filter((c) => estCarton(c) && !pris.has(c) && c.minute === ev.minute && c.joueur === ev.fautif);
      cs.forEach((c) => pris.add(c));
      ajouter(ev, idx(ev.club) === 0 ? 1 : 0, ev.fautif, cs, ev);
    }
    for (const ev of evC) {
      if (!estCarton(ev) || pris.has(ev) || !ev.joueur) continue;
      // un second jaune (jaune puis rouge à la même minute) ne forme qu'une faute
      const cs = evC.filter((c) => estCarton(c) && !pris.has(c) && c.minute === ev.minute && c.joueur === ev.joueur);
      cs.forEach((c) => pris.add(c));
      ajouter(ev, idx(ev.club), ev.joueur, cs, null);
    }
    fautes.sort((a, b) => a.te - b.te);
  }
  let kf = 0;
  let fl = null as Faute | null;

  /** Enregistre les cartons (affichage au-dessus du joueur) et l'expulsion éventuelle (le onze passe à dix). */
  const enregistrerCartes = (f: Faute, t0: number) => {
    f.cartes.forEach((c, k) => {
      s.cartons.push({ t: t0 + k * 1.1, equipe: f.e, id: f.fautif, type: c });
      s.faits.push({
        t: t0 + k * 1.1, type: c,
        texte: c === 'jaune' ? `Carton jaune pour ${nom(f.fautif)}` : f.cartes.length > 1 ? `Deuxième jaune : ${nom(f.fautif)} est expulsé` : `Carton rouge : ${nom(f.fautif)} est expulsé`,
      });
    });
    if (f.cartes.includes('rouge')) s.exclusions.push({ t: t0 + f.cartes.length * 1.1 + 0.4, equipe: f.e, id: f.fautif, de: null, vers: null, t0: 0 });
  };

  /** Pas de mise en scène possible (temps manquant) : les cartons et le but sur penalty comptent quand même. */
  const abandonner = (f: Faute) => {
    enregistrerCartes(f, t);
    if (f.penalty?.reussi) s.buts.push({ t, equipe: f.e === 0 ? 1 : 0, id: f.penalty.joueur, penalty: true });
  };

  const demarrerFaute = (f: Faute) => {
    f.F = act[f.e].find((x) => x.id === f.fautif) ?? null;
    if (!f.F) { abandonner(f); return; }
    if (f.penalty) {
      const vE: 0 | 1 = f.e === 0 ? 1 : 0;
      const T = act[vE].find((x) => x.id === f.penalty!.joueur) ?? null;
      f.V = act[vE].filter((x) => !x.gk && x !== T).sort((a, b) => (a.ligne === 'A' ? 0 : 1) - (b.ligne === 'A' ? 0 : 1) || dist(a.p, bp) - dist(b.p, bp))[0] ?? null;
      if (!f.V) { abandonner(f); return; }
      f.Z = [butX(vE) - SENS[vE] * r.entre(11.5, 14.5), YC + r.entre(-8, 8)];
    }
    fl = f;
  };

  /** Faute sans penalty : le défenseur fauche le porteur, coup franc pour l'autre équipe. */
  const commettreFaute = (f: Faute, C: SJ, F: SJ) => {
    texte(`Faute de ${nom(F)} sur ${nom(C)}`);
    s.sifflets.push(t);
    C.lent = t + 0.9; F.force = null;
    enregistrerCartes(f, t + 0.4);
    carrier = null; vol = null; pending = null; action = null; lastTouch = null;
    bp = [C.p[0], C.p[1]]; bv = [0, 0];
    mode = M_ARRET; pe = C.e;
    arret = { type: 'coupfranc', taker: C, t1: t + 3 + (f.cartes.includes('rouge') ? 1.6 : 0) };
    fl = null;
  };

  /** Faute dans la surface : le ballon est posé sur le point de penalty, le tireur du moteur face au gardien. */
  const commettrePenalty = (f: Faute, V: SJ, F: SJ) => {
    const vE: 0 | 1 = f.e === 0 ? 1 : 0;
    const T = act[vE].find((x) => x.id === f.penalty!.joueur) ?? act[vE].filter((x) => !x.gk).sort((a, b) => b.tir - a.tir)[0] ?? V;
    texte(`Penalty pour ${equipes[vE].club.court} ! Faute de ${nom(F)} sur ${nom(V)}`);
    s.sifflets.push(t);
    s.annonces.push({ t, texte: 'PENALTY !' });
    V.lent = t + 1.2; F.force = null;
    enregistrerCartes(f, t + 0.5);
    carrier = null; vol = null; pending = null; action = null; lastTouch = null;
    bp = [butX(vE) - SENS[vE] * 11, YC]; bv = [0, 0];
    mode = M_ARRET; pe = vE;
    arret = { type: 'penalty', taker: T, t1: t + 4.2 };
    f.phase = 1;
  };

  /** Le tireur frappe : l'issue (but, arrêt, poteau, à côté) est celle du moteur. */
  const tirerPenalty = (T: SJ) => {
    const ev = fl?.penalty ?? null;
    fl = null; arret = null;
    const x = r.x();
    const kind: NonNullable<Vol['kind']> = ev && ev.reussi ? 'but' : x < 0.55 ? 'arret' : x < 0.78 ? 'poteau' : 'hors';
    s.chances.push({ t, type: kind === 'but' ? 'but' : kind === 'arret' ? 'arret' : kind === 'poteau' ? 'poteau' : 'occasion', id: T.id });
    bp = [butX(T.e) - SENS[T.e] * 11, YC];
    lancerTir(T, kind, ev, null);
    if (kind === 'but' && vol) vol.texteBut = `BUT sur penalty ! ${nom(T)}`;
  };

  const gererFaute = () => {
    const f = fl;
    if (!f || f.phase === 1) return;
    const F = f.F;
    if (!F || !estActif(F)) { fl = null; abandonner(f); return; }
    const vE: 0 | 1 = f.e === 0 ? 1 : 0;
    if (f.penalty) {
      const V = f.V!;
      if (!estActif(V)) { fl = null; abandonner(f); return; }
      V.duelCd = t + 1;
      if (carrier === V && mode === M_PORTE) { action = { k: 'conduire', cible: f.Z, until: t + 0.5 }; cdec = t + 1; }
      else if (mode !== M_ARRET && t >= f.te - 6 && !(mode === M_VOL && vol && (vol.rec === V || vol.type === 'tir'))) volerBalle(V);
      F.force = [V.p[0], V.p[1]]; F.forceT = t + 0.3;
      const dansSurface = Math.abs(V.p[0] - butX(vE)) < 16 && Math.abs(V.p[1] - YC) < 19;
      if (carrier === V && ((dansSurface && dist(F.p, V.p) < 2.4 && t >= f.te - 1.5) || t >= f.te + 7)) {
        if (!dansSurface) { V.p = [f.Z[0], f.Z[1]]; V.v = [0, 0]; F.p = [f.Z[0] - SENS[vE] * 1.3, f.Z[1] + 0.4]; }
        commettrePenalty(f, V, F);
      } else if (t >= f.te + 9 && carrier !== V) {
        prendre(V); bp = [V.p[0], V.p[1]];
      }
      return;
    }
    const C = carrier && carrier.e === vE && mode === M_PORTE ? carrier : null;
    F.force = [bp[0], bp[1]]; F.forceT = t + 0.3;
    if (!C) {
      // le ballon doit être à l'équipe victime de la faute
      if (t >= f.te - 1 && (mode === M_LIBRE || (mode === M_PORTE && carrier && carrier.e === f.e))) { const J = proches[vE][0]; if (J) volerBalle(J); }
      return;
    }
    if (dist(F.p, C.p) < 2 && t >= f.te - 1.5) commettreFaute(f, C, F);
    else if (t >= f.te + 6) { F.p = [C.p[0] + SENS[vE] * 1.2, C.p[1] + 0.6]; commettreFaute(f, C, F); }
  };

  // ── enregistrement ──
  const enregistrer = (i: number) => {
    for (const e of [0, 1] as const) {
      const a = act[e], dst = s.pos[e];
      for (let k = 0; k < 11; k++) {
        const J = a[Math.min(k, a.length - 1)];
        dst[i * 22 + k * 2] = J ? J.p[0] : LONGUEUR / 2;
        dst[i * 22 + k * 2 + 1] = J ? J.p[1] : YC;
      }
    }
    s.bx[i] = bp[0]; s.by[i] = bp[1];
    let h = 0, et: number = BALLE.LIBRE;
    s.ox[i] = bp[0]; s.oy[i] = bp[1];
    if (mode === M_PORTE) et = BALLE.PORTE;
    else if (mode === M_ARRET) et = BALLE.ARRET;
    else if (mode === M_VOL && vol) {
      et = vol.type === 'tir' ? BALLE.TIR : BALLE.PASSE;
      s.ox[i] = vol.de[0]; s.oy[i] = vol.de[1];
      if (vol.arc) h = Math.sin(Math.PI * clamp(vol.parcouru / (vol.total || 1), 0, 1)) * vol.arc;
    }
    s.bh[i] = h;
    s.etat[i] = et;
    s.porteur[i] = mode === M_PORTE && carrier ? num(carrier.id) : -1;
    s.receveur[i] = mode === M_VOL && vol && vol.rec ? num(vol.rec.id) : -1;
    s.poss[i] = pe;
  };

  // ── boucle principale ──
  for (let i = 0; i < n; i++) {
    t = i * DT;
    SENS = [sensAttaque(0, t), sensAttaque(1, t)];
    majActifs();
    if (per + 1 < periodes.length && t >= periodes[per + 1][0] - 1e-9) {
      per++;
      finPer = periodes[per][1];
      if (per > 0) coupePeriode();
      placerEngagement(periodes[per][2], true, 1.4, 'engagement');
    }

    // fautes du moteur (cartons, penalties) : celles qu'on n'a pas eu le temps de jouer comptent quand même
    while (kf < fautes.length && (fautes[kf].periode < per || (fautes[kf].periode === per && t >= finPer - (fautes[kf].penalty ? 9 : 4)))) abandonner(fautes[kf++]);
    if (!fl && !sc && kf < fautes.length && fautes[kf].periode === per && t >= fautes[kf].tDebut) demarrerFaute(fautes[kf++]);

    // chances du moteur (elles passent avant une simple faute : un but ne doit jamais être perdu)
    if (!sc) {
      while (ke < evts.length && evts[ke].periode < per) butSansScene(evts[ke++]);
      const due = ke < evts.length && evts[ke].periode === per && t >= evts[ke].te - 9.5 && t < finPer - 0.8;
      if (due && fl && !fl.penalty && fl.phase === 0) { const f = fl; fl = null; abandonner(f); }
      if (due && !fl) { demarrerScript(evts[ke]); ke++; }
    }
    gererFaute();
    resoudreScript();
    if (sc && sc.S) {
      const S = sc.S;
      // dernier recours : l'équipe récupère le ballon, puis le tir est joué
      const aBalle = (mode === M_PORTE && carrier && carrier.e === sc.e) || (mode === M_VOL && vol && vol.type === 'passe' && (vol.passeur ? vol.passeur.e : vol.rec?.e) === sc.e) || (mode === M_ARRET && pe === sc.e);
      if (t >= sc.urgent && !aBalle && mode !== M_LIBRE) {
        const J = proches[sc.e][0] ?? S;
        volerBalle(J);
      }
      if (t >= sc.hard) {
        if (carrier !== S || mode !== M_PORTE) { prendre(S); bp = [S.p[0], S.p[1]]; }
        tirerScript(S);
      }
    }

    if (mode === M_PORTE && carrier && estActif(carrier) && t >= cdec && t >= holdUntil && !(fl && fl.V === carrier)) decider(carrier);
    majBalle();
    etapeJoueurs();
    enregistrer(i);
  }
  while (kf < fautes.length) abandonner(fautes[kf++]);
  // un but du moteur ne doit jamais manquer, même si le temps a manqué pour le jouer
  while (ke < evts.length) butSansScene(evts[ke++]);
  coupePeriode();
  return s;
}

const cacheScenarios: { cle: string; s: Scenario }[] = [];

/** Scénario d'un match, gardé en mémoire (les relectures de buts ne recalculent pas tout). Les 3 derniers sont conservés. */
export function scenarioDe(etat: EtatJeu, m: Match): Scenario {
  const cle = `${etat.graine}|${m.id}|${m.evenements.length}|${m.score?.join('-')}|${JSON.stringify(m.interventions ?? [])}`;
  const k = cacheScenarios.findIndex((c) => c.cle === cle);
  if (k >= 0) return cacheScenarios[k].s;
  const s = creerScenario(etat, m);
  cacheScenarios.push({ cle, s });
  if (cacheScenarios.length > 3) cacheScenarios.shift();
  return s;
}

// ───────────────────────── Relecture ─────────────────────────

export interface JoueurA { id: string; e: 0 | 1; slot: number; gardien: boolean; x: number; y: number; vx: number; vy: number }

/** Joueurs en jeu à l'instant t, positions interpolées entre deux pas enregistrés. */
export function joueursA(s: Scenario, t: number): JoueurA[] {
  const f = Math.min(s.n - 2, Math.max(0, t / DT));
  const i = Math.floor(f), u = f - i;
  const res: JoueurA[] = [];
  for (const e of [0, 1] as const) {
    const a = onzeA(s, e, i * DT), b = onzeA(s, e, (i + 1) * DT);
    const P = s.pos[e];
    a.ids.forEach((id, k) => {
      const mm = b.ids[k] === id ? u : 0;
      const x0 = P[i * 22 + k * 2], y0 = P[i * 22 + k * 2 + 1];
      const x1 = mm ? P[(i + 1) * 22 + k * 2] : x0, y1 = mm ? P[(i + 1) * 22 + k * 2 + 1] : y0;
      res.push({ id, e, slot: k, gardien: a.d.lignes[a.orig[k]] === 'G', x: x0 + (x1 - x0) * mm, y: y0 + (y1 - y0) * mm, vx: (x1 - x0) / DT, vy: (y1 - y0) / DT });
    });
  }
  return res;
}

/** Vitesse de marche d'un joueur expulsé qui quitte le terrain (m/s). */
const MARCHE = 3.4;

/** Joueurs expulsés qui quittent la pelouse en marchant vers la ligne de touche (hors du onze, donc à part). */
export function sortantsA(s: Scenario, t: number): JoueurA[] {
  const res: JoueurA[] = [];
  for (const x of s.exclusions) {
    if (!x.de || !x.vers || t < x.t0) continue;
    const d = Math.hypot(x.vers[0] - x.de[0], x.vers[1] - x.de[1]) || 1;
    const u = (t - x.t0) * MARCHE / d;
    if (u >= 1) continue;
    res.push({ id: x.id, e: x.equipe, slot: -1, gardien: false, x: x.de[0] + (x.vers[0] - x.de[0]) * u, y: x.de[1] + (x.vers[1] - x.de[1]) * u, vx: 0, vy: 0 });
  }
  return res;
}

export interface BalleA { p: Point; hauteur: number; etat: number; de: Point; porteur: string | null; receveur: string | null; poss: 0 | 1 }

/** Ballon à l'instant t (interpolé). */
export function ballonA(s: Scenario, t: number): BalleA {
  const f = Math.min(s.n - 2, Math.max(0, t / DT));
  const i = Math.floor(f), u = f - i;
  const x0 = s.bx[i], y0 = s.by[i], x1 = s.bx[i + 1], y1 = s.by[i + 1];
  const saut = Math.hypot(x1 - x0, y1 - y0) > 7;
  const mm = saut ? 0 : u;
  const j = u > 0.5 ? i + 1 : i;
  return {
    p: [x0 + (x1 - x0) * mm, y0 + (y1 - y0) * mm],
    hauteur: s.bh[i] + (s.bh[i + 1] - s.bh[i]) * mm,
    etat: s.etat[j], de: [s.ox[j], s.oy[j]],
    porteur: s.porteur[j] >= 0 ? s.ids[s.porteur[j]] : null,
    receveur: s.receveur[j] >= 0 ? s.ids[s.receveur[j]] : null,
    poss: s.poss[j] as 0 | 1,
  };
}

/** Dernier texte de commentaire à l'instant t. */
export function texteA(s: Scenario, t: number): string | undefined {
  const l = s.textes;
  let lo = 0, hi = l.length - 1, res = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (l[mid].t <= t) { res = mid; lo = mid + 1; } else hi = mid - 1; }
  return res >= 0 ? l[res].texte : undefined;
}

/** Cumul des actions d'un joueur jusqu'à l'instant t. */
export interface CumulJoueur { passeOk: number; passeKo: number; dribOk: number; dribKo: number; tacle: number; inter: number; defKo: number; tir: number; but: number; passeD: number; arret: number }
export const cumulVide = (): CumulJoueur => ({ passeOk: 0, passeKo: 0, dribOk: 0, dribKo: 0, tacle: 0, inter: 0, defKo: 0, tir: 0, but: 0, passeD: 0, arret: 0 });

/** Cumul par joueur des actions enregistrées jusqu'à t. */
export function cumulerStats(s: Scenario, t: number): Map<string, CumulJoueur> {
  const res = new Map<string, CumulJoueur>();
  for (const st of s.stats) {
    if (st.t > t) break;
    let c = res.get(st.id);
    if (!c) { c = cumulVide(); res.set(st.id, c); }
    c[st.type]++;
  }
  return res;
}

/** Mini-note en direct : 6,0 + actions pondérées (bornée 3-10). */
export function noteDirect(c: CumulJoueur | undefined): number {
  if (!c) return 6;
  const v = 6 + 0.03 * c.passeOk - 0.22 * c.passeKo + 0.3 * c.dribOk - 0.25 * c.dribKo + 0.3 * c.tacle + 0.25 * c.inter - 0.22 * c.defKo
    + 0.1 * c.tir + 1.0 * c.but + 0.6 * c.passeD + 0.5 * c.arret;
  return clamp(v, 3, 10);
}
