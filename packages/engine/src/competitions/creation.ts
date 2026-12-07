/**
 * Création des compétitions d'une saison : championnats, coupes nationales, coupes d'Europe.
 */
import { forceReference } from '../club/compo';
import { rng, type Rng } from '../rng';
import type { ClubId, Competition, EtatJeu, TourCoupe } from '../types';
import { datesChampionnat, datesCoupeNationale, datesEurope, rondes } from './calendrier';
import { creerConfrontation, creerMatch, nouveauTour, nouvelleCompetition, tirerTour, trierClassement, zonesChampionnat } from './competition';

export const CHAMPIONNATS: Record<string, { nom: string; pays: string; division: 1 | 2; d2?: string; d1?: string }> = {
  L1: { nom: 'Ligue 1', pays: 'FRA', division: 1, d2: 'L2' },
  PL: { nom: 'Premier League', pays: 'ENG', division: 1, d2: 'CH' },
  LIGA: { nom: 'LaLiga', pays: 'ESP', division: 1, d2: 'LIGA2' },
  SA: { nom: 'Serie A', pays: 'ITA', division: 1, d2: 'SB' },
  BL: { nom: 'Bundesliga', pays: 'GER', division: 1, d2: 'BL2' },
  L2: { nom: 'Ligue 2', pays: 'FRA', division: 2, d1: 'L1' },
  CH: { nom: 'Championship', pays: 'ENG', division: 2, d1: 'PL' },
  LIGA2: { nom: 'LaLiga 2', pays: 'ESP', division: 2, d1: 'LIGA' },
  SB: { nom: 'Serie B', pays: 'ITA', division: 2, d1: 'SA' },
  BL2: { nom: '2. Bundesliga', pays: 'GER', division: 2, d1: 'BL' },
};

export const COUPES_NATIONALES: Record<string, { id: string; nom: string; d1: string; d2: string }> = {
  FRA: { id: 'CDF', nom: 'Coupe de France', d1: 'L1', d2: 'L2' },
  ENG: { id: 'FAC', nom: 'FA Cup', d1: 'PL', d2: 'CH' },
  ESP: { id: 'CDR', nom: 'Copa del Rey', d1: 'LIGA', d2: 'LIGA2' },
  ITA: { id: 'CI', nom: 'Coppa Italia', d1: 'SA', d2: 'SB' },
  GER: { id: 'DFB', nom: 'DFB-Pokal', d1: 'BL', d2: 'BL2' },
};

export const COUPES_EUROPE = {
  LDC: 'Ligue des champions',
  LE: 'Ligue Europa',
  LC: 'Ligue Conférence',
} as const;

export function clubsDuChampionnat(etat: EtatJeu, id: string): ClubId[] {
  return Object.values(etat.clubs).filter((c) => c.ligue === id).map((c) => c.id).sort();
}

function creerChampionnat(etat: EtatJeu, id: string, s: number): void {
  const def = CHAMPIONNATS[id];
  const clubs = clubsDuChampionnat(etat, id);
  const comp = nouvelleCompetition(id, 'championnat', def.nom, s, clubs, { pays: def.pays, division: def.division, zones: zonesChampionnat(id, clubs.length) });
  etat.competitions[id] = comp;
  const journees = rondes(clubs, rng(etat.graine, 'calendrier', id, s));
  const dates = datesChampionnat(s, journees.length);
  journees.forEach((j, i) => {
    for (const [dom, ext] of j) creerMatch(etat, comp, `J${i + 1}`, dates[i], dom, ext);
  });
}

function division(etat: EtatJeu, club: ClubId): number {
  const l = etat.clubs[club].ligue;
  return l ? CHAMPIONNATS[l].division : 3;
}

/** Le club de division inférieure reçoit ; à égalité, tirage. */
export function hoteCoupe(etat: EtatJeu, r: Rng) {
  return (a: ClubId, b: ClubId) => {
    const da = division(etat, a), db = division(etat, b);
    return da === db ? r.chance(0.5) : da > db;
  };
}

function creerCoupeNationale(etat: EtatJeu, pays: string, s: number): void {
  const def = COUPES_NATIONALES[pays];
  const clubs = [...clubsDuChampionnat(etat, def.d1), ...clubsDuChampionnat(etat, def.d2)].filter((c) => !etat.clubs[c].reserve);
  const comp = nouvelleCompetition(def.id, 'coupe', def.nom, s, clubs, { pays, classement: [] });
  etat.competitions[def.id] = comp;
  const d = datesCoupeNationale(s);
  const r = rng(etat.graine, 'coupe', def.id, s);
  const tours: TourCoupe[] = [];
  const prelim = Math.max(0, clubs.length - 32);
  if (prelim > 0) tours.push(nouveauTour('Tour préliminaire', [d[0]]));
  tours.push(nouveauTour('16es de finale', [d[1]]), nouveauTour('8es de finale', [d[2]]), nouveauTour('Quarts de finale', [d[3]]),
    nouveauTour('Demi-finales', [d[4]]), nouveauTour('Finale', [d[5]], true));
  comp.tours = tours;
  // Les clubs les plus faibles de D2 jouent le tour préliminaire.
  const parForce = [...clubs].sort((a, b) => forceReference(etat, etat.clubs[a]) - forceReference(etat, etat.clubs[b]));
  if (prelim > 0) {
    tours[0].qualifies = parForce.slice(0, prelim * 2);
    tours[1].qualifies = parForce.slice(prelim * 2);
  } else {
    tours[0].qualifies = clubs;
  }
  tirerTour(etat, comp, tours[0], r, hoteCoupe(etat, r));
}

// ───────────────────────── Coupes d'Europe ─────────────────────────

/** Complète la liste des qualifiés avec des clubs invités, par force (avec un peu de hasard). */
export function completerQualifies(etat: EtatJeu, s: number): Record<'LDC' | 'LE' | 'LC', ClubId[]> {
  const q = etat.qualifiesEurope;
  const res = { LDC: [...new Set(q.LDC)], LE: [...new Set(q.LE)], LC: [...new Set(q.LC)] };
  res.LE = res.LE.filter((c) => !res.LDC.includes(c));
  res.LC = res.LC.filter((c) => !res.LDC.includes(c) && !res.LE.includes(c));
  const pris = new Set([...res.LDC, ...res.LE, ...res.LC]);
  const r = rng(etat.graine, 'invites', s);
  const invites = Object.values(etat.clubs).filter((c) => c.ligue === null && !pris.has(c.id))
    .map((c) => ({ id: c.id, pays: c.pays, score: forceReference(etat, c) + c.reputation * 0.05 + r.normal(0, 2.5) }))
    .sort((a, b) => b.score - a.score);
  for (const comp of ['LDC', 'LE', 'LC'] as const) {
    res[comp] = res[comp].slice(0, 36);
    const parPays: Record<string, number> = {};
    for (const inv of invites) {
      if (res[comp].length >= 36) break;
      if (pris.has(inv.id)) continue;
      if ((parPays[inv.pays] ?? 0) >= 3) continue;
      parPays[inv.pays] = (parPays[inv.pays] ?? 0) + 1;
      res[comp].push(inv.id); pris.add(inv.id);
    }
  }
  // Réserve épuisée (rare) : on lève la limite par pays, puis on puise dans les championnats.
  const secours = [
    ...invites.map((i) => i.id),
    ...Object.values(etat.clubs).filter((c) => c.ligue !== null && !c.reserve)
      .sort((a, b) => forceReference(etat, b) - forceReference(etat, a)).map((c) => c.id),
  ];
  for (const comp of ['LC', 'LE', 'LDC'] as const) {
    for (const id of secours) {
      if (res[comp].length >= 36) break;
      if (pris.has(id)) continue;
      res[comp].push(id); pris.add(id);
    }
  }
  return res;
}

function nbConflits(etat: EtatJeu, paires: [ClubId, ClubId][]): number {
  return paires.filter(([a, b]) => etat.clubs[a].pays === etat.clubs[b].pays).length;
}

/**
 * Phase de ligue : 36 clubs en 4 chapeaux de 9. Chaque club affronte deux adversaires de chacun
 * des trois autres chapeaux (6 journées), plus deux adversaires tirés librement (LDC et LE : 8 journées).
 */
export function appariementsPhase(etat: EtatJeu, chapeaux: ClubId[][], nbJournees: number, r: Rng): [ClubId, ClubId][][] {
  const motifs: [number, number][][] = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
  let meilleur: [ClubId, ClubId][][] = [], meilleurScore = Infinity;
  for (let essai = 0; essai < 40; essai++) {
    const ch = chapeaux.map((c) => r.melanger([...c]));
    const journees: [ClubId, ClubId][][] = [];
    for (let k = 0; k < 6; k++) {
      const decalage = k < 3 ? 0 : 4;
      const j: [ClubId, ClubId][] = [];
      for (const [p, q] of motifs[k % 3]) {
        for (let i = 0; i < 9; i++) {
          const a = ch[p][i], b = ch[q][(i + decalage) % 9];
          j.push(k < 3 ? [a, b] : [b, a]);
        }
      }
      journees.push(j);
    }
    const score = journees.reduce((s, j) => s + nbConflits(etat, j), 0);
    if (score < meilleurScore) { meilleurScore = score; meilleur = journees; }
    if (score === 0) break;
  }
  if (nbJournees > 6) {
    const deja = new Set(meilleur.flat().map(([a, b]) => [a, b].sort().join('|')));
    const domiciles: Record<ClubId, number> = {};
    for (const [a] of meilleur.flat()) domiciles[a] = (domiciles[a] ?? 0) + 1;
    const tous = chapeaux.flat();
    for (let k = 6; k < nbJournees; k++) {
      let journee: [ClubId, ClubId][] | null = null;
      for (let essai = 0; essai < 200 && !journee; essai++) {
        const restants = r.melanger([...tous]);
        const j: [ClubId, ClubId][] = [];
        while (restants.length) {
          const a = restants.shift()!;
          const idx = restants.findIndex((b) => !deja.has([a, b].sort().join('|')) && (essai > 150 || etat.clubs[a].pays !== etat.clubs[b].pays));
          if (idx < 0) break;
          const b = restants.splice(idx, 1)[0];
          j.push((domiciles[a] ?? 0) <= (domiciles[b] ?? 0) ? [a, b] : [b, a]);
        }
        if (j.length === tous.length / 2) journee = j;
      }
      if (!journee) break;
      for (const [a, b] of journee) { deja.add([a, b].sort().join('|')); domiciles[a] = (domiciles[a] ?? 0) + 1; }
      meilleur.push(journee);
    }
  }
  return meilleur;
}

export function creerCoupeEurope(etat: EtatJeu, id: 'LDC' | 'LE' | 'LC', clubs: ClubId[], s: number): Competition {
  const comp = nouvelleCompetition(id, 'europe', COUPES_EUROPE[id], s, clubs, {
    zones: [{ de: 1, a: 8, type: 'ldc' }, { de: 9, a: 24, type: 'europe' }, { de: 25, a: 36, type: 'relegation' }],
  });
  etat.competitions[id] = comp;
  const tri = [...clubs].sort((a, b) => forceReference(etat, etat.clubs[b]) + etat.clubs[b].reputation * 0.1 - forceReference(etat, etat.clubs[a]) - etat.clubs[a].reputation * 0.1);
  comp.chapeaux = [0, 1, 2, 3].map((i) => tri.slice(i * 9, i * 9 + 9));
  const d = datesEurope(s, id);
  const journees = appariementsPhase(etat, comp.chapeaux, d.phase.length, rng(etat.graine, 'europe', id, s));
  journees.forEach((j, i) => { for (const [a, b] of j) creerMatch(etat, comp, `Phase de ligue J${i + 1}`, d.phase[i], a, b); });
  comp.tours = [
    nouveauTour('Barrages', d.barrages), nouveauTour('8es de finale', d.huitiemes), nouveauTour('Quarts de finale', d.quarts),
    nouveauTour('Demi-finales', d.demies), nouveauTour('Finale', [d.finale], true),
  ];
  comp.tourActuel = -1; // phase de ligue en cours
  return comp;
}

/** Fin de la phase de ligue : barrages 9e-24e, les 8 premiers attendent en huitièmes. */
export function finPhaseEurope(etat: EtatJeu, comp: Competition): void {
  trierClassement(comp.classement);
  const rang = comp.classement.map((l) => l.club);
  comp.tourActuel = 0;
  const barrages = comp.tours[0];
  for (let i = 0; i < 8; i++) creerConfrontation(etat, comp, barrages, rang[8 + i], rang[23 - i]);
  comp.tours[1].exemptes = rang.slice(0, 8);
}

/** Tirage « à tableau » des coupes d'Europe (pas de tirage au sort après la phase de ligue). */
export function tirageEurope(etat: EtatJeu, comp: Competition) {
  return (tour: TourCoupe, index: number): boolean => {
    const r = rng(etat.graine, 'tableau', comp.id, comp.saison, index);
    if (index === 1) {
      // tour.qualifies : vainqueurs des barrages dans l'ordre (9/24, 10/23, … 16/17)
      const ordre = [0, 7, 3, 4, 1, 6, 2, 5];
      for (const i of ordre) creerConfrontation(etat, comp, tour, tour.exemptes[i], tour.qualifies[7 - i]);
      return true;
    }
    for (let i = 0; i + 1 < tour.qualifies.length; i += 2) {
      let a = tour.qualifies[i], b = tour.qualifies[i + 1];
      if (r.chance(0.5)) [a, b] = [b, a];
      creerConfrontation(etat, comp, tour, a, b, tour.final);
    }
    return true;
  };
}

export function creerCompetitionsSaison(etat: EtatJeu, s: number): void {
  // On repart d'un calendrier vide (les matchs de la saison passée ont été archivés).
  etat.competitions = {};
  etat.matchs = {};
  for (const id of Object.keys(CHAMPIONNATS)) creerChampionnat(etat, id, s);
  for (const pays of Object.keys(COUPES_NATIONALES)) creerCoupeNationale(etat, pays, s);
  const q = completerQualifies(etat, s);
  for (const id of ['LDC', 'LE', 'LC'] as const) creerCoupeEurope(etat, id, q[id], s);
}

export { creerMatch };
