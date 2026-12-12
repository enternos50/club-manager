/**
 * Lot 2 des entraîneurs : influence sur la force en match, décisions tactiques en direct, progression des joueurs.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { compoAuto, lignesDesTitulaires } from '../src/club/compo';
import { bonusEntraineur, facteurProgression } from '../src/entraineurs/influence';
import {
  deciderCoach, forceDuOnze, pointsAttendus, probaErreur, type CoachMatch, type ContexteCoach, type DecisionCoach, type MemoireCoach,
} from '../src/entraineurs/tactique';
import { avancerJour } from '../src/jeu';
import { progressionHebdo } from '../src/joueurs/evolution';
import { simulerMatch, type OptionsMatch } from '../src/match/simulation';
import { rng } from '../src/rng';
import type { ClubId, EtatJeu, Formation, JoueurId, Match } from '../src/types';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const OM = 'olympique-de-marseille';
let base: EtatJeu;
beforeAll(() => { base = nouvellePartie(); });

// ───────────────────────── Décisions à un point donné ─────────────────────────

const memoire = (): MemoireCoach => ({ perception: 0, rotation: 3, presse: false, exclusVus: 0 });

/** Contexte d'une décision du PSG (4-4-2, onze automatique), face à un adversaire de même force. */
function contexte(etat: EtatJeu, opts: { minute: number; ecart: number; exclu?: boolean; energie?: Record<JoueurId, number> }): ContexteCoach {
  const club = etat.clubs[PSG];
  const formation: Formation = '4-4-2';
  for (const id of club.effectif) Object.assign(etat.joueurs[id], { energie: 95, forme: 0, moral: 50, blessure: null, suspension: 0 });
  const { titulaires, remplacants } = compoAuto(etat, club, formation);
  // fatigue arrivée après le choix du onze (le joueur a commencé le match)
  for (const [id, en] of Object.entries(opts.energie ?? {})) etat.joueurs[id].energie = en;
  const lf = lignesDesTitulaires(formation);
  const lignes = Object.fromEntries(titulaires.map((id, i) => [id, lf[i]]));
  // un défenseur expulsé
  const surLeTerrain = opts.exclu ? titulaires.filter((_, i) => i !== 1) : titulaires;
  const exclus = opts.exclu ? 1 : 0;
  const ordre = surLeTerrain;
  const force = exclus
    ? forceDuOnze(etat, ordre, formation, 'equilibre', 0, 0)
    : forceDuOnze(etat, ordre, formation, 'equilibre', 0, 0);
  const forceReelle = exclus ? { att: force.att - 5, def: force.def - 6, moyenne: force.moyenne } : force;
  return {
    minute: opts.minute, fin: 90, ecart: opts.ecart, elimination: false, neutre: false, domicile: true, importance: false,
    equipe: {
      club: PSG, formation, style: 'equilibre', surLeTerrain, lignes, banc: remplacants, entree: Object.fromEntries(titulaires.map((id) => [id, 0])),
      changements: 0, exclus, bonus: 0, force: forceReelle,
    },
    adverse: { att: force.att + 2, def: force.def + 2, moyenne: force.moyenne },
  };
}

/** Décisions sur 40 tirages, pour un coach donné. */
function decisions(etat: EtatJeu, opts: Parameters<typeof contexte>[1], coach: CoachMatch, n = 40): (DecisionCoach | null)[] {
  return Array.from({ length: n }, (_, i) => deciderCoach(etat, contexte(etat, opts), coach, memoire(), rng('test', 'decision', opts.minute, opts.ecart, i)));
}

const BON: CoachMatch = { competence: 92, style: 'equilibre' };
const entreAttaquant = (etat: EtatJeu, d: DecisionCoach | null) => !!d?.remplacements.some((rp) => rp.motif === 'tactique' && etat.joueurs[rp.entre].ligne === 'A');
const offensive = (etat: EtatJeu, d: DecisionCoach | null) => d?.style === 'offensif' || entreAttaquant(etat, d) || d?.formation === '4-3-3' || d?.formation === '3-5-2';
const prudente = (_etat: EtatJeu, d: DecisionCoach | null) => d?.style === 'defensif' || d?.formation === '4-5-1' || d?.formation === '5-3-2';

describe('décisions du coach en match', () => {
  it('mené à la 76e : il attaque (style offensif, attaquant en plus) ; mène 1-0 : il ferme le jeu', () => {
    const etat = cloner(base);
    const mene = decisions(etat, { minute: 76, ecart: -1 }, BON);
    expect(mene.filter((d) => offensive(etat, d)).length).toBeGreaterThanOrEqual(36);
    expect(mene.filter((d) => entreAttaquant(etat, d)).length).toBeGreaterThanOrEqual(20);
    expect(mene.some((d) => prudente(etat, d))).toBe(false);
    const devant = decisions(etat, { minute: 76, ecart: 1 }, BON);
    expect(devant.filter((d) => prudente(etat, d)).length).toBeGreaterThanOrEqual(36);
    expect(devant.some((d) => offensive(etat, d))).toBe(false);
  });

  it('mène 2-0 à la 84e : il ne prend aucun risque et fait tourner', () => {
    const etat = cloner(base);
    const ds = decisions(etat, { minute: 84, ecart: 2 }, BON);
    expect(ds.some((d) => offensive(etat, d))).toBe(false);
    // la rotation prévue (3 changements) est faite
    expect(ds.filter((d) => d?.remplacements.some((rp) => rp.motif === 'fatigue')).length).toBeGreaterThanOrEqual(36);
  });

  it('un attaquant épuisé est remplacé poste pour poste dès la 58e', () => {
    const etat = cloner(base);
    const { titulaires } = compoAuto(etat, etat.clubs[PSG], '4-4-2');
    const attaquant = titulaires[10];
    const ds = decisions(etat, { minute: 58, ecart: 0, energie: { [attaquant]: 25 } }, BON);
    for (const d of ds) {
      const rp = d?.remplacements.find((x) => x.sort === attaquant);
      expect(rp, 'attaquant épuisé remplacé').toBeTruthy();
      expect(rp!.motif).toBe('fatigue');
      expect(etat.joueurs[rp!.entre].ligne).toBe('A');
    }
    // sans fatigue, personne ne sort à la 58e pour cette raison
    const frais = decisions(etat, { minute: 58, ecart: 0 }, BON);
    expect(frais.every((d) => !d?.remplacements.some((x) => x.sort === attaquant && x.motif === 'fatigue'))).toBe(true);
  });

  it('après un rouge : réorganisation à dix, avec un gardien et toutes les lignes occupées', () => {
    const etat = cloner(base);
    const ds = decisions(etat, { minute: 30, ecart: 0, exclu: true }, BON, 20);
    for (const d of ds) {
      expect(d?.titulaires, 'le coach réorganise').toBeTruthy();
      const onze = d!.titulaires!;
      expect(onze.length).toBe(10);
      const lf = lignesDesTitulaires(d!.formation);
      for (const l of ['G', 'D', 'M', 'A']) expect(onze.some((_, i) => lf[i] === l), l).toBe(true);
    }
  });

  it('toute consigne dit précisément ce qui change (jamais vide ni générique)', () => {
    const etat = cloner(base);
    const cas: Parameters<typeof contexte>[1][] = [
      { minute: 46, ecart: 0 }, { minute: 58, ecart: -1 }, { minute: 68, ecart: -2 }, { minute: 76, ecart: -1 }, { minute: 76, ecart: 1 },
      { minute: 84, ecart: -2 }, { minute: 84, ecart: 2 }, { minute: 30, ecart: 0, exclu: true }, { minute: 70, ecart: 1, exclu: true }, { minute: 80, ecart: -1, exclu: true },
    ];
    let vues = 0;
    for (const coach of [BON, { competence: 35, style: 'offensif' } as CoachMatch, { competence: 55, style: 'defensif' } as CoachMatch]) {
      for (const c of cas) {
        for (const d of decisions(etat, c, coach, 30)) {
          if (!d?.titulaires) continue; // simple rotation : pas de consigne
          vues++;
          expect(d.texte.length, JSON.stringify(c)).toBeGreaterThan(8);
          expect(d.texte).not.toMatch(/organise|quelque chose|change son équipe/i);
          // formation, style, remplacement ou poste : toujours cité
          expect(d.texte, d.texte).toMatch(/passe en|joue l'attaque|revient à l'équilibre|ferme le jeu|remplace|se replace|passe (en|au|dans)|changent de poste/i);
        }
      }
    }
    expect(vues).toBeGreaterThan(200);
  });

  it('la même minute, des scores différents donnent des décisions différentes', () => {
    const etat = cloner(base);
    const styles = (ecart: number) => decisions(etat, { minute: 76, ecart }, BON).map((d) => d?.style ?? 'equilibre');
    const mene = styles(-1), devant = styles(1);
    expect(mene.filter((s) => s === 'offensif').length).toBeGreaterThan(devant.filter((s) => s === 'offensif').length + 20);
    expect(devant.filter((s) => s === 'defensif').length).toBeGreaterThan(mene.filter((s) => s === 'defensif').length + 20);
  });

  it('points attendus : un nul vaut 1,5 quand il faut un vainqueur, et attaquer rapporte quand on est mené', () => {
    expect(pointsAttendus(0, 0.01, 0.01, 1, true)).toBeCloseTo(1.5, 1);
    expect(pointsAttendus(0, 0.01, 0.01, 1, false)).toBeCloseTo(1, 1);
    expect(pointsAttendus(-1, 1.6, 1.6, 20, false)).toBeGreaterThan(pointsAttendus(-1, 1.4, 1.4, 20, false));
    expect(pointsAttendus(1, 1.4, 1.4, 20, false)).toBeGreaterThan(pointsAttendus(1, 1.6, 1.6, 20, false));
  });

  it("un bon coach réagit plus vite et choisit mieux qu'un mauvais (mené à la 68e)", () => {
    const etat = cloner(base);
    const faible: CoachMatch = { competence: 30, style: 'equilibre' };
    const bons = decisions(etat, { minute: 68, ecart: -1 }, BON, 100);
    const mauvais = decisions(etat, { minute: 68, ecart: -1 }, faible, 100);
    const reagit = (ds: (DecisionCoach | null)[]) => ds.filter((d) => offensive(etat, d)).length;
    expect(reagit(bons)).toBeGreaterThan(reagit(mauvais) + 15);
    // les erreurs sont proportionnées : jamais un repli quand on est mené
    expect(mauvais.filter((d) => d?.style === 'defensif').length).toBeLessThanOrEqual(10);
  });
});

// ───────────────────────── Matchs complets ─────────────────────────

/** Deux clubs de laboratoire (tous les joueurs à la même note), avec des coachs de compétence donnée (null : vacant). */
function laboratoire(noteA: number, noteB: number, compA: number | null, compB: number | null) {
  const etat = cloner(base);
  for (const [c, comp] of [[PSG, compA], [OM, compB]] as const) {
    const club = etat.clubs[c];
    if (comp === null) club.entraineur = null;
    else Object.assign(etat.entraineurs![club.entraineur!], { competence: comp, style: 'equilibre' });
  }
  let n = 0;
  return (dom: ClubId, ext: ClubId, options: OptionsMatch = {}, extra: Partial<Match> = {}): Match => {
    for (const [c, note] of [[PSG, noteA], [OM, noteB]] as const) {
      const club = etat.clubs[c];
      club.tactique.formation = '4-4-2'; club.tactique.style = 'equilibre';
      for (const id of club.effectif) Object.assign(etat.joueurs[id], { note, energie: 92, forme: 0, moral: 50, blessure: null, suspension: 0, historiqueBlessures: [] });
    }
    n++;
    const m: Match = {
      id: `coach-${n}`, comp: 'LABO', tour: 'test', jour: etat.jour, dom, ext, neutre: false, joue: false, score: null, prolongation: false,
      tab: null, aller: null, elimination: false, evenements: [], compos: null, notes: null, cotes: null, ...extra,
    };
    etat.matchs[m.id] = m;
    simulerMatch(etat, m, options);
    delete etat.matchs[m.id];
    return m;
  };
}

/** Points par match de PSG (A) et de l'OM (B), domicile et extérieur alternés. */
function serie(noteA: number, noteB: number, compA: number | null, compB: number | null, n: number, options: OptionsMatch = {}) {
  const jouer = laboratoire(noteA, noteB, compA, compB);
  let a = 0, b = 0, vA = 0;
  for (let i = 0; i < n; i++) {
    const domA = i % 2 === 0;
    const m = jouer(domA ? PSG : OM, domA ? OM : PSG, options);
    const [sa, sb] = domA ? m.score! : [m.score![1], m.score![0]];
    if (sa > sb) { a += 3; vA++; } else if (sa === sb) { a++; b++; } else b += 3;
  }
  return { a: a / n, b: b / n, victoiresA: vA / n };
}

describe('influence du coach sur les résultats', () => {
  it('le niveau des joueurs reste décisif : 85 avec un mauvais coach bat largement 70 avec un très bon', () => {
    const s = serie(85, 70, 30, 95, 600);
    expect(s.victoiresA).toBeGreaterThanOrEqual(0.58);
    expect(s.a).toBeGreaterThan(s.b + 1.1);
    const inverse = serie(85, 70, 95, 30, 600);
    // le bon coach ajoute quelque chose, sans tout changer
    expect(inverse.victoiresA).toBeGreaterThan(s.victoiresA);
    expect(inverse.victoiresA - s.victoiresA).toBeLessThan(0.2);
  });

  it('entre équipes égales, le meilleur coach a un avantage modeste', () => {
    const s = serie(75, 75, 90, 35, 600);
    expect(s.a - s.b).toBeGreaterThan(0.15);
    expect(s.a - s.b).toBeLessThan(0.6);
  });

  it('les décisions comptent : avec elles, le bon coach creuse l\'écart (mêmes tirages de match)', () => {
    const avec = serie(75, 75, 90, 35, 1500);
    const sans = serie(75, 75, 90, 35, 1500, { decisions: false });
    expect(avec.a - avec.b).toBeGreaterThan(sans.a - sans.b + 0.04);
  });

  it('erreurs : fréquentes chez un coach faible, absentes chez un très bon', () => {
    expect(probaErreur(95)).toBe(0);
    const compter = (comp: number) => {
      const jouer = laboratoire(75, 75, comp, comp);
      const journal: NonNullable<OptionsMatch['journal']> = [];
      for (let i = 0; i < 100; i++) jouer(PSG, OM, { journal });
      return journal.reduce((s, d) => s + d.erreurs.length, 0);
    };
    expect(compter(30)).toBeGreaterThanOrEqual(10);
    expect(compter(95)).toBeLessThanOrEqual(2);
  });
});

describe('remplacements et déterminisme', () => {
  it('cinq changements au plus, jamais deux fois le même joueur, entrants pris sur le banc ; un club vacant garde les changements automatiques', () => {
    const etat = nouvellePartie({ graine: 'coach-remplacements' });
    // un club de L1 joue ses matchs sans entraîneur (poste vacant le temps du match)
    const vacant = Object.values(etat.clubs).find((c) => c.ligue === 'L1' && c.entraineur)!;
    const journal: NonNullable<OptionsMatch['journal']> = [];
    let matchs = 0, decisionsVacant = 0, rempVacant = 0, matchsVacants = 0;
    for (let i = 0; i < 60; i++) {
      for (const m of Object.values(etat.matchs).filter((x) => x.jour === etat.jour && !x.joue)) {
        const coachVacant = vacant.entraineur;
        vacant.entraineur = null;
        const sansCoach = [m.dom, m.ext].filter((c) => !etat.clubs[c].manager && !etat.clubs[c].entraineur);
        const local: NonNullable<OptionsMatch['journal']> = [];
        simulerMatch(etat, m, { journal: local });
        vacant.entraineur = coachVacant;
        journal.push(...local);
        matchs++;
        for (const club of [m.dom, m.ext]) {
          const remp = m.evenements.filter((e) => e.type === 'remplacement' && e.club === club);
          expect(remp.length).toBeLessThanOrEqual(5);
          const sortis = remp.map((e) => e.remplace!), entres = remp.map((e) => e.joueur!);
          expect(new Set(sortis).size).toBe(sortis.length);
          expect(new Set(entres).size).toBe(entres.length);
          const onze = (m.dom === club ? m.compos!.dom : m.compos!.ext);
          for (const e of remp) {
            expect(etat.joueurs[e.joueur!].clubId).toBe(club);
            // l'entrant n'était pas sur le terrain au coup d'envoi, le sortant y était (ou est entré avant)
            expect(remp.filter((x) => x.joueur === e.remplace && x.minute > e.minute).length).toBe(0);
          }
          expect(onze.length).toBeLessThanOrEqual(16);
          if (sansCoach.includes(club)) { matchsVacants++; rempVacant += remp.length; decisionsVacant += local.filter((d) => d.club === club).length; }
        }
        // la suite normale de la journée (classements, fatigue) n'est pas utile ici : on marque le match joué
      }
      avancerJour(etat);
    }
    expect(matchs).toBeGreaterThan(100);
    expect(journal.length).toBeGreaterThan(100);
    expect(matchsVacants).toBeGreaterThan(0);
    expect(decisionsVacant).toBe(0);
    expect(rempVacant).toBeGreaterThan(0);
  });

  it('même match, mêmes décisions ; le rejeu avec une intervention humaine ne change rien avant elle', () => {
    const avant = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'Test', club: PSG }] });
    const m0 = Object.values(avant.matchs).filter((m) => !m.joue && (m.dom === PSG || m.ext === PSG)).sort((a, b) => a.jour - b.jour)[0];
    while (avant.jour < m0.jour) avancerJour(avant);
    const adverse = m0.dom === PSG ? m0.ext : m0.dom;
    expect(avant.clubs[adverse].entraineur).toBeTruthy();
    const jouer = (intervention: boolean) => {
      const etat = cloner(avant);
      const m = etat.matchs[m0.id];
      if (intervention) {
        const t = etat.clubs[PSG].tactique;
        m.interventions = [{ minute: 60, club: PSG, formation: t.formation, style: 'offensif', titulaires: [...t.titulaires] }];
      }
      const journal: NonNullable<OptionsMatch['journal']> = [];
      simulerMatch(etat, m, { journal });
      return { m, journal };
    };
    const a = jouer(false), b = jouer(false), c = jouer(true);
    expect(JSON.stringify(a.m.evenements)).toBe(JSON.stringify(b.m.evenements));
    expect(JSON.stringify(a.journal)).toBe(JSON.stringify(b.journal));
    expect(JSON.stringify(a.m.consignes)).toBe(JSON.stringify(b.m.consignes));
    // avant la 60e : mêmes événements et mêmes décisions du coach adverse
    const avant60 = (x: typeof a) => JSON.stringify(x.m.evenements.filter((e) => e.minute < 60));
    expect(avant60(c)).toBe(avant60(a));
    const decisionsAvant = (x: typeof a) => JSON.stringify(x.journal.filter((d) => d.minute < 60));
    expect(decisionsAvant(c)).toBe(decisionsAvant(a));
    // match du humain : les consignes du coach adverse sont gardées pour l'affichage
    expect(a.journal.every((d) => d.club === adverse)).toBe(true);
  });

  it("le club humain n'a ni bonus ni décision automatique ; ses changements auto restent ceux de l'adjoint", () => {
    const etat = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'Test', club: PSG }] });
    expect(bonusEntraineur(etat, PSG)).toBe(0);
    expect(facteurProgression(etat, PSG)).toBe(1);
    const vacant = Object.values(etat.clubs).find((c) => !c.manager && c.entraineur)!;
    expect(bonusEntraineur(etat, vacant.id)).not.toBe(0);
    vacant.entraineur = null;
    expect(bonusEntraineur(etat, vacant.id)).toBe(-2);
  });
});

describe('progression des joueurs', () => {
  it('un bon coach fait progresser plus vite (club de l\'ordinateur), le club humain ne change pas', () => {
    const gains = (competence: number, humain: boolean) => {
      const etat = cloner(base);
      const club = etat.clubs[OM];
      if (humain) club.manager = 'm1';
      Object.assign(etat.entraineurs![club.entraineur!], { competence, formateur: false });
      if (humain) club.entraineur = null;
      const ids = club.effectif.filter((id) => etat.joueurs[id].age <= 24);
      const avant = ids.map((id) => etat.joueurs[id].note);
      for (let s = 0; s < 52; s++) { progressionHebdo(etat); etat.jour += 7; }
      return ids.reduce((t, id, i) => t + etat.joueurs[id].note - avant[i], 0);
    };
    const fort = gains(95, false), faible = gains(30, false);
    expect(fort / faible).toBeGreaterThan(1.05);
    expect(fort / faible).toBeLessThan(1.2);
    // club humain : aucun effet de la fiche d'entraîneur
    expect(gains(95, true)).toBeCloseTo(gains(30, true), 9);
  });
});
