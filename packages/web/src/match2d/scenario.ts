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
import { attribut, decrireBlessure, instantEvenement, instantMatch, type Club, type EtatJeu, type EvenementMatch, type Joueur, type Ligne, type Match } from '@club-manager/engine';

export const LONGUEUR = 105;
export const LARGEUR = 68;
/** Secondes réelles par minute de match : 4 minutes réelles pour 45 minutes. */
export const SEC_PAR_MINUTE = 240 / 45;

/** Une période à l'écran (mi-temps ou prolongation), de `debut` à `fin` en secondes, temps additionnel compris. */
export interface Periode {
  debut: number; fin: number;
  /** minute de départ (0, 45, 90, 105), durée réglementaire (45 ou 15) et minutes de temps additionnel */
  base: number; duree: number; ajout: number;
}

/** Périodes d'un match joué : deux mi-temps, plus les prolongations éventuelles, avec leur temps additionnel. */
export function periodesDe(m: Match): Periode[] {
  const REGLEMENT: [number, number][] = [[0, 45], [45, 45], [90, 15], [105, 15]];
  const n = m.prolongation || m.tab ? 4 : 2;
  const res: Periode[] = [];
  let t = 0;
  for (let p = 0; p < n; p++) {
    const [base, duree] = REGLEMENT[p];
    const ajout = m.tempsAdditionnel?.[p] ?? 0;
    const fin = t + (duree + ajout) * SEC_PAR_MINUTE;
    res.push({ debut: t, fin, base, duree, ajout });
    t = fin;
  }
  return res;
}

/** Période en cours à l'instant t (la fin d'une période lui appartient encore). */
function periodeA(per: Periode[], t: number): Periode {
  return per.find((p) => t <= p.fin) ?? per[per.length - 1];
}

/** Ce qu'affiche le chronomètre à l'instant t : minutes écoulées, « 45+2 » s'écrit 45,02. */
export function instantA(s: Scenario, t: number): number {
  const P = periodeA(s.periodes, t);
  const k = Math.floor(Math.max(0, t - P.debut) / SEC_PAR_MINUTE + 1e-9);
  return k <= P.duree ? P.base + k : instantMatch(P.base + P.duree, Math.min(k, P.duree + P.ajout) - P.duree);
}

/** Minute du moteur qui se joue à l'instant t (la minute en cours, 1 de plus que le chronomètre). */
export function instantMoteurA(s: Scenario, t: number): number {
  const P = periodeA(s.periodes, t);
  const k = Math.floor(Math.max(0, t - P.debut) / SEC_PAR_MINUTE + 1e-9) + 1;
  if (k <= P.duree) return P.base + k;
  return instantMatch(P.base + P.duree, Math.min(k - P.duree, P.ajout));
}

/** Minute du moteur où appliquer un changement décidé à l'instant t : environ une minute plus tard (à la reprise après la pause). */
export function instantIntervention(s: Scenario, t: number): number {
  const P = periodeA(s.periodes, t);
  const k = s.periodes.indexOf(P);
  const t2 = t + SEC_PAR_MINUTE;
  if (t2 >= P.fin && k + 1 < s.periodes.length) return s.periodes[k + 1].base + 1;
  return instantMoteurA(s, Math.min(t2, P.fin - 0.01));
}

/** Instant de la scène (secondes) où se joue une minute du moteur (45,02 = 2e minute de temps additionnel). */
export function tempsDeInstant(per: Periode[], instant: number): number {
  const minute = Math.floor(instant + 1e-6);
  const ajout = Math.round((instant - minute) * 100);
  const P = per.find((p) => minute <= p.base + p.duree) ?? per[per.length - 1];
  const ecoule = ajout > 0 ? P.duree + Math.min(ajout, Math.max(1, P.ajout)) : Math.min(minute, P.base + P.duree) - P.base;
  return P.debut + (ecoule - 0.5) * SEC_PAR_MINUTE;
}
/** Pas de la simulation (secondes). */
export const DT = 0.1;
/** secondes pendant lesquelles un blessé reste au sol avant d'être remplacé */
const SOINS = 3.5;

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
  /** blessés soignés sur la pelouse, au sol de `t` à `fin` */
  soins: { t: number; fin: number; id: string }[];
  /** annonces à l'écran : grandes (« PENALTY ! ») ou petit bandeau d'arrêt de jeu (faute, touche, corner…) ;
   *  `fin` : le bandeau reste affiché jusque-là (coup franc : jusqu'à ce qu'il soit joué) */
  annonces: { t: number; texte: string; petit?: boolean; couleur?: string; fin?: number }[];
  /** coups francs et penalties : de la faute jusqu'à la frappe, l'écran ralentit pour qu'on voie la mise en place */
  ralentis: [number, number][];
  /** tous les tirs joués (dans l'ordre) : équipe, issue, distance au but (m) */
  tirs: { t: number; equipe: 0 | 1; kind: 'but' | 'arret' | 'poteau' | 'hors' | 'contre'; d: number }[];
  /** arrêts de jeu : `equipe` = celle qui obtient la remise en jeu (touche, corner, sortie de but, coup franc, penalty) */
  jeu: { t: number; type: 'touche' | 'corner' | 'sortie' | 'faute' | 'horsjeu' | 'penalty'; equipe: 0 | 1 }[];
  duree: number;
  /** noms courts des joueurs présents */
  noms: Record<string, string>;
  /** initiales des joueurs présents */
  initiales: Record<string, string>;
  /** table des identifiants (les index des tableaux ci-dessous y renvoient) */
  ids: string[];
  /** mi-temps (et prolongations) avec leur temps additionnel */
  periodes: Periode[];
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
export function sensAttaque(s: { periodes: Periode[] }, equipe: 0 | 1, t: number): 1 | -1 {
  const k = s.periodes.findIndex((p) => t < p.fin);
  const domDroite = (k < 0 ? s.periodes.length - 1 : k) % 2 === 0;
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
  /** blessé : immobile au sol jusqu'à cet instant */
  sol: number;
  duelCd: number;
  force: Point | null; forceT: number;
  vS: number; dri: number; def: number; pas: number; tir: number; phy: number; vit: number;
  /** forme du jour d'après la note du moteur (≈ 0,7 … 1,3) */
  fm: number;
  /** écart de niveau avec la moyenne des 22 titulaires (-14 … +14 points de note) */
  ec: number;
}

interface Vol {
  type: 'passe' | 'tir';
  de: Point;
  passeur: SJ | null;
  rec: SJ | null;
  aim: Point;
  v: number;
  t0: number;
  /** ballon dégagé hors du terrain : personne ne peut l'arrêter */
  degage?: boolean;
  /** receveur hors-jeu au départ de la passe : sifflé à la réception */
  horsJeu?: boolean;
  /** passeur serré de près : sa passe ratée peut finir hors du terrain (sinon elle s'arrête avant la ligne) */
  serre?: boolean;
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

interface Arret {
  type: 'engagement' | 'touche' | 'sortie' | 'corner' | 'but' | 'arret' | 'coupfranc' | 'penalty'; taker: SJ | null; t1: number; pt: Point;
  /** coup franc près du but : l'équipe qui défend forme un mur */
  mur?: boolean;
}
interface Action { k: 'conduire' | 'dribbler' | 'attendre'; cible: Point; until: number; def?: SJ }

/** Faute mise en scène : cartons et/ou penalty du moteur. */
interface Faute {
  te: number; e: 0 | 1; fautif: string; cartes: ('jaune' | 'rouge')[]; penalty: EvenementMatch | null; periode: number;
  tDebut: number; V: SJ | null; F: SJ | null; Z: Point; vole: boolean; phase: 0 | 1;
}

interface Script {
  ev: EvenementMatch; e: 0 | 1; tStart: number; tEff: number; urgent: number; hard: number; Z: Point; F: Point;
  S: SJ | null; P: SJ | null; periode: number;
  /** joueur qui a pris l'occasion à son compte (seul face au but) : il remplace le tireur prévu d'un tir non marqué */
  tireur?: SJ;
  /** duels gagnés d'office par l'équipe de l'action : un seul, ensuite la défense temporise et l'action passe par des passes */
  duels: number;
}

const M_PORTE = 0, M_VOL = 1, M_LIBRE = 3, M_ARRET = 4;
/** ballon qui roule librement : vitesse gardée à chaque pas */
const FROTTEMENT = 0.965;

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
  // mi-temps (et prolongations) avec leur temps additionnel : la scène dure ce que le match a duré
  const decoupage = periodesDe(m);
  const finMatch = decoupage[decoupage.length - 1].fin;
  /** instant du moteur (45,02 en temps additionnel) → seconde de la scène */
  const tDe = (instant: number) => Math.min(finMatch - 1, Math.max(3, tempsDeInstant(decoupage, instant)));
  /** seconde de la scène où se joue un événement du moteur */
  const tEv = (ev: EvenementMatch) => tDe(instantEvenement(ev));
  const equipes: [EquipeScene, EquipeScene] = [preparerEquipe(etat, m, 'dom', tDe), preparerEquipe(etat, m, 'ext', tDe)];

  // force relative des équipes (possession, duels) d'après les cotes d'avant-match
  const cotes = m.cotes ?? [0.4, 0.25, 0.35];
  const forceDom = Math.min(0.68, Math.max(0.32, 0.5 + (cotes[0] - cotes[2]) * 0.45));
  const force = (e: 0 | 1) => (e === 0 ? forceDom : 1 - forceDom);

  // les remplacements attendent un arrêt de jeu : `t` reste infini tant qu'ils ne sont pas faits
  const attente: { prevu: number; entrants: string[]; sort?: string; appliquer: (t: number) => void }[] = [];
  /** Un entrant qui marque, passe ou commet une faute juste après doit être sur le terrain avant l'action. */
  const prevuPour = (tm: number, entrants: string[]) => {
    const actes = m.evenements.filter((x) => x.type !== 'remplacement' && tEv(x) >= tm - 0.5 * SEC_PAR_MINUTE && tEv(x) <= tm + 2.5 * SEC_PAR_MINUTE
      && entrants.some((id) => x.joueur === id || x.passeur === id || x.fautif === id));
    return actes.length ? Math.min(tm - 4, tEv(actes[0]) - 18) : tm - 4;
  };
  const faits: Fait[] = [];
  const changements = m.evenements.filter((e) => e.type === 'remplacement').map((e) => ({ t: Infinity, tm: tEv(e), equipe: idx(e.club), entre: e.joueur!, sort: e.remplace! }));
  for (const c of changements) {
    attente.push({
      prevu: prevuPour(c.tm, [c.entre]), entrants: [c.entre], sort: c.sort,
      appliquer: (t) => {
        c.t = t;
        bandeau(`CHANGEMENT · ${nom(c.entre)} remplace ${nom(c.sort)}`);
        faits.push({ t, type: 'remplacement', texte: `Changement : ${etat.joueurs[c.entre]?.nom} remplace ${etat.joueurs[c.sort]?.nom}` });
      },
    });
  }
  // un changement de tactique avec remplacement attend lui aussi l'arrêt de jeu (sans remplacement, il est immédiat)
  for (const e of [0, 1] as const) {
    const ph = equipes[e].phases;
    for (let k = 1; k < ph.length; k++) {
      const entrants = ph[k].titulaires.filter((id) => !ph[k - 1].titulaires.includes(id));
      if (!entrants.length) continue;
      const p = ph[k];
      const prevu = prevuPour(p.t, entrants);
      p.t = Infinity;
      attente.push({ prevu, entrants, appliquer: (t) => { p.t = t; } });
    }
  }
  attente.sort((a, b) => a.prevu - b.prevu);
  for (const e of m.evenements) {
    if (e.type === 'blessure') faits.push({ t: tEv(e), type: e.type, texte: `Blessure : ${etat.joueurs[e.joueur!]?.nom} se blesse${e.libelle ? ` (${decrireBlessure(e.libelle)})` : ''}` });
  }

  const n = Math.ceil(finMatch / DT) + 3;
  const s: Scenario = {
    equipes, changements, faits, buts: [], exclusions: [], cartons: [], sifflets: [], soins: [], annonces: [], ralentis: [], tirs: [], jeu: [], duree: finMatch, noms: {}, initiales: {}, ids: [], periodes: decoupage, n,
    pos: [new Float32Array(n * 22), new Float32Array(n * 22)],
    bx: new Float32Array(n), by: new Float32Array(n), bh: new Float32Array(n), ox: new Float32Array(n), oy: new Float32Array(n),
    etat: new Uint8Array(n), porteur: new Int16Array(n).fill(-1), receveur: new Int16Array(n).fill(-1), poss: new Uint8Array(n),
    textes: [], stats: [], chances: [],
  };
  // le quatrième arbitre lève son panneau à la fin du temps réglementaire de chaque période
  for (const p of decoupage) {
    if (p.ajout > 0) s.annonces.push({ t: p.debut + p.duree * SEC_PAR_MINUTE, texte: `TEMPS ADDITIONNEL · +${p.ajout} MIN`, petit: true });
  }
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
  let finPer = decoupage[0].fin;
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

  // niveau moyen du match : les écarts à cette moyenne sont accentués à l'écran
  const titulaires = [...equipes[0].phases[0].titulaires, ...equipes[1].phases[0].titulaires];
  const noteMoyenne = titulaires.reduce((a, id) => a + (etat.joueurs[id]?.note ?? 70), 0) / (titulaires.length || 1);

  const creer = (id: string, e: 0 | 1, p: Point): SJ => {
    const j = etat.joueurs[id];
    const note = m.notes?.[id];
    const fm = note == null ? 1 : clamp(1 + (note - 6.5) * 0.09, 0.55, 1.5);
    const g = (a: 'VIT' | 'TIR' | 'PAS' | 'DRI' | 'DEF' | 'PHY') => (j ? attribut(j, a) : 65);
    const vit = g('VIT');
    const ec = clamp((j?.note ?? noteMoyenne) - noteMoyenne, -14, 14);
    const sj: SJ = {
      id, e, slot: 0, ligne: j?.ligne ?? 'M', anc: [0.5, 0.5], gk: j?.ligne === 'G',
      p: [p[0], p[1]], v: [0, 0], cible: [p[0], p[1]], sprint: false, dec: t + r.x() * 0.8, lent: 0, sol: 0, duelCd: 0, force: null, forceT: 0,
      vS: j?.ligne === 'G' ? 6 : 6.2 + (vit - 50) * 0.06 + ec * 0.04, dri: g('DRI'), def: g('DEF'), pas: g('PAS'), tir: g('TIR'), phy: g('PHY'), vit, fm, ec,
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

  /** Profondeur de la ligne de défense (0 = son but) : juste derrière le ballon, sans descendre sous l'entrée de sa surface. */
  const ligneDefense = (avance: number) => (avance < 0.17 ? Math.max(0.08, avance - 0.02) : clamp(avance - 0.08, 0.15, 0.55));

  /** La ligne couvre aussi l'attaquant le plus avancé : il ne doit pas se retrouver seul. */
  const profDefense = (e: 0 | 1) => {
    let x = ligneDefense(avanceDe(e, bp));
    for (const o of act[e === 0 ? 1 : 0]) if (!o.gk) x = Math.min(x, avanceDe(e, o.p) - 0.025);
    return Math.max(0.08, x);
  };

  /** Position « de base » d'un joueur selon le ballon et la possession (blocs qui coulissent). */
  const zoneDe = (J: SJ, poss: boolean): Point => {
    const sens = SENS[J.e];
    const ax = J.anc[0];
    const ay = sens === 1 ? J.anc[1] : 1 - J.anc[1];
    const avance = avanceDe(J.e, bp);
    const bloc = J.gk ? 0.04 * (avance - 0.5) : 0.5 * (avance - 0.5) + (poss ? 0.07 : -0.05);
    let x = clamp(ax + bloc, 0.02, 0.96);
    if (!J.gk && !poss) {
      if (J.ligne === 'D') x = profDefense(J.e);
      else x = clamp(x, J.ligne === 'M' ? 0.24 : 0.34, Math.max(0.34, avance + (J.ligne === 'M' ? 0.16 : 0.3)));
    }
    const large = !poss && J.ligne === 'D' ? 0.5 + (ay - 0.5) * 0.65 : ay;
    const y = J.gk ? 0.5 + (bp[1] / LARGEUR - 0.5) * 0.25 : large + (bp[1] / LARGEUR - large) * 0.28;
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
        J.p = [x, z[1]]; J.v = [0, 0]; J.cible = [x, z[1]]; J.lent = 0; J.sol = 0; J.force = null;
      }
      if (kick) { kick.p = [LONGUEUR / 2 - SENS[eq] * 0.8, YC]; kick.cible = [kick.p[0], kick.p[1]]; }
    }
    arret = { type, taker: kick ?? null, t1: t + delai, pt: [bp[0], bp[1]] };
    typeReprise = null;
  };

  const bandeau = (texte: string, couleur?: string) => s.annonces.push({ t, texte, petit: true, couleur });

  /** Arrête le jeu : ballon posé en `pt`, `taker` le remettra en jeu après `delai` secondes. */
  const arreter = (type: Arret['type'], taker: SJ | null, pt: Point, delai: number) => {
    carrier = null; vol = null; pending = null; action = null;
    bv = [0, 0]; mode = M_ARRET;
    if (taker) pe = taker.e;
    // le ballon ne saute pas : il revient en roulant au point de remise en jeu
    arret = { type, taker, t1: t + delai, pt: [pt[0], pt[1]] };
    // chacun réagit à l'arrêt sans attendre sa prochaine décision
    for (const e of [0, 1] as const) for (const J of act[e]) { J.dec = Math.min(J.dec, t + r.entre(0.05, 0.4)); J.force = null; }
  };

  /** Dans la surface de réparation que défend l'équipe `e` (avec une petite marge). */
  const dansSaSurface = (e: 0 | 1, p: Point) => Math.abs(p[0] - (SENS[e] === 1 ? X0 : X1)) < 17.5 && Math.abs(p[1] - YC) < 21;

  /** Ballon envoyé hors du terrain par `J` (dégagement, parade, contre). */
  const degager = (J: SJ, aim: Point, v = 19) => {
    carrier = null; action = null; pending = null; mode = M_VOL; lastTouch = J;
    vol = { type: 'passe', de: [bp[0], bp[1]], passeur: J, rec: null, aim, v, t0: t, total: dist(bp, aim), parcouru: 0, arc: 0, degage: true };
  };
  const versTouche = (): Point => [clamp(bp[0] + r.entre(-7, 7), X0 + 3, X1 - 3), bp[1] < YC ? Y0 - 1.8 : Y1 + 1.8];
  /** Derrière la ligne de but que défend `e` (corner), à côté des poteaux. */
  const versCorner = (e: 0 | 1): Point => [SENS[e] === 1 ? X0 - 1.8 : X1 + 1.8, clamp(bp[1] + (bp[1] < YC ? -9 : 9), Y0 + 2, Y1 - 2)];

  /** Faute : le jeu s'arrête, coup franc pour la victime. */
  const siffler = (F: SJ, C: SJ, duree: number, carton?: 'jaune' | 'rouge') => {
    // faute dangereuse (celle que le moteur sanctionne d'un carton) : nommée comme telle, la victime reste un moment au sol
    texte(carton ? `Faute ${carton === 'rouge' ? 'grave' : 'dangereuse'} de ${nom(F)} sur ${nom(C)}` : `Faute de ${nom(F)} sur ${nom(C)}`);
    s.sifflets.push(t);
    bandeau(carton ? `FAUTE ${carton === 'rouge' ? 'GRAVE' : 'DANGEREUSE'} de ${nom(F)}` : `FAUTE de ${nom(F)}`);
    s.annonces.push({ t: t + 1.1, texte: `COUP FRANC · ${equipes[C.e].club.court}`, petit: true });
    s.jeu.push({ t, type: 'faute', equipe: C.e });
    C.lent = t + 0.9;
    if (carton) { C.sol = t + (carton === 'rouge' ? 2.2 : 1.3); C.v = [0, 0]; C.lent = C.sol + 0.6; }
    // pas de coup franc dans la surface (ce serait un penalty) : le ballon est reculé à son entrée
    const pt: Point = [C.p[0], C.p[1]];
    if (dansSaSurface(F.e, pt)) pt[0] = SENS[F.e] === 1 ? X0 + 18 : X1 - 18;
    lastTouch = null;
    arreter('coupfranc', C, pt, duree);
    if (arret) arret.mur = dist(pt, [butX(C.e), YC]) < 32;
    F.force = [pt[0] + SENS[C.e] * 2, pt[1] + 1]; F.forceT = t + 1.2;
  };

  /** Le ballon sort : touche, sortie de but ou corner. */
  const sortie = () => {
    const lt = lastTouch ? lastTouch.e : pe;
    const prem = lastTouch;
    pending = null; carrier = null; vol = null; action = null;
    const adv: 0 | 1 = lt === 0 ? 1 : 0;
    let type: Arret['type'];
    let taker: SJ | undefined;
    let pt: Point;
    if (bp[0] >= X0 && bp[0] <= X1) {
      // touche : l'équipe adverse
      pt = [clamp(bp[0], X0 + 2, X1 - 2), bp[1] < YC ? Y0 : Y1];
      type = 'touche';
      pe = adv;
      taker = act[adv].filter((x) => !x.gk).sort((a, b) => dist(a.p, pt) - dist(b.p, pt))[0];
      texte(`Touche pour ${equipes[adv].club.court}`);
      bandeau(`TOUCHE · ${equipes[adv].club.court}`);
      s.jeu.push({ t, type: 'touche', equipe: adv });
    } else {
      const droite = bp[0] > LONGUEUR / 2;
      // l'équipe qui attaque ce côté
      const att: 0 | 1 = (SENS[0] === 1) === droite ? 0 : 1;
      if (lt === att || !prem) {
        // sortie de but pour le défenseur
        const df: 0 | 1 = att === 0 ? 1 : 0;
        pt = [droite ? X1 - 5.5 : X0 + 5.5, YC + r.entre(-6, 6)];
        type = 'sortie'; pe = df; taker = gardien(df);
        texte('Sortie de but');
        bandeau('SORTIE DE BUT');
        s.jeu.push({ t, type: 'sortie', equipe: df });
      } else {
        // corner pour l'attaquant
        pt = [droite ? X1 : X0, bp[1] < YC ? Y0 : Y1];
        type = 'corner'; pe = att;
        taker = act[att].filter((x) => !x.gk).sort((a, b) => dist(a.p, pt) - dist(b.p, pt))[0];
        texte(`Corner pour ${equipes[att].club.court}`);
        bandeau(`CORNER · ${equipes[att].club.court}`);
        s.jeu.push({ t, type: 'corner', equipe: att });
      }
    }
    arreter(type, taker ?? null, pt, type === 'corner' ? 3.6 : type === 'sortie' ? 2 : 1.9);
  };

  const prendre = (J: SJ) => {
    carrier = J; mode = M_PORTE; vol = null; arret = null; lastTouch = J; pe = J.e; action = null; typeReprise = null;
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
    s.tirs.push({ t, equipe: e, kind, d: Math.round(dist(bp, [gx, YC]) * 10) / 10 });
    vol = { type: 'tir', de: [bp[0], bp[1]], passeur: C, rec: null, aim, v: 27, t0, total, parcouru: 0, arc: 0, kind, blocker, gk: g, ev, assist };
    mode = M_VOL; carrier = null; lastTouch = C; action = null; pe = e;
    log(C, 'tir');
    if (kind === 'but') { vol.texteBut = `BUT ! ${nom(C)}${assist ? ` (passe de ${nom(assist)})` : ''}`; texte(`Tir de ${nom(C)}…`); }
    else if (kind === 'arret') texte(`Tir de ${nom(C)}… arrêt de ${nom(g)} !`);
    else if (kind === 'poteau') texte(`Poteau ! Frappe de ${nom(C)}`);
    else if (kind === 'contre') texte(`Frappe de ${nom(C)}, contrée !`);
    else texte(ev ? `Occasion pour ${nom(C)}… à côté !` : `Frappe de ${nom(C)}… à côté`);
  };

  /**
   * Budget de tirs « libres » par équipe : à peu près autant que ses vraies occasions (moteur), au moins 2,
   * réparti sur tout le match pour qu'une équipe dominante ne frappe pas 20 fois pour rien.
   */
  const occasionsMoteur = [0, 0];
  for (const ev of m.evenements) if (ev.club && ['but', 'occasion', 'arret', 'poteau'].includes(ev.type)) occasionsMoteur[idx(ev.club)]++;
  const budgetLibres = occasionsMoteur.map((n) => Math.max(2, Math.round(n * 1.2)));
  const tirsLibres = [0, 0];
  const tirLibrePermis = (e: 0 | 1) => tirsLibres[e] < Math.min(budgetLibres[e], Math.floor(budgetLibres[e] * (t / finMatch)) + 1);

  /** Tir « libre » : jamais de but. Comme en vrai, la plupart ne sont pas cadrés. */
  const tirLibre = (C: SJ) => {
    tirsLibres[C.e]++;
    const ad: 0 | 1 = C.e === 0 ? 1 : 0;
    const bloc = laneDist(C.p, [butX(C.e), YC], act[ad].filter((x) => !x.gk)) < 3;
    const pres = dist(C.p, [butX(C.e), YC]) < 22;
    const x = r.x();
    // chances de cadrer : selon le tireur, un peu meilleures près du but sans défenseur sur la trajectoire
    const cadre = clamp(0.1 + (C.tir - 60) * 0.004 + (!bloc && pres ? 0.08 : 0), 0.05, 0.35);
    const kind: NonNullable<Vol['kind']> = bloc && x < 0.4 ? 'contre' : x < (bloc ? 0.4 : 0) + cadre ? 'arret' : x > 0.98 ? 'poteau' : 'hors';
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
    let pOk = 0.94 - d * 0.0045 + (C.pas - 70) * 0.006 + C.ec * 0.022 - (lane < 1.3 ? 0.38 : lane < 2.5 ? 0.2 : lane < 4 ? 0.08 : 0) - (dp < 2.5 ? 0.06 : 0);
    pOk += (force(e) - 0.5) * 0.4;
    pOk *= C.fm;
    pOk = clamp(pOk, 0.2, 0.97);
    // un joueur faible est gêné de plus loin ; sans adversaire autour, personne ne rate sa passe
    const ok = forcee || (lane >= clamp(2.2 - C.ec * 0.05, 1.8, 2.8) && dp >= clamp(2.8 - C.ec * 0.11, 2, 3.5) && d < 38) || r.x() < pOk;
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
      if (r.x() < 0.55) { const ex = r.entre(5, 10); aim = [A[0] + ux * ex, A[1] + uy * ex]; }
      else { const lat = r.entre(3, 6) * (r.x() < 0.5 ? -1 : 1); aim = [A[0] - uy * lat, A[1] + ux * lat]; }
      // une passe mal dosée ne sort que si le passeur était vraiment serré de près
      if (dp >= 2.5) aim = [clamp(aim[0], X0 + 1.5, X1 - 1.5), clamp(aim[1], Y0 + 1.5, Y1 - 1.5)];
    }
    const total = dist(bp, aim);
    vol = { type: 'passe', de: [bp[0], bp[1]], passeur: C, rec: null, aim, v: vp, t0: t, total, parcouru: 0, arc, serre: dp < 2.5 };
    pending = { passeur: C, t0: t };
    noCap = C; noCapT = t + 0.5;
  };

  const butEnVol = () => mode === M_VOL && vol?.type === 'tir' && vol.kind === 'but';

  /** Dernier recours : l'équipe de la chance récupère le ballon par une vraie course de balle. */
  const volerBalle = (J: SJ) => {
    // ballon dans les mains du gardien : personne ne le lui prend, il le relance lui-même
    if (mode === M_PORTE && carrier?.gk && carrier.e !== J.e) { cdec = Math.min(cdec, Math.max(t, holdUntil)); return; }
    // un but ou un penalty en cours ne s'interrompt pas : il serait perdu
    if (butEnVol() || (mode === M_ARRET && arret?.type === 'penalty')) return;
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
      // dans la surface (ou arrivé à sa zone de tir), il frappe ; pressé par le temps, un peu plus loin, jamais au-delà de 25 m
      const dansLaSurface = dg < 15 && Math.abs(C.p[1] - YC) < 14;
      if (dansLaSurface || dist(C.p, sc.Z) < 2.5 || (t >= sc.urgent && dg < 20) || (t >= finPer - 0.9 && dg < 25)) { tirerScript(C); return; }
      action = { k: 'conduire', cible: sc.Z, until: t + 1 }; cdec = t + 0.3;
      return;
    }
    // serré par un défenseur : l'action avance par une passe plutôt qu'en forçant le passage
    const gene = act[e === 0 ? 1 : 0].some((o) => !o.gk && dist(o.p, C.p) < 3.5 && (o.p[0] - C.p[0]) * SENS[e] > -0.5);
    if (gene) {
      const jouable = (M: SJ | null): M is SJ => !!M && M !== C && estActif(M) && dist(C.p, M.p) >= 5 && dist(C.p, M.p) <= 36 && !horsJeu(M);
      const versS = t >= sc.tEff - 7 && jouable(S);
      if (C !== P && jouable(P) && !versS) { passer(C, P, true); return; }
      if (versS) { passer(C, S, true); return; }
    }
    const finale = !P || C === P;
    if (finale) {
      const d = dist(C.p, S.p);
      if (((t >= sc.tEff - 3.5 && !horsJeu(S)) || t >= sc.urgent) && d <= 42) { passer(C, S, true); return; }
      if (C === P && dist(C.p, sc.F) < 4) {
        if (t >= sc.tEff - 5.5 && d <= 42 && !horsJeu(S)) { passer(C, S, true); return; }
        sc.F = [sc.F[0], clamp(sc.F[1] + (sc.F[1] >= YC ? -1 : 1) * r.entre(6, 10), Y0 + 4, Y1 - 4)];
      }
      action = { k: 'conduire', cible: C === P ? sc.F : sc.Z, until: t + 1 }; cdec = t + 0.4;
      return;
    }
    const d = dist(C.p, P.p);
    // le passeur est loin derrière et on a le temps : on avance au lieu de rendre le ballon en arrière
    if ((C.p[0] - P.p[0]) * SENS[e] > 6 && t < sc.urgent - 1.5) {
      action = { k: 'conduire', cible: sc.F, until: t + 1 }; cdec = t + 0.4;
      return;
    }
    if (d <= 32 && d >= 6) { passer(C, P, true); return; }
    let best: SJ | null = null, bd = 1e9;
    for (const M of act[e]) {
      if (M === C || M.gk || M === S) continue;
      const dm = dist(C.p, M.p);
      if (dm < 7 || dm > 26) continue;
      const dT = dist(M.p, P.p);
      if (dT > d - 6) continue;
      if ((M.p[0] - C.p[0]) * SENS[e] < -4) continue;
      if (dT < bd) { bd = dT; best = M; }
    }
    if (best) { passer(C, best, true); return; }
    action = { k: 'conduire', cible: P.p, until: t + 1.2 }; cdec = t + 0.5;
  };

  /** Ligne de hors-jeu pour l'équipe `e` (avancée dans son sens d'attaque) : l'avant-dernier adversaire ou le ballon. */
  const ligneHorsJeu = (e: 0 | 1) => {
    const xs = act[e === 0 ? 1 : 0].map((o) => o.p[0] * SENS[e]).sort((a, b) => b - a);
    return Math.max(xs[1] ?? 999, bp[0] * SENS[e], (LONGUEUR / 2) * SENS[e]);
  };
  const horsJeu = (J: SJ) => J.p[0] * SENS[J.e] > ligneHorsJeu(J.e) + 0.4;

  /** Assez près et assez dans l'axe pour tirer. */
  const positionDeTir = (C: SJ) => !C.gk && dist(C.p, [butX(C.e), YC]) < 22 && Math.abs(C.p[1] - YC) < 16;
  /** Aucun défenseur entre lui et le but. */
  const voieLibre = (C: SJ) => laneDist(C.p, [butX(C.e), YC], act[C.e === 0 ? 1 : 0].filter((x) => !x.gk)) > 2.2;
  /** Seul devant le but : près, dans l'axe, personne entre lui et le gardien. */
  const seulFaceAuBut = (C: SJ) => !C.gk && dist(C.p, [butX(C.e), YC]) < 18 && Math.abs(C.p[1] - YC) < 12 && voieLibre(C);
  /** Partenaire nettement mieux placé pour frapper : plus près du but et dans l'axe, démarqué, en jeu, passe et frappe dégagées. */
  const mieuxPlace = (C: SJ): SJ | null => {
    const ad: 0 | 1 = C.e === 0 ? 1 : 0;
    const opps = act[ad].filter((x) => !x.gk);
    const goal: Point = [butX(C.e), YC];
    const dC = dist(C.p, goal);
    let best: SJ | null = null, bd = 1e9;
    for (const M of act[C.e]) {
      if (M === C || M.gk || t < M.lent) continue;
      const dM = dist(M.p, goal), dP = dist(C.p, M.p);
      if (dM > dC - 4 || dM > 16 || Math.abs(M.p[1] - YC) > 10 || dP < 5 || dP > 22 || horsJeu(M)) continue;
      if (opps.some((o) => dist(o.p, M.p) < 3.5)) continue;
      if (laneDist(C.p, M.p, act[ad]) < 2.2 || laneDist(M.p, goal, opps) < 2.2) continue;
      if (dM < bd) { bd = dM; best = M; }
    }
    return best;
  };

  /** Remise en jeu pendant une action du moteur : une passe (un centre sur corner) qui sert cette action. */
  const remettreScript = (C: SJ, type: Arret['type']) => {
    if (!sc) return;
    const S = sc.S, P = sc.P;
    // coup franc bien placé : le tireur désigné frappe directement
    if (type === 'coupfranc' && C === S && dist(C.p, [butX(C.e), YC]) < 28) { tirerScript(C); return; }
    const portee = (M: SJ | null): M is SJ => !!M && M !== C && estActif(M) && dist(C.p, M.p) >= 4 && dist(C.p, M.p) <= 42
      && (type === 'corner' || type === 'touche' || type === 'sortie' || !horsJeu(M));
    let M: SJ | null = null;
    if (portee(S) && (type === 'corner' ? dist(S.p, [butX(C.e), YC]) < 22 : t >= sc.tEff - 3.5)) M = S;
    else if (portee(P)) M = P;
    else {
      const vers: Point = type === 'corner' ? [butX(C.e) - SENS[C.e] * 10, YC] : sc.F;
      M = act[C.e].filter((x) => x !== C && x !== S && !x.gk && dist(C.p, x.p) >= 4).sort((a, b) => dist(a.p, vers) - dist(b.p, vers))[0] ?? S;
    }
    if (!M) return;
    passer(C, M, true);
    if (type === 'corner' && vol) vol.arc = 1.4;
  };

  const decider = (C: SJ) => {
    const e = C.e, sens = SENS[e], ad: 0 | 1 = e === 0 ? 1 : 0;
    cdec = t + r.entre(0.6, 1.5) * (1 - C.ec * 0.012);
    const reprise = typeReprise; typeReprise = null;
    // seul face au but pendant une action de son équipe qui ne doit pas finir en but : il tente sa chance lui-même
    if (sc && sc.e === e && C !== sc.S && !reprise && sc.ev.type !== 'but' && sc.ev.type !== 'poteau' && seulFaceAuBut(C)) {
      sc.tireur = C; sc.S = C; tirerScript(C); return;
    }
    if (sc && sc.e === e) { if (reprise) remettreScript(C, reprise); else decisionScript(C); return; }
    const mates = act[e].filter((x) => x !== C);
    const opps = act[ad];
    const advC = avanceDe(e, C.p);
    let dp = 99; let dpo: SJ | null = null;
    for (const o of opps) { if (o.gk) continue; const d = dist(o.p, C.p); if (d < dp) { dp = d; dpo = o; } }
    const presse = dp < 3.2;

    if (C.gk) {
      let best: SJ | null = null, bs = -1e9;
      for (const M of mates) {
        if (M.gk) continue;
        const d = dist(C.p, M.p);
        if (d < 10 || d > 55) continue;
        let ouv = 14;
        for (const o of opps) ouv = Math.min(ouv, dist(o.p, M.p));
        const sc2 = ouv * 0.9 + (avanceDe(e, M.p) - advC) * 20 + r.entre(0, 4) - Math.abs(d - 22) * 0.3 + Math.min(5, laneDist(C.p, M.p, opps));
        if (sc2 > bs) { bs = sc2; best = M; }
      }
      if (best) passer(C, best, false);
      else { action = { k: 'attendre', cible: C.p, until: t + 0.8 }; cdec = t + 0.5; }
      return;
    }

    const goal: Point = [butX(e), YC];
    const dGoal = dist(C.p, goal);
    // seul face au gardien, il frappe toujours (même au-delà de son quota de tirs)
    // (après un coup franc aussi ; pas sur une touche, un corner ou une sortie de but)
    const faceAFace = (!reprise || reprise === 'coupfranc') && seulFaceAuBut(C);
    const peutTirer = (!reprise || reprise === 'corner') && positionDeTir(C) && tirLibrePermis(e);
    // un partenaire nettement mieux placé (plus près, démarqué, en jeu) : il le sert au lieu de frapper
    if ((faceAFace || peutTirer) && reprise !== 'corner') {
      const M = mieuxPlace(C);
      if (M) { passer(C, M, false); return; }
    }
    if (faceAFace) { tirLibre(C); return; }
    if (peutTirer) {
      // devant le but, il frappe
      if (voieLibre(C) || dGoal < 19 || r.x() < 0.12 + (C.tir - 60) * 0.004) { tirLibre(C); return; }
    }
    if (reprise === 'corner') {
      // corner : centre vers le point de penalty
      const pp: Point = [butX(e) - sens * 10, YC];
      const M = mates.filter((x) => !x.gk).sort((a, b) => dist(a.p, pp) - dist(b.p, pp))[Math.floor(r.x() * 3)];
      if (M) { passer(C, M, false); if (vol) vol.arc = 1.4; return; }
    }

    // dribble : un adversaire devant, si on sait dribbler
    if (!reprise && dpo && dp > 2.2 && dp < 7 && (dpo.p[0] - C.p[0]) * sens > 0 && r.x() < clamp((C.dri - 58) * 0.012, 0.04, 0.5)) {
      action = { k: 'dribbler', cible: [dpo.p[0] + sens * 6, dpo.p[1] + (YC - dpo.p[1]) * 0.15], until: t + 1.6, def: dpo };
      cdec = t + 1.2;
      return;
    }

    // l'autre équipe prépare son action : on garde le ballon, elle viendra le prendre (pas de passe offerte)
    if (sc && sc.e !== e && t > sc.tStart + 1.5 && !reprise) {
      action = { k: 'conduire', cible: [clamp(C.p[0] + sens * 5, X0 + 2, X1 - 2), C.p[1]], until: t + 0.8 }; cdec = t + 0.5;
      return;
    }

    // passes
    let best: SJ | null = null, bs = -1e9;
    let retour: SJ | null = null, rs = -1e9;
    const maxD = 20 + C.pas * 0.28;
    const w = clamp(0.25 + (C.pas - 55) * 0.0065, 0.12, 0.6);
    for (const M of mates) {
      const d = dist(C.p, M.p);
      if (d < 5 || d > maxD || (fl && !fl.penalty && fl.F === M)) continue;
      const aM = avanceDe(e, M.p);
      if (M.gk && advC > 0.45) continue;
      const gain = (aM - advC) * LONGUEUR;
      // pas de passe en retrait sans raison : seulement sous pression, sur une remise en jeu ou en bout de terrain
      const recul = gain < -4;
      const centreRetrait = advC >= 0.86 && aM > 0.78 && Math.abs(M.p[1] - YC) < 16;
      if (recul && !presse && !reprise && !centreRetrait) continue;
      // le passeur voit presque toujours le hors-jeu
      if (reprise !== 'touche' && reprise !== 'sortie' && horsJeu(M) && r.x() < 0.75) continue;
      let ouv = 14;
      for (const o of opps) ouv = Math.min(ouv, dist(o.p, M.p));
      const lane = Math.min(8, laneDist(C.p, M.p, opps));
      // un adversaire sur la trajectoire : on ne tente pas
      if (lane < 1.8 && !presse) continue;
      let v = gain * w + ouv * 0.55 + lane * 0.9 - Math.abs(d - 17) * 0.12 + r.entre(0, 7 * (1.25 - C.pas / 100));
      if (M.gk) v -= 6;
      if (recul) v -= 7 - gain * 0.25;
      if (presse) v += 3;
      // en retrait seulement s'il n'y a rien d'autre
      if (recul && !centreRetrait) { if (v > rs) { rs = v; retour = M; } }
      else if (v > bs) { bs = v; best = M; }
    }
    if (!best && (presse || reprise)) { best = retour; bs = rs; }
    // une remise en jeu va toujours à un partenaire, jamais balle au pied
    if (reprise && !best) {
      const M = mates.filter((x) => !x.gk && dist(C.p, x.p) >= 4 && (reprise === 'touche' || !horsJeu(x))).sort((a, b) => dist(C.p, a.p) - dist(C.p, b.p))[0];
      if (M) { passer(C, M, true); return; }
    }
    let space = 16;
    for (const o of opps) {
      const dx = (o.p[0] - C.p[0]) * sens;
      if (dx < -1) continue;
      space = Math.min(space, dist(o.p, C.p));
    }
    const carryScore = reprise ? -99 : space * 0.9 + (advC < 0.6 ? 4 : 0) + C.dri * 0.05 + r.entre(0, 4) - (presse ? 8 : 0);
    if (best && bs > carryScore - 8) {
      const signale = reprise !== 'touche' && reprise !== 'sortie' && !sc && !fl && horsJeu(best);
      passer(C, best, signale);
      if (signale && vol && vol.rec === best) vol.horsJeu = true;
      return;
    }
    // conduite vers l'avant, en évitant le plus proche adversaire
    const lat = dpo ? clamp((C.p[1] - dpo.p[1]) * 0.4, -6, 6) : r.entre(-5, 5);
    action = { k: 'conduire', cible: [clamp(C.p[0] + sens * r.entre(8, 16), X0 + 2, X1 - 2), clamp(C.p[1] + lat, Y0 + 3, Y1 - 3)], until: t + r.entre(0.9, 1.6) };
    if (r.x() < 0.12) texte(`${nom(C)} accélère`);
  };

  // ── duel ──
  const duel = (C: SJ, D: SJ) => {
    const att = 0.55 * C.dri + 0.2 * C.vit + 0.25 * C.phy;
    const dfn = 0.7 * D.def + 0.3 * D.phy;
    let p = 0.46 + (att - dfn) * 0.01 + (force(C.e) - 0.5) * 0.45 + (C.ec - D.ec) * 0.016 + (action?.k === 'dribbler' ? 0.06 : 0);
    p = clamp(p * (C.fm / D.fm), 0.15, 0.85);
    if (sc && sc.e === C.e) { p = 1; sc.duels++; }
    else if (sc && sc.e === D.e && t > sc.tStart + 2) p = 0;
    const libre = !sc && !fl;
    // faute sans carton (celles avec carton ou penalty viennent du moteur), jamais dans la surface
    // (environ 1 faute sur 5 sanctionnée d'un carton, comme dans le football réel)
    if (libre && !dansSaSurface(D.e, C.p) && r.x() < clamp(0.19 + (70 - D.def) * 0.003, 0.12, 0.28)) {
      D.duelCd = t + 2;
      log(D, 'defKo');
      siffler(D, C, 4.2);
      return;
    }
    if (r.x() < p) {
      D.lent = t + 1.1; C.duelCd = t + 1.3;
      log(C, 'dribOk'); log(D, 'defKo');
      texte(action?.k === 'dribbler' ? `${nom(C)} efface ${nom(D)}` : `${nom(C)} résiste à ${nom(D)}`);
      if (action?.k === 'dribbler') action = { k: 'conduire', cible: [C.p[0] + SENS[C.e] * 12, C.p[1]], until: t + 1.2 };
    } else {
      C.lent = t + 0.7; D.duelCd = t + 1.2; C.duelCd = t + 1.2;
      log(C, 'dribKo'); log(D, 'tacle');
      const x = r.x();
      const presDeSonBut = Math.abs(C.p[0] - (SENS[D.e] === 1 ? X0 : X1)) < 22;
      if (libre && presDeSonBut && x < 0.18) { texte(`${nom(D)} dégage en corner`); degager(D, versCorner(D.e)); return; }
      // en touche seulement dans sa moitié, près de la ligne, avec un autre adversaire sur le dos
      const pressePar = act[C.e].some((x) => x !== C && !x.gk && dist(x.p, D.p) < 5);
      const saMoitie = Math.abs(C.p[0] - (SENS[D.e] === 1 ? X0 : X1)) < LONGUEUR / 2;
      if (libre && saMoitie && pressePar && x < 0.3 && Math.min(bp[1] - Y0, Y1 - bp[1]) < 12) { texte(`${nom(D)} met en touche`); degager(D, versTouche()); return; }
      texte(`Tacle de ${nom(D)}`);
      prendre(D);
      cdec = t + r.entre(0.5, 0.9);
    }
  };

  // ── ballon ──
  const capturer = (rayon: number, rayonAdv: number): SJ | null => {
    let best: SJ | null = null, bd = 1e9;
    for (const e of [0, 1] as const) for (const J of act[e]) {
      if ((noCap === J && t < noCapT) || (fl && !fl.penalty && fl.F === J)) continue;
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
      const u = Math.min(0.6, 2.6 / (Math.hypot(cx - bp[0], cy - bp[1]) || 1));
      bp = [bp[0] + (cx - bp[0]) * u, bp[1] + (cy - bp[1]) * u];
      pe = C.e; lastTouch = C;
      if (!C.gk && t >= C.duelCd && t >= holdUntil) {
        let D: SJ | null = null, dd = 99;
        for (const o of act[C.e === 0 ? 1 : 0]) {
          if (o.gk || o.lent > t) continue;
          const d = dist(o.p, C.p);
          if (d < dd) { dd = d; D = o; }
        }
        if (D && dd < 2.8 && t < cdec - 0.4 && r.x() < 0.12) cdec = t + 0.2;
        // pendant une action du moteur, un seul dribble gagné d'office : ensuite la défense temporise (pas de slalom)
        const temporise = !!sc && sc.e === C.e && sc.duels >= 1;
        if (D && dd < 2.2 && !temporise && r.x() < clamp(0.5 + (D.ec - C.ec) * 0.015, 0.25, 0.75)) duel(C, D);
      }
      // arrivé devant le but : il décide tout de suite, sans continuer sa course
      if (carrier === C && t >= holdUntil && cdec > t + 0.15 && positionDeTir(C) && (sc ? C === sc.S : voieLibre(C) && tirLibrePermis(C.e))) {
        cdec = t + 0.15;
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
          if (V.horsJeu && !sc && !fl) {
            const df = act[R.e === 0 ? 1 : 0].filter((x) => !x.gk).sort((a, b) => dist(a.p, R.p) - dist(b.p, R.p))[0];
            if (df) {
              s.sifflets.push(t); bandeau(`HORS-JEU · ${nom(R)}`); texte(`Hors-jeu de ${nom(R)}`);
              s.jeu.push({ t, type: 'horsjeu', equipe: df.e });
              lastTouch = null;
              arreter('coupfranc', df, R.p, 2.2);
              return;
            }
          }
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
        // une relance du gardien ne peut pas être coupée dans ses premiers mètres
        const J = V.degage || (V.passeur?.gk && V.parcouru < 14) ? null : capturer(1.4, 1.9);
        if (J && !(noCap === J && t < noCapT)) {
          finPasseEnCours(J, false);
          prendre(J);
          return;
        }
        if (bp[0] < X0 || bp[0] > X1 || bp[1] < Y0 || bp[1] > Y1) { finPasseEnCours(null, true); sortie(); return; }
        if (dA <= step) {
          bv = [ux * V.v * 0.55, uy * V.v * 0.55];
          // passe mal dosée d'un joueur libre : elle meurt avant la ligne au lieu de filer en touche
          if (!V.degage && !V.serre) {
            const roule = 1 / (1 - FROTTEMENT) * DT;
            const stop: Point = [bp[0] + bv[0] * roule, bp[1] + bv[1] * roule];
            let k = 1;
            if (stop[0] < X0 + 2) k = Math.min(k, (bp[0] - X0 - 2) / Math.max(1e-6, bp[0] - stop[0]));
            if (stop[0] > X1 - 2) k = Math.min(k, (X1 - 2 - bp[0]) / Math.max(1e-6, stop[0] - bp[0]));
            if (stop[1] < Y0 + 2) k = Math.min(k, (bp[1] - Y0 - 2) / Math.max(1e-6, bp[1] - stop[1]));
            if (stop[1] > Y1 - 2) k = Math.min(k, (Y1 - 2 - bp[1]) / Math.max(1e-6, stop[1] - bp[1]));
            k = clamp(k, 0, 1);
            bv = [bv[0] * k, bv[1] * k];
          }
          mode = M_LIBRE; vol = null;
        }
        return;
      }
      // tir
      if (V.kind === 'contre' && V.blocker) {
        const B = V.blocker;
        B.force = [bp[0] + ux * 2, bp[1] + uy * 2]; B.forceT = t + 0.3;
        if (dist(B.p, bp) < 1.9) {
          log(B, 'inter'); texte(`Frappe contrée par ${nom(B)}`);
          if (r.x() < 0.5) degager(B, versCorner(B.e), 15); else { prendre(B); cdec = t + 0.6; }
          return;
        }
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
          if (arret) arret.pt = [bp[0], bp[1]];
          if (arret) { arret.taker = act[ad].filter((x) => !x.gk).sort((a, b) => dist(a.p, [LONGUEUR / 2, YC]) - dist(b.p, [LONGUEUR / 2, YC]))[0] ?? arret.taker; }
          vol = null;
        } else if (V.kind === 'arret' && V.gk) {
          log(V.gk, 'arret');
          if (r.x() < 0.4) {
            // parade : le gardien détourne en corner
            texte(`${nom(V.gk)} détourne en corner`);
            degager(V.gk, versCorner(V.gk.e), 15);
          } else {
            prendre(V.gk);
            holdUntil = t + 1.6; cdec = t + 1.4;
            arret = null;
          }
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
      bv = [bv[0] * FROTTEMENT, bv[1] * FROTTEMENT];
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
    // après un but, le ballon reste au fond puis revient au centre
    if (A.type === 'but' && t >= A.t1 - 2.4) A.pt = [LONGUEUR / 2, YC];
    const reste = dist(bp, A.pt);
    if (reste > 0.01) { const u = Math.min(1, 2.4 / reste); bp = [bp[0] + (A.pt[0] - bp[0]) * u, bp[1] + (A.pt[1] - bp[1]) * u]; }
    const pt = A.pt;
    if (A.type === 'penalty') {
      if (t >= A.t1 && tk && ((dist(tk.p, bp) < 2 && reste < 0.1) || t >= A.t1 + 5)) tirerPenalty(tk);
      else if (t >= A.t1 && !tk) {
        const J = act[pe].filter((x) => !x.gk).sort((a, b) => b.tir - a.tir)[0];
        if (J) A.taker = J;
      }
      return;
    }
    if (t >= A.t1 && tk) {
      if ((dist(tk.p, pt) < 1.6 && reste < 0.1) || t >= A.t1 + 7) {
        const type = A.type;
        prendre(tk);
        // le temps de jouer la remise : pas de tacle immédiat
        tk.duelCd = t + 1.1;
        typeReprise = type === 'corner' || type === 'sortie' || type === 'touche' || type === 'coupfranc' ? type : null;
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
      if (type === 'corner' && pe === e && sc && sc.S === J && J !== arret?.taker) {
        c = sc.Z; sp = true;
      } else if (type === 'corner' && pe === e && J !== arret?.taker && (J.ligne === 'A' || J.ligne === 'M') && rang <= 6) {
        c = [butX(e) - sens * r.entre(5, 13), YC + r.entre(-9, 9)];
        sp = true;
      } else if (type === 'corner' && pe !== e && J.ligne !== 'A') {
        c = [(sens === 1 ? X0 : X1) + sens * r.entre(4, 12), YC + r.entre(-8, 8)];
        sp = true;
      } else if (type === 'coupfranc' && pe !== e && arret?.mur && rang >= 0 && rang <= 2) {
        // coup franc à moins de 32 m : les trois plus proches forment le mur à 9,15 m, entre le ballon et le but
        const P0 = arret.pt, dg = dist(P0, butP) || 1;
        const ux = (butP[0] - P0[0]) / dg, uy = (butP[1] - P0[1]) / dg, dec = (rang - 1) * 0.9;
        c = [P0[0] + ux * 9.15 - uy * dec, P0[1] + uy * 9.15 + ux * dec];
        sp = dist(J.p, c) > 3;
      } else if (type === 'coupfranc' && pe !== e && dist(zone, bp) < 10) {
        // les adversaires à distance du ballon, côté de leur but
        c = [bp[0] - sens * 9.5, bp[1] + (zone[1] - bp[1]) * 0.8];
      } else if (type === 'penalty') {
        // tout le monde hors de la surface et du rond de 9,15 m
        // alignés sur deux rangs (un par équipe), place fixe pour chacun
        const rang2 = e === pe ? 0 : 1;
        c = [butX(pe) - SENS[pe] * (20.5 + rang2 * 3 + (J.slot % 2)), YC + (J.slot - 5.5) * 3.8 + rang2 * 1.9];
        sp = dist(J.p, c) > 6;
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
          // il suit son joueur sans abandonner la ligne
          const mini = Math.max(0.06, profDefense(e) - 0.03) * LONGUEUR;
          const prof = sens === 1 ? c[0] : LONGUEUR - c[0];
          if (prof < mini) c = [sens === 1 ? mini : LONGUEUR - mini, c[1]];
        }
      } else c = [zone[0], zone[1] + (bp[1] - zone[1]) * 0.2];
    } else {
      const proche = dist(zone, bp) < 22;
      const avance = avanceDe(e, bp);
      const couloir = sens === 1 ? J.anc[1] : 1 - J.anc[1];
      const x = r.x();
      let appelRisque = false;
      if (J.ligne === 'A' && avance > 0.4 && x < 0.55) { appelRisque = x < 0.14; c = [zone[0] + sens * r.entre(6, 16), zone[1] + r.entre(-7, 7)]; sp = true; }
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
      // certains appels partent trop tôt : hors-jeu possible
      const marge = appelRisque ? 2.5 : -1;
      if (c[0] * sens > lim + marge) c = [(lim + marge) * sens, c[1]];
    }
    J.cible = borneJ(c); J.sprint = sp;
  };

  const bouger = (J: SJ, vmaxC: number | null) => {
    const dx = J.cible[0] - J.p[0], dy = J.cible[1] - J.p[1];
    const d = Math.hypot(dx, dy);
    const lent = t < J.lent ? 0.45 : 1;
    const plongeon = J.gk && J.force && t < J.forceT;
    let vmax = vmaxC ?? (J.sprint ? J.vS : 3.4 + Math.min(1.6, d * 0.2) + J.ec * 0.025);
    if (plongeon) vmax = J.vS * 1.7;
    vmax *= lent;
    const voulu = Math.min(vmax, d * 2.2);
    const vx = d > 0.05 ? (dx / d) * voulu : 0, vy = d > 0.05 ? (dy / d) * voulu : 0;
    const acc = (plongeon ? 14 : (carrier === J ? 6.5 : 5.8) * (1 + J.ec * 0.016)) * DT;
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
    const couvreur: (SJ | null)[] = [null, null];
    if (mode === M_PORTE && carrier && !carrier.gk) {
      const e: 0 | 1 = carrier.e === 0 ? 1 : 0;
      if (avanceDe(e, carrier.p) < 0.55) {
        const gl: Point = [SENS[e] === 1 ? X0 : X1, YC];
        const pt: Point = [carrier.p[0] + (gl[0] - carrier.p[0]) * 0.38, carrier.p[1] + (gl[1] - carrier.p[1]) * 0.38];
        couvreur[e] = act[e].filter((x) => !x.gk && x !== proches[e][0] && x.ligne !== 'A').sort((a, b) => dist(a.p, pt) - dist(b.p, pt))[0] ?? null;
      }
    }
    for (const e of [0, 1] as const) for (const J of act[e]) {
      if (t < J.sol) { J.v = [0, 0]; continue; }
      let vmaxC: number | null = null;
      const sens = SENS[e];
      if (carrier === J) {
        const a = action;
        if (a && a.until > t) {
          if (a.k === 'dribbler' && a.def && estActif(a.def)) J.cible = [a.def.p[0] + sens * 5, a.def.p[1] + (YC - a.def.p[1]) * 0.1];
          else J.cible = borneJ(a.cible);
          J.sprint = true;
          vmaxC = a.k === 'attendre' ? 3 : a.k === 'dribbler' ? J.vS * 0.95 : J.vS * 0.85;
          // balle au pied près du but, on va moins vite que les défenseurs qui reviennent
          if (!(sc && sc.e === e) && avanceDe(e, J.p) > 0.62) vmaxC *= 0.82;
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
        if (J === sc.S) {
          J.cible = borneJ(sc.Z); J.sprint = t >= sc.tEff - 4.5;
          // il reste en jeu tant que la passe n'est pas partie
          const lim = ligneHorsJeu(e) - 0.6;
          if (carrier && J.cible[0] * sens > lim) J.cible = [lim * sens, J.cible[1]];
        }
        else { J.cible = borneJ(sc.F); J.sprint = t >= sc.tEff - 5; }
      } else if (couvreur[e] === J && carrier) {
        const gl: Point = [SENS[e] === 1 ? X0 : X1, YC];
        J.cible = borneJ([carrier.p[0] + (gl[0] - carrier.p[0]) * 0.38, carrier.p[1] + (gl[1] - carrier.p[1]) * 0.38]); J.sprint = true;
        vmaxC = J.vS * 1.35;
      } else if (mode === M_PORTE && carrier && carrier.e !== e && !carrier.gk && !J.gk
        && (proches[e][0] === J || (proches[e][1] === J && sc && sc.e === e) || dist(J.p, carrier.p) < (dansSaSurface(e, carrier.p) ? 11 : clamp(6.5 + (force(e) - 0.5) * 14, 5, 9)))) {
        // pressing : droit sur le porteur (en anticipant sa course) pour lui prendre le ballon
        J.cible = borneJ([carrier.p[0] + carrier.v[0] * 0.3, carrier.p[1] + carrier.v[1] * 0.3]); J.sprint = true;
        if (sc && sc.e === carrier.e && sc.duels >= 1) {
          // action du moteur déjà lancée : il temporise entre le porteur et son but, sans plonger
          const gl: Point = [SENS[e] === 1 ? X0 : X1, YC];
          const dg = dist(carrier.p, gl) || 1;
          J.cible = borneJ([carrier.p[0] + ((gl[0] - carrier.p[0]) / dg) * 2.8, carrier.p[1] + ((gl[1] - carrier.p[1]) / dg) * 2.8]);
        }
        if (dist(J.p, carrier.p) < 6) vmaxC = J.vS * 1.05;
        if (avanceDe(e, carrier.p) < 0.4) vmaxC = J.vS * 1.3;
        if ((sc && sc.e === e) || (fl && fl.penalty && fl.phase === 0 && fl.e !== e)) vmaxC = J.vS * 1.35;
      } else if (t >= J.dec) {
        J.dec = t + r.entre(0.4, 1.2) * (1 - J.ec * 0.016);
        // le plus proche d'un ballon libre réagit tout de suite
        viser(J);
      }
      if (arret && arret.taker === J && mode === M_ARRET) {
        let pt: Point = arret.type === 'but' ? [LONGUEUR / 2, YC] : arret.pt;
        // penalty : élan de quelques mètres, puis frappe
        if (arret.type === 'penalty' && t < arret.t1 - 1.1) pt = [arret.pt[0] - SENS[J.e] * 4.5, arret.pt[1] + 1.5];
        J.cible = [pt[0], pt[1]]; J.sprint = dist(J.p, pt) > 6; vmaxC = null;
      }
      // seul le buteur désigné entre dans la zone de tir : les autres préparent de plus loin
      if (sc && sc.e === e && carrier === J && J !== sc.S) {
        const gl = butX(e);
        if ((gl - J.cible[0]) * SENS[e] < 22) J.cible = [gl - SENS[e] * 22, J.cible[1]];
      }
      // le gardien reste dans sa surface ; ballon en main, il ne part pas balle au pied
      if (J.gk) {
        const gl = SENS[e] === 1 ? X0 : X1;
        if (carrier === J && !(action && action.until > t)) J.cible = [J.p[0], J.p[1]];
        J.cible = [gl + SENS[e] * clamp((J.cible[0] - gl) * SENS[e], -0.5, 15), clamp(J.cible[1], YC - 19, YC + 19)];
      }
      // gardien ballon en main : les adversaires s'écartent
      if (mode === M_PORTE && carrier?.gk && J.e !== carrier.e) {
        const d = dist(J.cible, carrier.p);
        if (d < 10) J.cible = borneJ([carrier.p[0] + SENS[carrier.e] * 10, J.cible[1]]);
      }
      // le fautif et sa victime se rejoignent vite
      if (fl && fl.phase === 0 && (fl.F === J || fl.V === J)) vmaxC = J.vS * 1.3;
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
  // [début, fin, équipe qui engage] de chaque période, temps additionnel compris
  const periodes: [number, number, 0 | 1][] = decoupage.map((p, k) => [p.debut, p.fin, (k % 2) as 0 | 1]);
  // les buts sur penalty sont joués par la mise en scène du penalty, pas par une occasion ordinaire
  const evts = m.evenements
    .filter((e) => ((e.type === 'but' && !e.penalty) || e.type === 'occasion' || e.type === 'arret' || e.type === 'poteau') && e.minute <= 120)
    .map((e) => ({ ev: e, te: tEv(e), periode: periodes.findIndex(([a, b]) => tEv(e) >= a && tEv(e) < b) }))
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
    else if (fl && fl.phase === 0) abandonner(fl);
    sc = null; fl = null;
  };

  const demarrerScript = (E: { ev: EvenementMatch; te: number; periode: number }) => {
    const e = idx(E.ev.club);
    const sens = SENS[e];
    // une action de fin de période garde le temps d'arriver dans la surface
    const tEff = Math.max(t + 1, Math.min(Math.max(E.te, t + 5), finPer - 7));
    // zone de frappe dans la surface, entre le point de penalty et la limite des 16 m
    const Z: Point = [sens === 1 ? X1 - r.entre(7, 13) : X0 + r.entre(7, 13), YC + r.entre(-7, 7)];
    const F: Point = [Z[0] - sens * 12, Z[1] + (Z[1] >= YC ? -9 : 9)];
    sc = { ev: E.ev, e, tStart: t, tEff, urgent: Math.min(tEff + 6, finPer - 4.5), hard: Math.min(tEff + 12, finPer - 2.5), Z, F, S: null, P: null, periode: E.periode, duels: 0 };
  };

  const resoudreScript = () => {
    if (!sc) return;
    const onz = act[sc.e];
    let S = (sc.tireur && estActif(sc.tireur) ? sc.tireur : null) ?? onz.find((x) => x.id === sc!.ev.joueur) ?? null;
    // un gardien ne va pas tirer au but adverse (anciens matchs) : un joueur de champ prend l'action
    if (!S || S.gk) {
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
      const tm = tEv(ev0);
      const p = Math.max(0, periodes.findIndex(([a, b]) => tm >= a && tm < b));
      const [a, b] = periodes[p];
      // une faute de fin de période est jouée un peu plus tôt, pour avoir le temps d'être vue
      const te = Math.max(a + 3, Math.min(tm, b - 20));
      fautes.push({ te, e, fautif, cartes: cs.map((c) => c.type as 'jaune' | 'rouge'), penalty, periode: p, tDebut: te - (penalty ? 7 : 12), V: null, F: null, Z: [0, 0], vole: false, phase: 0 });
    };
    for (const ev of evC) {
      if (ev.type !== 'penalty' || !ev.fautif) continue;
      const cs = evC.filter((c) => estCarton(c) && !pris.has(c) && instantEvenement(c) === instantEvenement(ev) && c.joueur === ev.fautif);
      cs.forEach((c) => pris.add(c));
      ajouter(ev, idx(ev.club) === 0 ? 1 : 0, ev.fautif, cs, ev);
    }
    for (const ev of evC) {
      if (!estCarton(ev) || pris.has(ev) || !ev.joueur) continue;
      // un second jaune (jaune puis rouge à la même minute) ne forme qu'une faute
      const cs = evC.filter((c) => estCarton(c) && !pris.has(c) && instantEvenement(c) === instantEvenement(ev) && c.joueur === ev.joueur);
      cs.forEach((c) => pris.add(c));
      ajouter(ev, idx(ev.club), ev.joueur, cs, null);
    }
    fautes.sort((a, b) => a.te - b.te);
  }
  let kf = 0;
  let fl = null as Faute | null;

  /** Enregistre les cartons (affichage au-dessus du joueur) et l'expulsion éventuelle (le onze passe à dix). */
  const enregistrerCartes = (f: Faute, t0: number, motif = '') => {
    f.cartes.forEach((c, k) => {
      s.annonces.push({ t: t0 + k * 1.1, petit: true, couleur: c, texte: `CARTON ${c === 'jaune' ? 'JAUNE' : 'ROUGE'} · ${nom(f.fautif)}${motif}` });
      s.cartons.push({ t: t0 + k * 1.1, equipe: f.e, id: f.fautif, type: c });
      s.faits.push({
        t: t0 + k * 1.1, type: c,
        texte: c === 'jaune' ? `Carton jaune pour ${nom(f.fautif)}` : f.cartes.length > 1 ? `Deuxième jaune : ${nom(f.fautif)} est expulsé` : `Carton rouge : ${nom(f.fautif)} est expulsé`,
      });
    });
    if (f.cartes.includes('rouge')) s.exclusions.push({ t: t0 + f.cartes.length * 1.1 + 0.4, equipe: f.e, id: f.fautif, de: null, vers: null, t0: 0 });
  };

  /** Pas de mise en scène possible (temps manquant) : les cartons (pour contestation) et le but sur penalty comptent quand même. */
  const abandonner = (f: Faute) => {
    if (f.cartes.length) { s.sifflets.push(t); texte(`${nom(f.fautif)} est averti pour contestation`); }
    enregistrerCartes(f, t, ' (contestation)');
    if (f.penalty && f.phase === 0) s.jeu.push({ t, type: 'penalty', equipe: f.e === 0 ? 1 : 0 });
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
    f.tDebut = t;
    fl = f;
  };

  /** Faute sans penalty : le défenseur fauche le porteur, coup franc pour l'autre équipe. */
  const commettreFaute = (f: Faute, C: SJ, F: SJ) => {
    siffler(F, C, 5 + (f.cartes.includes('rouge') ? 1.6 : 0), f.cartes.includes('rouge') ? 'rouge' : f.cartes.length ? 'jaune' : undefined);
    enregistrerCartes(f, t + 0.4);
    if (fl === f) fl = null;
  };

  /** Porteur adverse assez près du fautif pour que la faute se voie. */
  const auContact = (f: Faute, F: SJ): SJ | null => {
    const C = mode === M_PORTE && carrier && carrier.e !== f.e && !carrier.gk && !typeReprise ? carrier : null;
    return C && dist(F.p, C.p) < 3 && !dansSaSurface(f.e, C.p) ? C : null;
  };

  /**
   * Dernier recours pour qu'un carton suive toujours une faute visible : si le porteur adverse n'est pas loin,
   * le fautif le rattrape d'un coup et le fauche. Renvoie le porteur fauché, ou null.
   */
  const rattraper = (f: Faute, F: SJ, portee: number): SJ | null => {
    if (F.gk || sc || mode !== M_PORTE || !carrier || carrier.e === f.e || carrier.gk || typeReprise) return null;
    const C = carrier;
    if (dansSaSurface(f.e, C.p) || dist(F.p, C.p) > portee) return null;
    if (dist(F.p, C.p) >= 3) { F.p = [clamp(C.p[0] + SENS[C.e] * 1.3, X0, X1), clamp(C.p[1] + 0.5, Y0, Y1)]; F.v = [0, 0]; }
    return C;
  };

  /** La faute doit avoir lieu maintenant : sur l'adversaire le plus proche du fautif. */
  const forcerFaute = (f: Faute): boolean => {
    // un tir ou un but est en cours : on réessaie juste après
    if (t < finPer - 2.5 && (vol?.type === 'tir' || (mode === M_ARRET && (arret?.type === 'but' || arret?.type === 'penalty')))) return false;
    const F = act[f.e].find((x) => x.id === f.fautif);
    const C = F ? auContact(f, F) ?? rattraper(f, F, t >= finPer - 3 ? 25 : 12) : null;
    if (!f.penalty && !sc && F && C) { commettreFaute(f, C, F); return true; }
    // pas de porteur à portée : on attend une meilleure occasion jusqu'aux toutes dernières secondes
    if (!f.penalty && t < finPer - 1) return false;
    abandonner(f);
    return true;
  };

  /** Faute dans la surface : le ballon est posé sur le point de penalty, le tireur du moteur face au gardien. */
  const commettrePenalty = (f: Faute, V: SJ, F: SJ) => {
    const vE: 0 | 1 = f.e === 0 ? 1 : 0;
    const T = act[vE].find((x) => x.id === f.penalty!.joueur) ?? act[vE].filter((x) => !x.gk).sort((a, b) => b.tir - a.tir)[0] ?? V;
    texte(`Penalty pour ${equipes[vE].club.court} ! Faute de ${nom(F)} sur ${nom(V)}`);
    s.sifflets.push(t);
    s.annonces.push({ t, texte: 'PENALTY !' });
    s.annonces.push({ t: t + 1.2, texte: `PENALTY · ${equipes[vE].club.court} · ${nom(T)} face au gardien`, petit: true });
    s.jeu.push({ t, type: 'penalty', equipe: vE });
    V.lent = t + 1.2; F.force = null;
    enregistrerCartes(f, t + 0.5);
    carrier = null; vol = null; pending = null; action = null; lastTouch = null;
    bv = [0, 0];
    mode = M_ARRET; pe = vE;
    arret = { type: 'penalty', taker: T, t1: t + 7, pt: [butX(vE) - SENS[vE] * 11, YC] };
    for (const e of [0, 1] as const) for (const J of act[e]) J.dec = Math.min(J.dec, t + r.entre(0.05, 0.4));
    f.phase = 1;
  };

  /** Le tireur frappe : l'issue (but, arrêt, poteau, à côté) est celle du moteur. */
  const tirerPenalty = (T: SJ) => {
    const ev = fl?.penalty ?? null;
    fl = null; arret = null;
    const x = r.x();
    const kind: NonNullable<Vol['kind']> = ev && ev.reussi ? 'but' : x < 0.55 ? 'arret' : x < 0.78 ? 'poteau' : 'hors';
    s.chances.push({ t, type: kind === 'but' ? 'but' : kind === 'arret' ? 'arret' : kind === 'poteau' ? 'poteau' : 'occasion', id: T.id });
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
      const te = Math.max(f.te, f.tDebut + 7);
      if (!estActif(V)) { fl = null; abandonner(f); return; }
      V.duelCd = t + 1;
      if (carrier === V && mode === M_PORTE) { if (!typeReprise) { action = { k: 'conduire', cible: t >= te + 2 && Math.abs(V.p[0] - butX(vE)) < 14 && Math.abs(V.p[1] - YC) < 18 ? [F.p[0], F.p[1]] : f.Z, until: t + 0.5 }; cdec = t + 1; } }
      else if (mode !== M_ARRET && t >= te - 6 && (t >= te + 3 || (mode === M_PORTE && carrier && carrier.e === V.e)) && !(mode === M_VOL && vol && (vol.rec === V || vol.type === 'tir'))) volerBalle(V);
      F.force = [V.p[0], V.p[1]]; F.forceT = t + 0.3;
      const dansSurface = Math.abs(V.p[0] - butX(vE)) < 16 && Math.abs(V.p[1] - YC) < 19;
      if (carrier === V && ((dansSurface && dist(F.p, V.p) < 2.4 && t >= te - 1.5) || t >= te + 12)) {
        // dernier recours après une longue attente
        if (!dansSurface) { V.p = [f.Z[0], f.Z[1]]; V.v = [0, 0]; }
        if (dist(F.p, V.p) >= 2.4) { F.p = [V.p[0] - SENS[vE] * 1.3, V.p[1] + 0.4]; F.v = [0, 0]; }
        commettrePenalty(f, V, F);
      } else if (t >= te + 9 && carrier !== V && !(mode === M_VOL && vol && vol.rec === V)) {
        volerBalle(V);
      }
      return;
    }
    // le gardien ne quitte pas sa surface : il est averti pour contestation
    if (F.gk) { fl = null; abandonner(f); return; }
    if (t >= f.tDebut + 30) {
      const C0 = rattraper(f, F, 12);
      if (C0) { commettreFaute(f, C0, F); return; }
      if (t >= f.tDebut + 45) { const C1 = rattraper(f, F, 20); if (C1) { commettreFaute(f, C1, F); return; } }
      if (t >= f.tDebut + 60) { fl = null; abandonner(f); return; }
    }
    const porteur = mode === M_PORTE && carrier && carrier.e === vE ? carrier : null;
    const cible = porteur ?? act[vE].filter((x) => !x.gk).sort((a, b) => dist(a.p, bp) - dist(b.p, bp))[0];
    if (cible) { F.force = [cible.p[0] + cible.v[0] * 0.4, cible.p[1] + cible.v[1] * 0.4]; F.forceT = t + 0.3; }
    const C = auContact(f, F);
    if (C && t >= f.te - 12) { commettreFaute(f, C, F); return; }
    if (t < f.te - 8 || typeReprise || mode === M_ARRET) return;
    const V = f.V;
    if (V && estActif(V) && mode === M_PORTE && carrier === V && avanceDe(vE, V.p) < 0.7) { V.duelCd = t + 0.5; return; }
    if (V && mode === M_VOL && vol && vol.rec === V) return;
    f.V = null;
    if (vol?.type === 'tir' || (mode === M_PORTE && carrier?.gk)) return;
    const J = act[vE].filter((x) => !x.gk && !dansSaSurface(f.e, x.p)).sort((a, b) => dist(a.p, F.p) - dist(b.p, F.p))[0];
    if (!J) return;
    // le porteur le plus proche du fautif devient la victime ; sinon on lui passe le ballon
    if (mode === M_PORTE && carrier && carrier.e === vE) {
      const C0 = carrier;
      if (avanceDe(vE, C0.p) >= 0.7) return;
      if (dist(F.p, C0.p) < 30) f.V = C0;
      // jamais de passe en retrait juste pour provoquer la faute
      else if (t >= f.te && J !== C0 && (J.p[0] - C0.p[0]) * SENS[vE] > -3 && dist(C0.p, J.p) < 35) { f.V = J; passer(C0, J, true); }
    }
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

  // le jeu s'arrête aussi pour soigner un blessé
  const blessures = m.evenements.filter((e) => e.type === 'blessure' && e.minute <= 120).map((e) => {
    // si le remplaçant doit jouer très vite, la blessure est montrée plus tôt
    const prevu = attente.find((a) => a.sort === e.joueur)?.prevu ?? Infinity;
    return { t: Math.min(tEv(e), prevu) - 4, id: e.joueur!, libelle: e.libelle };
  }).sort((a, b) => a.t - b.t);
  let kb = 0, ka = 0;

  // ── boucle principale ──
  for (let i = 0; i < n; i++) {
    t = i * DT;
    SENS = [sensAttaque(s, 0, t), sensAttaque(s, 1, t)];
    if (kb < blessures.length && t >= blessures[kb].t && !sc && !fl && (mode === M_PORTE || mode === M_LIBRE)) {
      const { id, libelle } = blessures[kb++];
      const B = tous.get(id);
      const taker = carrier && carrier !== B ? carrier : proches[pe].find((J) => J !== B);
      if (B && estActif(B) && taker) {
        const detail = libelle ? decrireBlessure(libelle) : '';
        s.sifflets.push(t); bandeau(`BLESSURE · ${nom(B)}${detail ? ` : ${detail}` : ''}`);
        texte(`Jeu arrêté : ${nom(B)} reste au sol${detail ? ` (${detail})` : ''}`);
        B.sol = t + SOINS; B.lent = t + SOINS + 3; B.v = [0, 0];
        s.soins.push({ t, fin: B.sol, id: B.id });
        arreter('coupfranc', taker, bp, SOINS + 1);
      }
    }
    // remplacements en attente : faits dès que le jeu est arrêté
    // (sauf si l'entrant doit jouer l'action qui commence : très rare)
    // (le fautif de la prochaine faute aussi : il doit être entré avant de la commettre)
    const prochaine = kf < fautes.length && t >= fautes[kf].tDebut - 20 ? fautes[kf] : null;
    const requis = [sc?.ev.joueur, sc?.ev.passeur, fl?.fautif, fl?.penalty?.joueur, prochaine?.fautif, prochaine?.penalty?.joueur];
    const urgent = attente.slice(ka).reduce((dernier, a, k) => (a.entrants.some((id) => requis.includes(id)) ? ka + k : dernier), -1);
    // un blessé n'est remplacé qu'après avoir été vu au sol
    const aSoigner = (id?: string) => !!id && (blessures.slice(kb).some((b) => b.id === id) || s.soins.some((x) => x.id === id && t < x.fin));
    // un joueur qui doit encore commettre sa faute (carton du moteur) ne sort pas avant, si cette faute précède son changement
    const doitFauter = (a: { prevu: number; sort?: string }) => !!a.sort && ((fl?.phase === 0 && fl.fautif === a.sort)
      || fautes.slice(kf).some((f) => f.fautif === a.sort && f.te <= a.prevu + 4 + SEC_PAR_MINUTE));
    // le gardien qui garde le ballon en main laisse le temps de faire un changement qui attend depuis un moment
    const gardienTient = (a: { prevu: number }) => mode === M_PORTE && !!carrier?.gk && t < holdUntil && t >= a.prevu + 10;
    while (ka < attente.length && (ka <= urgent || t >= attente[ka].prevu && (!aSoigner(attente[ka].sort) || t >= finMatch - 1)
      && (!doitFauter(attente[ka]) || t >= finMatch - 1)
      && (mode === M_ARRET && arret?.type !== 'penalty' || gardienTient(attente[ka]) || t >= finMatch - 1))) {
      attente[ka++].appliquer(t);
      if (arret && mode === M_ARRET) arret.t1 = Math.max(arret.t1, t + 1.6);
    }
    majActifs();
    if (per + 1 < periodes.length && t >= periodes[per + 1][0] - 1e-9) {
      per++;
      finPer = periodes[per][1];
      if (per > 0) coupePeriode();
      placerEngagement(periodes[per][2], true, 1.4, 'engagement');
    }

    // fautes du moteur (cartons, penalties) : celles qu'on n'a pas eu le temps de jouer comptent quand même
    while (kf < fautes.length && (fautes[kf].periode < per || (fautes[kf].periode === per && t >= finPer - (fautes[kf].penalty ? 10 : 7)))) { if (!forcerFaute(fautes[kf])) break; kf++; }
    // fin de période proche : la faute en cours est commise tout de suite plutôt que perdue
    if (fl && !fl.penalty && fl.phase === 0 && fl.F && estActif(fl.F) && t >= finPer - 8) {
      const C = auContact(fl, fl.F) ?? rattraper(fl, fl.F, 25);
      if (C) commettreFaute(fl, C, fl.F);
    }
    if (fl && !fl.penalty && kf < fautes.length && fautes[kf].penalty && fautes[kf].periode === per && t >= fautes[kf].tDebut) {
      fl.V = null; fautes.splice(kf + 1, 0, fl); fl = null;
    }
    if (!fl && !sc && kf < fautes.length && fautes[kf].periode === per && t >= fautes[kf].tDebut) demarrerFaute(fautes[kf++]);

    // chances du moteur (elles passent avant une simple faute : un but ne doit jamais être perdu)
    if (!sc) {
      while (ke < evts.length && evts[ke].periode < per) butSansScene(evts[ke++]);
      // une action de fin de période démarre plus tôt, pour avoir le temps d'être jouée
      const due = ke < evts.length && evts[ke].periode === per && t >= Math.min(evts[ke].te, finPer - 12) - 9.5 && t < finPer - 0.8;
      if (due && fl && !fl.penalty && fl.phase === 0) {
        const C = fl.F ? auContact(fl, fl.F) : null;
        if (C) commettreFaute(fl, C, fl.F!);
        // la faute prévue avant l'action garde la priorité s'il reste le temps de jouer les deux
        else if (fl.te <= evts[ke].te && t < finPer - 30) { /* l'action attendra la faute */ }
        else { fl.V = null; fautes.splice(kf, 0, fl); fl = null; }
      }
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
        // jamais de frappe de plus de 25 m ni de ballon qui saute dans ses pieds : faute de temps, le but est compté sans image
        if (carrier === S && mode === M_PORTE) { if (dist(S.p, [butX(S.e), YC]) < 25) tirerScript(S); }
        else if (!(mode === M_VOL && vol && vol.rec === S)) volerBalle(S);
      }
    }

    if (mode === M_PORTE && carrier && estActif(carrier) && t >= cdec && t >= holdUntil && !(fl && fl.V === carrier && !typeReprise && (fl.penalty || (t < fl.tDebut + 24 && !positionDeTir(carrier))))) decider(carrier);
    majBalle();
    etapeJoueurs();
    enregistrer(i);
  }
  while (kf < fautes.length) abandonner(fautes[kf++]);
  // un but du moteur ne doit jamais manquer, même si le temps a manqué pour le jouer
  while (ke < evts.length) butSansScene(evts[ke++]);
  coupePeriode();
  while (ka < attente.length) attente[ka++].appliquer(finMatch - 0.5);
  // coups francs sur faute et penalties : bandeau affiché jusqu'à la frappe, et ralenti de la faute à la frappe
  for (const a of s.annonces) {
    const coupFranc = a.petit && a.texte.startsWith('COUP FRANC');
    const penalty = a.petit && a.texte.startsWith('PENALTY');
    if (!coupFranc && !penalty) continue;
    let i = Math.min(s.n - 1, Math.max(0, Math.round(a.t / DT)));
    while (i < s.n - 1 && s.etat[i] !== BALLE.ARRET && i * DT < a.t + 2) i++;
    let j = i;
    while (j < s.n - 1 && s.etat[j] === BALLE.ARRET) j++;
    const frappe = j * DT;
    // faute sifflée juste avant la fin d'une période : la reprise est un engagement, pas ce coup franc
    const coupure = s.periodes.find((p) => p.fin > a.t - 1.2 && p.fin < frappe + 0.5);
    if (coupure) { a.fin = Math.max(a.t + 0.01, coupure.fin); continue; }
    if (frappe - a.t > 20) continue;
    if (frappe > a.t + 2.6) a.fin = frappe;
    s.ralentis.push([a.t - 1.2, frappe + (penalty ? 1.6 : 0.8)]);
  }
  s.annonces.sort((a, b) => a.t - b.t);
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

/** Coup franc ou penalty en préparation à l'instant t : l'écran ralentit. */
export function ralentiA(s: Scenario, t: number): boolean {
  return s.ralentis.some(([a, b]) => t >= a && t < b);
}

/** Statistiques d'équipe d'un match, comptées sur les actions jouées en 2D (index 0 : domicile, 1 : extérieur). */
export interface StatsEquipes {
  possession: [number, number]; tirs: [number, number]; cadres: [number, number]; poteaux: [number, number];
  corners: [number, number]; fautes: [number, number]; horsJeu: [number, number]; jaunes: [number, number]; rouges: [number, number];
  penalties: [number, number];
}

export function statsEquipes(s: Scenario): StatsEquipes {
  const paire = (f: (e: 0 | 1) => number): [number, number] => [f(0), f(1)];
  const autre = (e: 0 | 1): 0 | 1 => (e === 0 ? 1 : 0);
  let p0 = 0, pt = 0;
  for (let i = 0; i < s.n; i++) if (s.etat[i] !== BALLE.ARRET) { pt++; if (s.poss[i] === 0) p0++; }
  const pos0 = pt ? Math.round((p0 / pt) * 100) : 50;
  // un but du moteur que le temps n'a pas permis de jouer compte quand même comme un tir cadré
  const sansTir = (e: 0 | 1) => Math.max(0, s.buts.filter((b) => b.equipe === e).length - s.tirs.filter((x) => x.equipe === e && x.kind === 'but').length);
  return {
    possession: [pos0, 100 - pos0],
    tirs: paire((e) => s.tirs.filter((x) => x.equipe === e).length + sansTir(e)),
    cadres: paire((e) => s.tirs.filter((x) => x.equipe === e && (x.kind === 'but' || x.kind === 'arret')).length + sansTir(e)),
    poteaux: paire((e) => s.tirs.filter((x) => x.equipe === e && x.kind === 'poteau').length),
    corners: paire((e) => s.jeu.filter((x) => x.type === 'corner' && x.equipe === e).length),
    // une faute est comptée à l'équipe qui la commet (le coup franc va à l'autre)
    fautes: paire((e) => s.jeu.filter((x) => (x.type === 'faute' || x.type === 'penalty') && x.equipe === autre(e)).length),
    horsJeu: paire((e) => s.jeu.filter((x) => x.type === 'horsjeu' && x.equipe === autre(e)).length),
    jaunes: paire((e) => s.cartons.filter((c) => c.equipe === e && c.type === 'jaune').length),
    rouges: paire((e) => s.cartons.filter((c) => c.equipe === e && c.type === 'rouge').length),
    penalties: paire((e) => s.jeu.filter((x) => x.type === 'penalty' && x.equipe === e).length),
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
