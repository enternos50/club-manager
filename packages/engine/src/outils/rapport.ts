/**
 * Indicateurs d'équilibre d'une partie (utilisés par la simulation longue et ses tests).
 */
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
