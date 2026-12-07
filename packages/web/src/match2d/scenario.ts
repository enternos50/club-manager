/**
 * Scénario d'un match en 2D : une suite d'actions (passes, conduites de balle, pertes, tirs) jouée en temps réel.
 *
 * Le moteur a déjà décidé du match : buts, occasions, arrêts, poteaux, changements, chacun avec sa minute.
 * Ici on met en scène : entre ces moments, du jeu généré (déterministe pour un match donné) ; avant chaque
 * moment, une attaque qui amène exactement ce tir. Le jeu généré ne produit jamais de but.
 *
 * Unités : terrain de 105 × 68 m ; temps en secondes réelles (4 min par mi-temps par défaut).
 */
import { attribut, type Club, type EtatJeu, type EvenementMatch, type Joueur, type Ligne, type Match } from '@club-manager/engine';

export const LONGUEUR = 105;
export const LARGEUR = 68;
/** Secondes réelles par minute de match : 4 minutes réelles pour 45 minutes. */
export const SEC_PAR_MINUTE = 240 / 45;
export const MI_TEMPS = 45 * SEC_PAR_MINUTE;

export type TypeSegment = 'passe' | 'conduite' | 'perte' | 'tir' | 'pause' | 'engagement';
export type Point = [number, number];

export interface Segment {
  t0: number;
  t1: number;
  type: TypeSegment;
  de: Point;
  vers: Point;
  /** équipe en possession après le segment (0 domicile, 1 extérieur) */
  equipe: 0 | 1;
  /** porteur du ballon pendant (conduite) ou après (passe, perte) le segment */
  porteur: string | null;
  /** joueur qui reçoit (passe) : il court vers le point d'arrivée */
  recepteur?: string;
  issue?: 'but' | 'arret' | 'poteau' | 'rate' | 'contre';
  texte?: string;
  /** tir « réel » venant du moteur */
  evenement?: EvenementMatch;
}

export interface EquipeScene {
  club: Club;
  /** onze de départ, dans l'ordre des postes (gardien, défense, milieu, attaque) */
  titulaires: string[];
  /** ancrage de chaque poste : x (0 = propre but, 1 = but adverse), y (0 = gauche en attaquant, 1 = droite) */
  ancres: Point[];
  lignes: Ligne[];
  couleurs: [string, string];
}

export interface Fait { t: number; texte: string; type: EvenementMatch['type'] }

export interface Scenario {
  segments: Segment[];
  equipes: [EquipeScene, EquipeScene];
  /** remplacements : à partir de t, `entre` prend la place de `sort` */
  changements: { t: number; equipe: 0 | 1; entre: string; sort: string }[];
  faits: Fait[];
  buts: { t: number; equipe: 0 | 1 }[];
  duree: number;
  /** noms courts des joueurs présents */
  noms: Record<string, string>;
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

/** Onze titulaires, lignes et ancrages d'une équipe pour ce match. */
function preparerEquipe(etat: EtatJeu, m: Match, cote: 'dom' | 'ext'): EquipeScene {
  const club = etat.clubs[m[cote]];
  const entres = new Set(m.evenements.filter((e) => e.type === 'remplacement' && e.club === club.id).map((e) => e.joueur!));
  const onze = (m.compos?.[cote] ?? []).filter((id) => !entres.has(id)).slice(0, 11);
  // lignes : d'après la formation si elle colle, sinon d'après le poste naturel
  const f = club.tactique.formation.split('-').map(Number);
  let lignes: Ligne[] = ['G', ...Array(f[0]).fill('D'), ...Array(f[1]).fill('M'), ...Array(f[2]).fill('A')];
  if (lignes.length !== onze.length) lignes = onze.map((id) => etat.joueurs[id]?.ligne ?? 'M');
  // de gauche à droite dans chaque ligne
  const ordre = onze.map((id, i) => ({ id, l: lignes[i], c: coteJoueur(etat.joueurs[id]), i }))
    .sort((a, b) => 'GDMA'.indexOf(a.l) - 'GDMA'.indexOf(b.l) || a.c - b.c || a.i - b.i);
  const ancres: Point[] = [];
  for (const x of ordre) {
    const memeLigne = ordre.filter((y) => y.l === x.l);
    const k = memeLigne.indexOf(x);
    const n = memeLigne.length;
    const y = n === 1 ? 0.5 : 0.12 + (0.76 * k) / (n - 1);
    // milieux et attaquants axiaux un peu plus hauts/bas selon leur rôle
    const decalage = x.l === 'M' && n >= 4 && (k === 0 || k === n - 1) ? 0.04 : 0;
    ancres.push([PROFONDEUR[x.l] + decalage, y]);
  }
  return { club, titulaires: ordre.map((x) => x.id), ancres, lignes: ordre.map((x) => x.l), couleurs: [club.couleurs[0], club.couleurs[1]] };
}

/** Sens d'attaque : domicile vers la droite en 1re mi-temps (et en 1re période de prolongation). */
export function sensAttaque(equipe: 0 | 1, t: number): 1 | -1 {
  const periode = t < MI_TEMPS ? 0 : t < 2 * MI_TEMPS ? 1 : t < 2 * MI_TEMPS + 15 * SEC_PAR_MINUTE ? 0 : 1;
  const domDroite = periode === 0;
  return (equipe === 0) === domDroite ? 1 : -1;
}

/** Position « de base » d'un joueur à l'instant t, selon le ballon et la possession. */
export function positionAncre(s: Scenario, equipe: 0 | 1, slot: number, t: number, ballon: Point, possession: 0 | 1): Point {
  const eq = s.equipes[equipe];
  const [ax, ay] = eq.ancres[slot];
  const sens = sensAttaque(equipe, t);
  // avancée du ballon vue par cette équipe (0 = son but, 1 = but adverse)
  const avance = sens === 1 ? ballon[0] / LONGUEUR : 1 - ballon[0] / LONGUEUR;
  const gardien = eq.lignes[slot] === 'G';
  const bloc = gardien ? 0.04 * (avance - 0.5) : 0.5 * (avance - 0.5) + (possession === equipe ? 0.07 : -0.05);
  let x = Math.min(0.96, Math.max(0.02, ax + bloc));
  // sans le ballon, on se replace derrière lui (les attaquants restent un peu plus haut)
  if (!gardien && possession !== equipe) x = Math.min(x, avance + 0.08 + (eq.lignes[slot] === 'A' ? 0.22 : eq.lignes[slot] === 'M' ? 0.08 : 0));
  const y = gardien ? 0.5 + (ballon[1] / LARGEUR - 0.5) * 0.25 : ay + (ballon[1] / LARGEUR - ay) * 0.28;
  const px = sens === 1 ? x * LONGUEUR : (1 - x) * LONGUEUR;
  return [px, Math.min(LARGEUR - 2, Math.max(2, y * LARGEUR))];
}

function dist(a: Point, b: Point) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

export function creerScenario(etat: EtatJeu, m: Match): Scenario {
  const r = hasard(`match2d-${m.id}`);
  const equipes: [EquipeScene, EquipeScene] = [preparerEquipe(etat, m, 'dom'), preparerEquipe(etat, m, 'ext')];
  const idx = (club: string): 0 | 1 => (club === m.dom ? 0 : 1);
  const finMatch = (m.prolongation || m.tab ? 120 : 90) * SEC_PAR_MINUTE;
  const tDe = (minute: number) => Math.min(finMatch - 1, Math.max(3, (Math.min(minute, 120) - 0.5) * SEC_PAR_MINUTE));

  // force relative des équipes (possession, duels) d'après les cotes d'avant-match
  const cotes = m.cotes ?? [0.4, 0.25, 0.35];
  const forceDom = Math.min(0.68, Math.max(0.32, 0.5 + (cotes[0] - cotes[2]) * 0.45));
  const force = (e: 0 | 1) => (e === 0 ? forceDom : 1 - forceDom);

  const changements = m.evenements.filter((e) => e.type === 'remplacement').map((e) => ({ t: tDe(e.minute), equipe: idx(e.club), entre: e.joueur!, sort: e.remplace! }));
  const faits: Fait[] = [];
  for (const e of m.evenements) {
    if (e.type === 'remplacement') faits.push({ t: tDe(e.minute), type: e.type, texte: `🔄 ${etat.joueurs[e.joueur!]?.nom} remplace ${etat.joueurs[e.remplace!]?.nom}` });
    if (e.type === 'blessure') faits.push({ t: tDe(e.minute), type: e.type, texte: `🚑 ${etat.joueurs[e.joueur!]?.nom} se blesse` });
  }

  const s: Scenario = { segments: [], equipes, changements, faits, buts: [], duree: finMatch, noms: {} };
  for (const id of [...(m.compos?.dom ?? []), ...(m.compos?.ext ?? [])]) s.noms[id] = etat.joueurs[id]?.nom ?? "?";

  /** Onze sur le terrain à l'instant t (après les changements). */
  const onzeA = (e: 0 | 1, t: number): string[] => {
    const ids = [...equipes[e].titulaires];
    for (const c of changements) if (c.equipe === e && c.t <= t) { const k = ids.indexOf(c.sort); if (k >= 0) ids[k] = c.entre; }
    return ids;
  };
  const nom = (id: string | null | undefined) => (id ? etat.joueurs[id]?.nom ?? '?' : '?');
  const joueur = (id: string) => etat.joueurs[id];

  let t = 0;
  let equipe: 0 | 1 = 0;
  let porteur: string | null = null;
  let ballon: Point = [LONGUEUR / 2, LARGEUR / 2];

  const ajouter = (seg: Omit<Segment, 't0' | 't1' | 'de'>, duree: number) => {
    const g: Segment = { ...seg, t0: t, de: ballon, t1: t + duree };
    s.segments.push(g);
    t = g.t1; ballon = g.vers; equipe = g.equipe; porteur = g.porteur;
  };
  /** Position d'un joueur (par son identifiant) à l'instant courant. */
  const positionDe = (e: 0 | 1, id: string): Point => {
    const slot = onzeA(e, t).indexOf(id);
    return positionAncre(s, e, Math.max(0, slot), t, ballon, equipe);
  };
  const avanceDe = (e: 0 | 1, p: Point) => (sensAttaque(e, t) === 1 ? p[0] / LONGUEUR : 1 - p[0] / LONGUEUR);
  const gardienDe = (e: 0 | 1) => onzeA(e, t)[0];

  const engagement = (e: 0 | 1) => {
    ballon = [LONGUEUR / 2, LARGEUR / 2];
    const ids = onzeA(e, t);
    const milieux = ids.filter((_, k) => equipes[e].lignes[k] === 'M' || equipes[e].lignes[k] === 'A');
    ajouter({ type: 'engagement', vers: ballon, equipe: e, porteur: r.choisir(milieux.length ? milieux : ids.slice(1)), texte: "Coup d'envoi" }, 1.6);
  };

  /** Perte de balle : l'adversaire le plus proche récupère. */
  const perte = (texte?: string) => {
    const adv: 0 | 1 = equipe === 0 ? 1 : 0;
    const ids = onzeA(adv, t).slice(1);
    const proche = ids.map((id) => ({ id, d: dist(positionDe(adv, id), ballon) })).sort((a, b) => a.d - b.d)[0];
    const p = positionDe(adv, proche.id);
    const vers: Point = [(ballon[0] * 2 + p[0]) / 3, (ballon[1] * 2 + p[1]) / 3];
    ajouter({ type: 'perte', vers, equipe: adv, porteur: proche.id, texte: texte ?? r.choisir([`Ballon récupéré par ${nom(proche.id)}`, `Tacle de ${nom(proche.id)}`, `Interception de ${nom(proche.id)}`]) }, 0.8);
  };

  const passe = (vers: string, cible?: Point, texte?: string) => {
    const arrivee = cible ?? positionDe(equipe, vers);
    const d = dist(ballon, arrivee);
    ajouter({ type: 'passe', vers: arrivee, equipe, porteur: vers, recepteur: vers, texte: texte ?? `${nom(porteur)} → ${nom(vers)}` }, Math.min(1.8, 0.45 + d / 32));
  };

  const conduite = (vers: Point, duree: number, texte?: string) => {
    ajouter({ type: 'conduite', vers, equipe, porteur, texte }, duree);
  };

  const versAvant = (p: Point, metres: number, lateral: number): Point => {
    const sens = sensAttaque(equipe, t);
    return [Math.min(LONGUEUR - 3, Math.max(3, p[0] + sens * metres)), Math.min(LARGEUR - 3, Math.max(3, p[1] + lateral))];
  };

  /** Une action de jeu « libre » (ne mène jamais à un but). */
  const actionLibre = () => {
    if (!porteur) { engagement(equipe); return; }
    const j = joueur(porteur);
    const av = avanceDe(equipe, ballon);
    const adv: 0 | 1 = equipe === 0 ? 1 : 0;
    const dribble = j ? attribut(j, 'DRI') : 65;
    let pPerte = 0.15 + (0.5 - force(equipe)) * 0.3 + (av > 0.68 ? 0.14 : 0) - (dribble - 70) * 0.004;
    pPerte = Math.min(0.42, Math.max(0.07, pPerte));
    const x = r.x();
    if (x < pPerte) { perte(); return; }
    if (av > 0.74 && r.x() < 0.13 && equipes[equipe].lignes[onzeA(equipe, t).indexOf(porteur)] !== 'G') {
      // frappe de loin ou centre repoussé : jamais de but
      const sens = sensAttaque(equipe, t);
      const contre = r.x() < 0.5;
      const cible: Point = contre ? versAvant(ballon, 4, r.entre(-3, 3)) : [sens === 1 ? LONGUEUR + 1 : -1, r.choisir([r.entre(18, 28), r.entre(40, 50)])];
      ajouter({ type: 'tir', vers: cible, equipe, porteur, issue: contre ? 'contre' : 'rate', texte: contre ? `Frappe de ${nom(porteur)}, contrée !` : `Frappe de ${nom(porteur)}… à côté` }, 0.9);
      if (contre) { perte(); return; }
      // sortie de but : le gardien adverse relance
      const g = gardienDe(adv);
      ajouter({ type: 'pause', vers: positionAncre(s, adv, 0, t, ballon, adv), equipe: adv, porteur: g, texte: 'Sortie de but' }, 1.6);
      return;
    }
    if (r.x() < 0.3) {
      const metres = r.entre(5, 13);
      conduite(versAvant(ballon, metres, r.entre(-6, 6)), r.entre(1.1, 1.9), r.x() < 0.35 ? `${nom(porteur)} accélère` : undefined);
      return;
    }
    // passe : un coéquipier, plutôt vers l'avant
    const ids = onzeA(equipe, t).filter((id) => id !== porteur);
    const choix = ids.map((id) => {
      const p = positionDe(equipe, id);
      const d = dist(p, ballon);
      const gain = (avanceDe(equipe, p) - av) * 100;
      const gardien = equipes[equipe].lignes[onzeA(equipe, t).indexOf(id)] === 'G';
      const poids = d < 6 || d > 42 ? 0.05 : Math.max(0.1, 1 + gain / 12) * (gardien ? 0.15 : 1) * (0.6 + r.x());
      return { id, poids };
    });
    const total = choix.reduce((a, c) => a + c.poids, 0);
    let tire = r.x() * total;
    const cible = choix.find((c) => (tire -= c.poids) <= 0) ?? choix[0];
    passe(cible.id);
  };

  /** Attaque scénarisée qui se termine par le tir décidé par le moteur, au temps te. */
  const attaque = (ev: EvenementMatch, te: number) => {
    const e = idx(ev.club);
    const adv: 0 | 1 = e === 0 ? 1 : 0;
    if (equipe !== e) perte();
    const onze = onzeA(e, t);
    const tireur = ev.joueur && onze.includes(ev.joueur) ? ev.joueur : onze[onze.length - 1];
    const passeur = ev.passeur && onze.includes(ev.passeur) && ev.passeur !== tireur ? ev.passeur : null;
    const sens = sensAttaque(e, t);
    const xTir = sens === 1 ? r.entre(86, 95) : LONGUEUR - r.entre(86, 95);
    const pointTir: Point = [xTir, r.entre(22, 46)];
    // relais : 1 ou 2 coéquipiers, puis le passeur, puis le tireur
    const relais = onze.filter((id, k) => id !== tireur && id !== passeur && equipes[e].lignes[k] !== 'G' && id !== porteur);
    const etapes: string[] = [];
    const nbRelais = te - t > 6 ? 2 : te - t > 3.5 ? 1 : 0;
    for (let k = 0; k < nbRelais; k++) etapes.push(r.choisir(relais));
    if (passeur) etapes.push(passeur);
    etapes.push(tireur);
    const restant = Math.max(0.8, te - t - 0.9);
    const pasT = restant / etapes.length;
    etapes.forEach((id, k) => {
      const frac = (k + 1) / etapes.length;
      const cible: Point = [ballon[0] + (pointTir[0] - ballon[0]) * frac + r.entre(-4, 4), ballon[1] + (pointTir[1] - ballon[1]) * frac + r.entre(-8, 8)];
      const arrivee: Point = k === etapes.length - 1 ? pointTir : [Math.min(LONGUEUR - 4, Math.max(4, cible[0])), Math.min(LARGEUR - 4, Math.max(4, cible[1]))];
      if (id === porteur) conduite(arrivee, Math.max(0.6, pasT));
      else {
        const d = dist(ballon, arrivee);
        ajouter({ type: 'passe', vers: arrivee, equipe: e, porteur: id, recepteur: id, texte: `${nom(porteur)} → ${nom(id)}` }, Math.max(0.5, Math.min(pasT, 0.45 + d / 28)));
        if (pasT > 1.6) conduite(versAvant(ballon, 2, 0), Math.min(1, pasT - 1));
      }
    });
    // le tir
    const butX = sens === 1 ? LONGUEUR : 0;
    const g = gardienDe(adv);
    if (ev.type === 'but') {
      ajouter({ type: 'tir', vers: [butX + sens * 1.2, r.entre(31, 37)], equipe: e, porteur: null, issue: 'but', evenement: ev, texte: `BUT ! ${nom(tireur)}${passeur ? ` (passe de ${nom(passeur)})` : ''}` }, 0.8);
      s.buts.push({ t, equipe: e });
      ajouter({ type: 'pause', vers: ballon, equipe: adv, porteur: null, texte: `BUT ! ${nom(tireur)}` }, 3.5);
      engagement(adv);
    } else if (ev.type === 'arret') {
      const pg = positionAncre(s, adv, 0, t, ballon, e);
      ajouter({ type: 'tir', vers: [butX - sens * 1.5, pg[1] + r.entre(-2, 2)], equipe: adv, porteur: g, issue: 'arret', evenement: ev, texte: `Tir de ${nom(tireur)}… arrêt de ${nom(g)} !` }, 0.8);
      ajouter({ type: 'pause', vers: ballon, equipe: adv, porteur: g }, 1.4);
    } else if (ev.type === 'poteau') {
      ajouter({ type: 'tir', vers: [butX, r.x() < 0.5 ? 30.4 : 37.6], equipe: e, porteur: null, issue: 'poteau', evenement: ev, texte: `Poteau ! Frappe de ${nom(tireur)}` }, 0.8);
      ajouter({ type: 'conduite', vers: [butX - sens * 9, r.entre(24, 44)], equipe: e, porteur: null }, 0.6);
      perte('Ballon repoussé par la défense');
    } else {
      ajouter({ type: 'tir', vers: [butX + sens * 1.5, r.x() < 0.5 ? r.entre(24, 29) : r.entre(39, 44)], equipe: e, porteur: null, issue: 'rate', evenement: ev, texte: `Occasion pour ${nom(tireur)}… à côté !` }, 0.8);
      ajouter({ type: 'pause', vers: positionAncre(s, adv, 0, t, ballon, adv), equipe: adv, porteur: g, texte: 'Sortie de but' }, 1.6);
    }
  };

  const tirs = m.evenements
    .filter((e) => ['but', 'occasion', 'arret', 'poteau'].includes(e.type) && e.minute <= 120)
    .map((e) => ({ ev: e, te: tDe(e.minute) }))
    .sort((a, b) => a.te - b.te);

  // périodes : 0-45, 45-90 (+ prolongations)
  const periodes: [number, number, 0 | 1][] = [[0, MI_TEMPS, 0], [MI_TEMPS, 2 * MI_TEMPS, 1]];
  if (finMatch > 2 * MI_TEMPS) periodes.push([2 * MI_TEMPS, 2 * MI_TEMPS + 15 * SEC_PAR_MINUTE, 0], [2 * MI_TEMPS + 15 * SEC_PAR_MINUTE, finMatch, 1]);
  let k = 0;
  for (const [debut, fin, coup] of periodes) {
    t = debut;
    engagement(coup);
    while (t < fin - 0.5) {
      const prochain = tirs[k];
      if (prochain && prochain.te < fin && t >= prochain.te - 7.5) { attaque(prochain.ev, Math.max(prochain.te, t + 1.5)); k++; continue; }
      actionLibre();
    }
    // les tirs qui n'ont pas pu être joués dans la période passent à la suivante
  }
  return s;
}

/** Position du ballon à l'instant t (avec un léger effet de hauteur pour les passes longues). */
export function ballonA(s: Scenario, t: number): { p: Point; hauteur: number; seg: Segment | null } {
  const segs = s.segments;
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (segs[mid].t0 <= t) lo = mid; else hi = mid - 1; }
  const seg = segs[lo];
  if (!seg) return { p: [LONGUEUR / 2, LARGEUR / 2], hauteur: 0, seg: null };
  const u = Math.min(1, Math.max(0, (t - seg.t0) / (seg.t1 - seg.t0 || 1)));
  const e = seg.type === 'tir' || seg.type === 'passe' ? 1 - (1 - u) * (1 - u) : u;
  const p: Point = [seg.de[0] + (seg.vers[0] - seg.de[0]) * e, seg.de[1] + (seg.vers[1] - seg.de[1]) * e];
  const longue = seg.type === 'passe' && dist(seg.de, seg.vers) > 25;
  return { p, hauteur: longue ? Math.sin(u * Math.PI) * 1 : 0, seg };
}
