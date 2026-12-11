/**
 * Indicateurs d'équilibre d'une partie (utilisés par la simulation longue et ses tests).
 */
import { saisonDe } from '../dates';
import { CHAMPIONNATS } from '../competitions/creation';
import { joueursDuClub, moyenne } from '../util';
import type { EtatJeu } from '../types';

export interface IndicateursSaison {
  saison: number;
  joueurs: number;
  libres: number;
  noteMoyenneTitulairesD1: number;
  noteMax: number;
  joueurs90: number;
  joueurs85: number;
  blessuresParTitulaire: number;
  dureeMoyenneBlessure: number;
  retraites: number;
  jeunes: number;
  transferts: number;
  prets: number;
  signaturesLibres: number;
  tailleEffectifMin: number;
  tailleEffectifMax: number;
  soldeMedianD1: number;
  soldeMin: number;
  soldeMax: number;
  champions: Record<string, string>;
  butsParMatch: number;
}

export function indicateurs(etat: EtatJeu, precedents?: { blessures: number; jours: number; retraites: number; jeunes: number; transferts: number; prets: number; libres: number }): IndicateursSaison {
  const joueurs = Object.values(etat.joueurs);
  const titulairesD1: number[] = [];
  let nbTitulaires = 0;
  const clubsD1 = Object.values(etat.clubs).filter((c) => c.ligue && CHAMPIONNATS[c.ligue].division === 1);
  for (const c of clubsD1) {
    const notes = joueursDuClub(etat, c.id).map((j) => j.note).sort((a, b) => b - a).slice(0, 11);
    titulairesD1.push(...notes);
    nbTitulaires += 11;
  }
  const tailles = Object.values(etat.clubs).map((c) => c.effectif.length);
  const soldes = clubsD1.map((c) => c.finances.solde).sort((a, b) => a - b);
  const p = precedents ?? { blessures: 0, jours: 0, retraites: 0, jeunes: 0, transferts: 0, prets: 0, libres: 0 };
  const blessures = etat.stats.blessures - p.blessures;
  // nombre de titulaires de tous les clubs (≈ 11 par club)
  const titulairesTotal = Object.keys(etat.clubs).length * 11;
  const champions: Record<string, string> = {};
  for (const pal of etat.palmares.filter((x) => x.saison === etat.saison - 1 || x.saison === etat.saison)) champions[pal.comp] = etat.clubs[pal.vainqueur]?.nom ?? pal.vainqueur;
  const matchs = Object.values(etat.matchs).filter((m) => m.joue && m.score);
  void nbTitulaires;
  return {
    saison: etat.saison,
    joueurs: joueurs.length,
    libres: joueurs.filter((j) => !j.clubId).length,
    noteMoyenneTitulairesD1: moyenne(titulairesD1),
    noteMax: Math.max(...joueurs.map((j) => j.note)),
    joueurs90: joueurs.filter((j) => j.note >= 89.5).length,
    joueurs85: joueurs.filter((j) => j.note >= 84.5).length,
    blessuresParTitulaire: moyenne(joueurs.filter((j) => j.stats.titularisations >= 20).map((j) => j.stats.blessures)),
    dureeMoyenneBlessure: blessures ? (etat.stats.joursBlessure - p.jours) / blessures : 0,
    retraites: etat.stats.retraites - p.retraites,
    jeunes: etat.stats.jeunes - p.jeunes,
    transferts: etat.stats.transferts - p.transferts,
    prets: etat.stats.prets - p.prets,
    signaturesLibres: etat.stats.libres - p.libres,
    tailleEffectifMin: Math.min(...tailles),
    tailleEffectifMax: Math.max(...tailles),
    soldeMedianD1: soldes[Math.floor(soldes.length / 2)],
    soldeMin: soldes[0],
    soldeMax: soldes[soldes.length - 1],
    champions,
    butsParMatch: matchs.length ? moyenne(matchs.map((m) => m.score![0] + m.score![1])) : 0,
  };
}

export function instantane(etat: EtatJeu) {
  const s = etat.stats;
  return { blessures: s.blessures, jours: s.joursBlessure, retraites: s.retraites, jeunes: s.jeunes, transferts: s.transferts, prets: s.prets, libres: s.libres };
}

// ───────────────────────── Entraîneurs ─────────────────────────

export interface IndicateursEntraineurs {
  saison: number;
  /** coachs de l'ordinateur libres */
  libres: number;
  /** clubs de l'ordinateur sans entraîneur */
  vacants: number;
  /** durée moyenne (jours) des vacances pourvues depuis le relevé précédent */
  dureeVacance: number;
  changements: number;
  licenciements: number;
  retraites: number;
  reconversions: number;
  inventes: number;
  adjoints: number;
  refus: number;
  /** part des coachs en poste issus d'anciens joueurs */
  partAnciensJoueurs: number;
  /** coachs de l'ordinateur en poste ou libres */
  population: number;
  competenceMoyenneD1: number;
  competence85: number;
  reputation85: number;
  reputationMax: number;
  /** coachs ayant pris deux postes dans la saison écoulée */
  doubleChangement: number;
  actualites: number;
  pantheon: number;
  /** taille JSON de etat.entraineurs (octets) */
  taille: number;
  /** invariant : clubs à la fois humains et dotés d'un coach de l'ordinateur */
  conflitsHumain: number;
}

type StatsE = NonNullable<EtatJeu['stats']['entraineurs']>;

export function instantaneEntraineurs(etat: EtatJeu): StatsE {
  return { ...(etat.stats.entraineurs ?? { changements: 0, licenciements: 0, retraites: 0, nouveaux: 0, refus: 0, joursVacance: 0, pourvus: 0, reconversions: 0, adjoints: 0, inventes: 0, actualites: 0 }) };
}

/** Indicateurs du marché des entraîneurs (à relever le 1er juillet, comme `indicateurs`). */
export function indicateursEntraineurs(etat: EtatJeu, avant: StatsE): IndicateursEntraineurs {
  const tous = Object.values(etat.entraineurs ?? {});
  const ia = tous.filter((e) => !e.manager && e.statut !== 'retraite');
  const enPoste = ia.filter((e) => e.statut === 'poste');
  const s = instantaneEntraineurs(etat);
  const d = (k: keyof StatsE) => s[k] - avant[k];
  const d1 = enPoste.filter((e) => e.club && etat.clubs[e.club]?.ligue && CHAMPIONNATS[etat.clubs[e.club].ligue!].division === 1);
  // relevé le 30 juin : la saison écoulée est encore etat.saison
  const ecoulee = etat.saison;
  return {
    saison: etat.saison,
    libres: ia.length - enPoste.length,
    vacants: Object.values(etat.clubs).filter((c) => !c.manager && !c.entraineur).length,
    dureeVacance: d('pourvus') ? d('joursVacance') / d('pourvus') : 0,
    changements: d('changements'),
    licenciements: d('licenciements'),
    retraites: d('retraites'),
    reconversions: d('reconversions'),
    inventes: d('inventes'),
    adjoints: d('adjoints'),
    refus: d('refus'),
    partAnciensJoueurs: enPoste.length ? enPoste.filter((e) => e.origine === 'ancien-joueur').length / enPoste.length : 0,
    population: ia.length,
    competenceMoyenneD1: moyenne(d1.map((e) => e.competence)),
    competence85: ia.filter((e) => e.competence >= 85).length,
    reputation85: ia.filter((e) => e.reputation >= 85).length,
    reputationMax: Math.max(0, ...tous.map((e) => e.reputation)),
    doubleChangement: tous.filter((e) => !e.manager && e.periodes.filter((p) => p.debut > 0 && saisonDe(p.debut) === ecoulee).length >= 2).length,
    actualites: d('actualites'),
    pantheon: etat.pantheon?.length ?? 0,
    taille: JSON.stringify(etat.entraineurs ?? {}).length,
    conflitsHumain: Object.values(etat.clubs).filter((c) => c.manager && c.entraineur).length,
  };
}

export function ligneEntraineurs(i: IndicateursEntraineurs): string {
  return `${i.saison} entraîneurs : libres ${i.libres} | vacants ${i.vacants} (vacance moy. ${i.dureeVacance.toFixed(0)} j) | changements ${i.changements} | licenciements ${i.licenciements} | retraites ${i.retraites} | reconversions ${i.reconversions} | inventés ${i.inventes} | adjoints ${i.adjoints} | refus ${i.refus} | anciens joueurs ${(i.partAnciensJoueurs * 100).toFixed(0)} % | population ${i.population} | compétence D1 ${i.competenceMoyenneD1.toFixed(1)} | comp ≥ 85 ${i.competence85} | rép ≥ 85 ${i.reputation85} (max ${i.reputationMax.toFixed(0)}) | doubles ${i.doubleChangement} | actus ${i.actualites} | Panthéon ${i.pantheon} | ${(i.taille / 1024).toFixed(0)} ko`;
}
