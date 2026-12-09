/**
 * Outils communs aux compétitions : création de matchs, classements, coupes à élimination.
 */
import { rng, type Rng } from '../rng';
import type { ClubId, CompId, Competition, EtatJeu, LigneClassement, Match, MatchId, TourCoupe, TypeCompetition, Zone } from '../types';

export function nouvelleCompetition(id: CompId, type: TypeCompetition, nom: string, saison: number, clubs: ClubId[], extra: Partial<Competition> = {}): Competition {
  return {
    id, type, nom, pays: null, division: null, saison, clubs, matchs: [],
    classement: clubs.map(ligneVide), zones: [], tours: [], tourActuel: 0, vainqueur: null, termine: false, chapeaux: [],
    ...extra,
  };
}

export function ligneVide(club: ClubId): LigneClassement {
  return { club, j: 0, g: 0, n: 0, p: 0, bp: 0, bc: 0, pts: 0, forme: [] };
}

/** Jour libre pour un club : décale d'un jour si le club joue déjà ce jour-là. */
function jourLibre(etat: EtatJeu, dom: ClubId, ext: ClubId, jour: number): number {
  let j = jour;
  for (let essai = 0; essai < 4; essai++) {
    const pris = Object.values(etat.matchs).some((m) => m.jour === j && !m.joue && (m.dom === dom || m.ext === dom || m.dom === ext || m.ext === ext));
    if (!pris) return j;
    j += 1;
  }
  return j;
}

export function creerMatch(etat: EtatJeu, comp: Competition, tour: string, jour: number, dom: ClubId, ext: ClubId, opts: Partial<Match> = {}, verifierConflit = false): Match {
  etat.compteurs.match += 1;
  const id: MatchId = `m${etat.compteurs.match}`;
  const m: Match = {
    id, comp: comp.id, tour, jour: verifierConflit ? jourLibre(etat, dom, ext, jour) : jour, dom, ext, neutre: false, joue: false,
    score: null, prolongation: false, tab: null, aller: null, elimination: false,
    evenements: [], compos: null, notes: null, cotes: null, ...opts,
  };
  etat.matchs[id] = m;
  comp.matchs.push(id);
  return m;
}

export function trierClassement(c: LigneClassement[]): LigneClassement[] {
  return c.sort((a, b) => b.pts - a.pts || (b.bp - b.bc) - (a.bp - a.bc) || b.bp - a.bp || a.club.localeCompare(b.club));
}

export function majClassement(comp: Competition, m: Match): void {
  if (!m.score) return;
  const ld = comp.classement.find((l) => l.club === m.dom);
  const le = comp.classement.find((l) => l.club === m.ext);
  if (!ld || !le) return;
  const [a, b] = m.score;
  for (const [l, bp, bc] of [[ld, a, b], [le, b, a]] as [LigneClassement, number, number][]) {
    l.j++; l.bp += bp; l.bc += bc;
    const res = bp > bc ? 'V' : bp < bc ? 'D' : 'N';
    if (res === 'V') { l.g++; l.pts += 3; } else if (res === 'N') { l.n++; l.pts += 1; } else l.p++;
    l.forme.push(res);
    if (l.forme.length > 5) l.forme.shift();
  }
  trierClassement(comp.classement);
}

export function rangDans(comp: Competition, club: ClubId): number {
  return comp.classement.findIndex((l) => l.club === club) + 1;
}

// ───────────────────────── Coupes à élimination ─────────────────────────

export function nouveauTour(nom: string, jours: number[], final = false): TourCoupe {
  return { nom, jours, final, qualifies: [], exemptes: [], confrontations: [] };
}

/** Vainqueur d'une confrontation une fois tous ses matchs joués (null sinon). */
export function vainqueurConfrontation(etat: EtatJeu, conf: TourCoupe['confrontations'][number]): ClubId | null {
  const matchs = conf.matchs.map((id) => etat.matchs[id]);
  if (matchs.some((m) => !m.joue)) return null;
  const dernier = matchs[matchs.length - 1];
  if (dernier.tab) return dernier.tab[0] > dernier.tab[1] ? dernier.dom : dernier.ext;
  let butsA = 0, butsB = 0;
  for (const m of matchs) {
    butsA += m.dom === conf.a ? m.score![0] : m.score![1];
    butsB += m.dom === conf.b ? m.score![0] : m.score![1];
  }
  return butsA >= butsB ? conf.a : conf.b;
}

/**
 * Crée les matchs d'une confrontation. `a` reçoit au retour (meilleure tête de série) ;
 * en match sec, `a` reçoit sauf si `neutre`.
 */
export function creerConfrontation(etat: EtatJeu, comp: Competition, tour: TourCoupe, a: ClubId, b: ClubId, neutre = false): void {
  const conf = { a, b, matchs: [] as MatchId[], vainqueur: null as ClubId | null };
  if (tour.jours.length === 2) {
    const aller = creerMatch(etat, comp, `${tour.nom} (aller)`, tour.jours[0], b, a, {}, true);
    const retour = creerMatch(etat, comp, `${tour.nom} (retour)`, tour.jours[1], a, b, { aller: aller.id, elimination: true }, true);
    conf.matchs.push(aller.id, retour.id);
  } else {
    const m = creerMatch(etat, comp, tour.nom, tour.jours[0], a, b, { elimination: true, neutre }, true);
    conf.matchs.push(m.id);
  }
  tour.confrontations.push(conf);
}

/**
 * Tire au sort les confrontations d'un tour à partir de ses qualifiés.
 * `hote` choisit qui reçoit (par défaut : aléatoire).
 */
export function tirerTour(etat: EtatJeu, comp: Competition, tour: TourCoupe, r: Rng, hote?: (a: ClubId, b: ClubId) => boolean): void {
  const clubs = r.melanger([...tour.qualifies]);
  for (let i = 0; i + 1 < clubs.length; i += 2) {
    let a = clubs[i], b = clubs[i + 1];
    if (hote ? !hote(a, b) : r.chance(0.5)) [a, b] = [b, a];
    creerConfrontation(etat, comp, tour, a, b, tour.final);
  }
}

/** Fait avancer une coupe : enregistre les vainqueurs du tour en cours et tire le suivant si prêt. */
export function avancerCoupe(etat: EtatJeu, comp: Competition, hote?: (a: ClubId, b: ClubId) => boolean, tirageSpecial?: (tour: TourCoupe, index: number) => boolean): ClubId[] {
  const tour = comp.tours[comp.tourActuel];
  if (!tour || !tour.confrontations.length) return [];
  for (const c of tour.confrontations) if (!c.vainqueur) c.vainqueur = vainqueurConfrontation(etat, c);
  if (tour.confrontations.some((c) => !c.vainqueur)) return [];
  const vainqueurs = tour.confrontations.map((c) => c.vainqueur!);
  if (tour.final) {
    comp.vainqueur = vainqueurs[0];
    comp.termine = true;
    return vainqueurs;
  }
  comp.tourActuel += 1;
  const suivant = comp.tours[comp.tourActuel];
  suivant.qualifies.push(...vainqueurs);
  if (!(tirageSpecial && tirageSpecial(suivant, comp.tourActuel))) {
    tirerTour(etat, comp, suivant, rng(etat.graine, 'tirage', comp.id, comp.saison, comp.tourActuel), hote);
  }
  return vainqueurs;
}

export function zonesChampionnat(id: CompId, n: number): Zone[] {
  const d1 = ['L1', 'PL', 'LIGA', 'SA', 'BL'].includes(id);
  if (d1) {
    const barrage = id === 'L1' || id === 'BL';
    const desc = barrage ? 2 : 3;
    const z: Zone[] = [
      { de: 1, a: 4, type: 'ldc' }, { de: 5, a: 5, type: 'europe' }, { de: 6, a: 6, type: 'conference' },
      { de: n - desc + 1, a: n, type: 'relegation' },
    ];
    if (barrage) z.push({ de: n - 2, a: n - 2, type: 'barrage' });
    return z;
  }
  // 2 montées directes partout ; places de barrages / play-offs selon le pays
  const dernierBarrage: Record<string, number> = { L2: 5, BL2: 3, CH: 6, LIGA2: 6, SB: 8 };
  return [{ de: 1, a: 2, type: 'montee' }, { de: 3, a: dernierBarrage[id] ?? 3, type: 'barrage' }];
}
