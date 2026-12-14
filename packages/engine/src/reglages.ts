/**
 * Toutes les constantes d'équilibrage au même endroit.
 * Elles sont réglées à partir du rapport de simulation longue (npm run sim).
 */
import type { Club, Difficulte, EtatJeu, Formation, Ligne, NiveauBlessures, Style } from './types';

export const MATCH = {
  baseDomicile: 1.5,
  baseExterieur: 1.15,
  baseNeutre: 1.32,
  /** 45 dans le cahier des charges ; 32 donne des écarts plus réalistes (PSG ≈ 75 % de titres en L1). */
  diviseur: 32,
  lambdaMin: 0.15,
  lambdaMax: 5,
  /** pénalité de note quand un joueur joue hors de sa ligne */
  horsPoste: { voisin: 5, autre: 15, gardien: 25 },
  partPasse: 0.7,
  poidsButeur: { G: 0, D: 0.6, M: 2.5, A: 6 } as Record<Ligne, number>,
  /** part maximale des buts de l'équipe (dans le jeu) pour un seul joueur : ~35 %, comme les meilleurs avant-centres réels */
  partMaxButeur: 0.35,
  poidsPasseur: { G: 0.05, D: 1.5, M: 4, A: 3 } as Record<Ligne, number>,
  reussiteTab: 0.76,
  /** perte de force (points de note) par joueur exclu non remplacé */
  malusExclu: { att: 5, def: 6 },
  /**
   * Durée moyenne d'un match, temps additionnel compris : les taux par minute (buts, occasions, cartons,
   * penalties, blessures) sont calibrés sur un match entier, pas sur 90 minutes.
   */
  minutesMoyennes: 101,
};

/**
 * Temps additionnel, comme dans le football actuel : une base, plus le temps perdu par les arrêts de jeu
 * de la période (en minutes). Périodes : 1re et 2de mi-temps, puis les deux prolongations.
 */
export const TEMPS_ADDITIONNEL = {
  base: [2.2, 3, 0.6, 0.8],
  min: [1, 3, 0, 1],
  max: [8, 13, 3, 4],
  parBut: 0.7,
  parChangement: 0.35,
  parBlessure: 1.5,
  parCarton: 0.3,
  parRouge: 0.6,
  parPenalty: 1.2,
};

/** Discipline : probabilités moyennes par match (les deux équipes), calibrées sur le football réel. */
export const DISCIPLINE = {
  /** jaunes par match, penalties exclus */
  jaunesParMatch: 2.3,
  /** rouges directs par match */
  rougesDirectsParMatch: 0.05,
  penaltiesParMatch: 0.25,
  /** probabilité qu'un penalty soit marqué (à TIR et gardien moyens) */
  conversionPenalty: 0.76,
  /** après un penalty : le fautif prend jaune / rouge direct */
  jauneSurPenalty: 0.25,
  rougeSurPenalty: 0.05,
  /** jaunes cumulés pour un match de suspension (compteur remis à zéro au 1er janvier et en début de saison) */
  jaunesPourSuspension: 5,
  poidsLigneJaune: { G: 0.1, D: 1.25, M: 1.2, A: 0.7 } as Record<Ligne, number>,
  facteurStyle: { offensif: 1.12, equilibre: 1, defensif: 0.95 } as Record<Style, number>,
};

export const FORMATIONS: Record<Formation, { D: number; M: number; A: number; att: number; def: number }> = {
  '4-4-2': { D: 4, M: 4, A: 2, att: 0, def: 0 },
  '4-3-3': { D: 4, M: 3, A: 3, att: 2, def: -1 },
  '3-5-2': { D: 3, M: 5, A: 2, att: 1, def: -1 },
  '5-3-2': { D: 5, M: 3, A: 2, att: -2, def: 2 },
  '4-5-1': { D: 4, M: 5, A: 1, att: -1, def: 1 },
};

export const STYLES: Record<Style, { att: number; def: number; fatigue: number }> = {
  offensif: { att: 3, def: -3, fatigue: 2 },
  equilibre: { att: 0, def: 0, fatigue: 0 },
  defensif: { att: -3, def: 3, fatigue: -1 },
};

export const ENERGIE = {
  perteMatch: 22, // pour 90 minutes
  recuperationJour: 4.5,
  bonusRepos: 2,
  malusIntensif: -1,
  seuilPenalite: 70,
  penaliteParPoint: 0.2,
};

export const BLESSURES: Record<NiveauBlessures, {
  /** probabilité par joueur et par match complet (avant facteurs) */
  parMatch: number;
  /** probabilité par joueur et par jour d'entraînement */
  parJour: number;
}> = {
  rares: { parMatch: 0.0085, parJour: 0.00007 },
  realistes: { parMatch: 0.0155, parJour: 0.00013 },
  regulieres: { parMatch: 0.0235, parJour: 0.0002 },
};

export const PROGRESSION = {
  /** vitesse de rapprochement du plafond par an, selon l'âge */
  k(age: number): number {
    if (age <= 19) return 0.3;
    if (age <= 21) return 0.25;
    if (age <= 23) return 0.2;
    if (age <= 25) return 0.15;
    if (age <= 29) return 0.06;
    return 0;
  },
  /** déclin annuel moyen selon l'âge (gardiens : décalage de 3 ans) */
  declin(age: number, ligne: Ligne): number {
    const a = ligne === 'G' ? age - 3 : age;
    if (a < 30) return 0;
    if (a === 30) return 0.5;
    if (a === 31) return 1;
    if (a === 32) return 1.5;
    if (a === 33) return 2.5;
    if (a === 34) return 3.5;
    return 4.5;
  },
  noteMax: 95,
  plafondMax: 95,
};

/** Écart moyen plafond - note à la création, selon l'âge. */
export function ecartPotentielMoyen(age: number): number {
  const table: Record<number, number> = { 15: 22, 16: 20, 17: 18, 18: 16, 19: 13, 20: 10, 21: 8, 22: 6, 23: 4, 24: 2.5, 25: 1.5, 26: 0.8, 27: 0.4, 28: 0.2 };
  return table[age] ?? (age < 15 ? 22 : 0);
}

/** Facteur salarial et économique par championnat. */
export const ECONOMIE: Record<string, { salaire: number; tvBase: number; tvRang: number; billet: number; prime: number }> = {
  PL: { salaire: 1.6, tvBase: 95e6, tvRang: 2.5e6, billet: 55, prime: 1.5 },
  LIGA: { salaire: 1.1, tvBase: 45e6, tvRang: 2.0e6, billet: 45, prime: 1.1 },
  SA: { salaire: 1.0, tvBase: 40e6, tvRang: 1.8e6, billet: 35, prime: 1.0 },
  BL: { salaire: 1.05, tvBase: 40e6, tvRang: 2.0e6, billet: 35, prime: 1.05 },
  L1: { salaire: 0.85, tvBase: 22e6, tvRang: 1.5e6, billet: 30, prime: 0.8 },
  CH: { salaire: 0.45, tvBase: 8e6, tvRang: 0.3e6, billet: 28, prime: 0.4 },
  LIGA2: { salaire: 0.25, tvBase: 5e6, tvRang: 0.2e6, billet: 18, prime: 0.25 },
  SB: { salaire: 0.25, tvBase: 5e6, tvRang: 0.2e6, billet: 18, prime: 0.25 },
  BL2: { salaire: 0.3, tvBase: 8e6, tvRang: 0.3e6, billet: 22, prime: 0.3 },
  L2: { salaire: 0.2, tvBase: 4e6, tvRang: 0.2e6, billet: 15, prime: 0.2 },
  INV: { salaire: 0.4, tvBase: 10e6, tvRang: 0, billet: 20, prime: 0.35 },
};

export const PRIMES_EUROPE: Record<'LDC' | 'LE' | 'LC', { participation: number; victoire: number; nul: number; tours: Record<string, number>; vainqueur: number }> = {
  LDC: { participation: 18.6e6, victoire: 2.1e6, nul: 0.7e6, tours: { barrages: 1e6, huitiemes: 11e6, quarts: 12.5e6, demies: 15e6, finale: 18.5e6 }, vainqueur: 6.5e6 },
  LE: { participation: 4.3e6, victoire: 0.45e6, nul: 0.15e6, tours: { barrages: 0.3e6, huitiemes: 1.75e6, quarts: 3e6, demies: 4.5e6, finale: 7e6 }, vainqueur: 6e6 },
  LC: { participation: 3.2e6, victoire: 0.4e6, nul: 0.13e6, tours: { barrages: 0.2e6, huitiemes: 0.8e6, quarts: 1.3e6, demies: 2.5e6, finale: 4e6 }, vainqueur: 3e6 },
};

/** Garde-fous du mercato des managers humains. */
export const MERCATO_GARDES = {
  effectifMax: 34,
  /** option d'achat minimale, en part de la valeur (jeunes de 23 ans et moins : ils prennent de la valeur) */
  option: 0.9,
  optionJeune: 1.25,
  /** joueur libre : prime attendue à partir de cette note, plus élevée pour les stars */
  noteRenom: 75,
  noteStar: 80,
  primeRenom: 0.1,
  primeStar: 0.2,
  /** à partir de cet âge, la prime ne descend pas sous un an de salaire */
  ageVeteran: 32,
};

export const EFFECTIF = { min: 20, max: 30, cibleIA: 25, minParLigne: { G: 2, D: 6, M: 5, A: 4 } as Record<Ligne, number> };

/**
 * Mode de difficulté : il ne touche que les clubs des managers humains (l'ordinateur ne change pas).
 * « moyen » est neutre : exactement le comportement d'origine, sans tirage supplémentaire.
 */
export interface CoefsDifficulte {
  /** argent de départ et primes de classement du club humain */
  argent: number;
  /** prix demandé par un club de l'ordinateur au manager humain qui achète */
  prix: number;
  /** salaire demandé par les joueurs au club humain (signature et prolongation) */
  salaire: number;
  /** seuil d'acceptation des clubs vendeurs (part du prix demandé) */
  seuilClub: number;
  /** ce que les clubs de l'ordinateur acceptent de payer quand l'humain vend */
  plafondAcheteur: number;
  /** patience des interlocuteurs en négociation */
  patience: number;
  /** décalage de l'objectif de saison (-1 : un cran plus facile, +1 : un cran plus dur) */
  objectif: number;
  /** multiplicateur des pertes de confiance de la direction (les gains ne changent pas) */
  pertesConfiance: number;
}

export const DIFFICULTE: Record<Difficulte, CoefsDifficulte> = {
  debutant: { argent: 1.5, prix: 0.85, salaire: 0.9, seuilClub: 0.95, plafondAcheteur: 1.08, patience: 5, objectif: -1, pertesConfiance: 0.6 },
  moyen: { argent: 1, prix: 1, salaire: 1, seuilClub: 1, plafondAcheteur: 1, patience: 4, objectif: 0, pertesConfiance: 1 },
  difficile: { argent: 0.7, prix: 1.15, salaire: 1.1, seuilClub: 1.05, plafondAcheteur: 0.93, patience: 3, objectif: 1, pertesConfiance: 1.4 },
};

/** Coefficients de la partie (absent = « moyen », pour les anciennes sauvegardes). */
export function difficulte(etat: EtatJeu): CoefsDifficulte {
  return DIFFICULTE[etat.config.difficulte ?? 'moyen'] ?? DIFFICULTE.moyen;
}

/** Coefficients pour un club : neutres pour les clubs de l'ordinateur. */
export function difficulteClub(etat: EtatJeu, club: Club | null | undefined): CoefsDifficulte {
  return club?.manager ? difficulte(etat) : DIFFICULTE.moyen;
}

/** Applique un multiplicateur à une perte de confiance (valeur négative) ; les gains sont inchangés. */
export function perteConfiance(etat: EtatJeu, delta: number): number {
  return delta < 0 ? delta * difficulte(etat).pertesConfiance : delta;
}
