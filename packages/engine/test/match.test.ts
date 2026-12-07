import { beforeAll, describe, expect, it } from 'vitest';
import { compoAuto, forceEquipe, type Force } from '../src/club/compo';
import { cotes, lambdas, simulerMatch } from '../src/match/simulation';
import { avancerJour } from '../src/jeu';
import { FORMATIONS, MATCH, STYLES } from '../src/reglages';
import type { EtatJeu, Ligne, Match } from '../src/types';
import { cloner, moyenne, nouvellePartie } from './aide';

let etatBase: EtatJeu;
beforeAll(() => { etatBase = nouvellePartie(); });

const F = (att: number, def: number): Force => ({ att, def, moyenne: (att + def) / 2 });

/** Deux clubs « de laboratoire » : tous les joueurs à la même note, sans fatigue ni forme. */
function laboratoire(noteA: number, noteB: number) {
  const etat = cloner(etatBase);
  const A = etat.clubs['paris-saint-germain'], B = etat.clubs['olympique-de-marseille'];
  for (const [club, note] of [[A, noteA], [B, noteB]] as const) {
    club.tactique.formation = '4-4-2'; club.tactique.style = 'equilibre';
  }
  const reinitialiser = () => {
    for (const [club, note] of [[A, noteA], [B, noteB]] as const) {
      for (const id of club.effectif) {
        const j = etat.joueurs[id];
        Object.assign(j, { note, energie: 100, forme: 0, moral: 50, blessure: null, historiqueBlessures: [] });
      }
    }
  };
  let n = 0;
  const jouer = (opts: Partial<Match> = {}): Match => {
    reinitialiser();
    n++;
    const m: Match = {
      id: `labo-${n}`, comp: 'LABO', tour: 'test', jour: etat.jour, dom: A.id, ext: B.id, neutre: false, joue: false,
      score: null, prolongation: false, tab: null, aller: null, elimination: false, evenements: [], compos: null, notes: null, cotes: null,
      ...opts,
    };
    etat.matchs[m.id] = m;
    simulerMatch(etat, m);
    return m;
  };
  return { etat, A, B, jouer };
}

describe('lambdas et cotes', () => {
  it('à forces égales, le club à domicile a un lambda plus élevé', () => {
    const [ld, le] = lambdas(F(75, 75), F(75, 75), false);
    expect(ld).toBeCloseTo(MATCH.baseDomicile, 6);
    expect(le).toBeCloseTo(MATCH.baseExterieur, 6);
    expect(ld).toBeGreaterThan(le);
    const [nd, ne] = lambdas(F(75, 75), F(75, 75), true);
    expect(nd).toBeCloseTo(ne, 9);
  });

  it('meilleure attaque → plus de buts ; meilleure défense adverse → moins de buts', () => {
    const [l1] = lambdas(F(80, 75), F(75, 75), false);
    const [l0] = lambdas(F(75, 75), F(75, 75), false);
    const [l2] = lambdas(F(75, 75), F(75, 82), false);
    expect(l1).toBeGreaterThan(l0);
    expect(l2).toBeLessThan(l0);
    // forme exponentielle : l'écart d'attaque multiplie le lambda
    expect(l1 / l0).toBeCloseTo(Math.exp(5 / MATCH.diviseur), 6);
  });

  it('lambdas bornés', () => {
    const [a, b] = lambdas(F(99, 99), F(20, 20), false);
    expect(a).toBeLessThanOrEqual(MATCH.lambdaMax);
    expect(b).toBeGreaterThanOrEqual(MATCH.lambdaMin);
  });

  it('cotes : somme = 1 et cohérentes', () => {
    for (const [a, b] of [[1.5, 1.15], [0.3, 3], [2.5, 0.4], [1.3, 1.3]]) {
      const c = cotes(a, b);
      expect(c[0] + c[1] + c[2]).toBeCloseTo(1, 9);
      for (const p of c) expect(p).toBeGreaterThan(0);
    }
    const [v, , d] = cotes(1.3, 1.3);
    expect(v).toBeCloseTo(d, 9);
    expect(cotes(2, 1)[0]).toBeGreaterThan(cotes(2, 1)[2]);
  });
});

describe('effets tactiques', () => {
  it('le style offensif augmente l\'attaque et baisse la défense', () => {
    const etat = cloner(etatBase);
    const club = etat.clubs['paris-saint-germain'];
    const { titulaires } = compoAuto(etat, club, '4-4-2');
    const eq = forceEquipe(etat, titulaires, '4-4-2', 'equilibre');
    const off = forceEquipe(etat, titulaires, '4-4-2', 'offensif');
    const def = forceEquipe(etat, titulaires, '4-4-2', 'defensif');
    expect(off.att - eq.att).toBeCloseTo(STYLES.offensif.att, 9);
    expect(off.att).toBeGreaterThan(eq.att);
    expect(off.def).toBeLessThan(eq.def);
    expect(def.def).toBeGreaterThan(eq.def);
    expect(def.att).toBeLessThan(eq.att);
  });

  it('les formations offensives/défensives modifient att/def dans le bon sens (joueurs identiques)', () => {
    const { etat, A } = laboratoire(75, 75);
    for (const id of A.effectif) Object.assign(etat.joueurs[id], { note: 75, energie: 100, forme: 0, moral: 50 });
    const f = (formation: keyof typeof FORMATIONS) => forceEquipe(etat, compoAuto(etat, A, formation).titulaires, formation, 'equilibre');
    const base = f('4-4-2');
    expect(f('4-3-3').att).toBeGreaterThan(base.att);
    expect(f('4-3-3').def).toBeLessThan(base.def);
    expect(f('5-3-2').def).toBeGreaterThan(base.def);
    expect(f('5-3-2').att).toBeLessThan(base.att);
  });

  it('un joueur manquant ou hors poste affaiblit l\'équipe', () => {
    const etat = cloner(etatBase);
    const club = etat.clubs['paris-saint-germain'];
    const { titulaires } = compoAuto(etat, club, '4-4-2');
    const complet = forceEquipe(etat, titulaires, '4-4-2', 'equilibre');
    const sansGardien = forceEquipe(etat, titulaires.slice(1), '4-4-2', 'equilibre');
    expect(sansGardien.def).toBeLessThan(complet.def);
  });
});

describe('simulation de matchs', () => {
  it('équipes égales : buts à domicile ≈ baseDomicile, à l\'extérieur ≈ baseExterieur', () => {
    const { jouer } = laboratoire(75, 75);
    const dom: number[] = [], ext: number[] = [];
    let v = 0, d = 0;
    for (let i = 0; i < 1500; i++) {
      const m = jouer();
      dom.push(m.score![0]); ext.push(m.score![1]);
      if (m.score![0] > m.score![1]) v++; else if (m.score![0] < m.score![1]) d++;
    }
    expect(moyenne(dom)).toBeGreaterThan(MATCH.baseDomicile - 0.12);
    expect(moyenne(dom)).toBeLessThan(MATCH.baseDomicile + 0.12);
    expect(moyenne(ext)).toBeGreaterThan(MATCH.baseExterieur - 0.12);
    expect(moyenne(ext)).toBeLessThan(MATCH.baseExterieur + 0.12);
    expect(v).toBeGreaterThan(d);
  });

  it('l\'équipe la plus forte gagne plus souvent (terrain neutre)', () => {
    const { jouer } = laboratoire(80, 70);
    let v = 0, d = 0;
    for (let i = 0; i < 400; i++) {
      const m = jouer({ neutre: true });
      if (m.score![0] > m.score![1]) v++; else if (m.score![0] < m.score![1]) d++;
    }
    expect(v).toBeGreaterThan(d * 1.5);
  });

  it('les buteurs sont surtout des attaquants, puis des milieux, puis des défenseurs', () => {
    const { etat, jouer } = laboratoire(75, 75);
    const buts: Record<Ligne, number> = { G: 0, D: 0, M: 0, A: 0 };
    for (let i = 0; i < 600; i++) {
      const m = jouer();
      for (const e of m.evenements) if (e.type === 'but' && e.joueur) buts[etat.joueurs[e.joueur].ligne]++;
    }
    expect(buts.A).toBeGreaterThan(buts.M);
    expect(buts.M).toBeGreaterThan(buts.D);
    expect(buts.D).toBeGreaterThan(buts.G);
  });

  it('un match à élimination a toujours un vainqueur (prolongation, tirs au but)', () => {
    const { jouer } = laboratoire(75, 75);
    let prolongations = 0, tab = 0;
    for (let i = 0; i < 300; i++) {
      const m = jouer({ elimination: true, neutre: true });
      expect(m.joue).toBe(true);
      if (m.tab) {
        tab++;
        expect(m.prolongation).toBe(true);
        expect(m.score![0]).toBe(m.score![1]);
        expect(m.tab[0]).not.toBe(m.tab[1]);
      } else {
        expect(m.score![0]).not.toBe(m.score![1]);
      }
      if (m.prolongation) prolongations++;
    }
    expect(prolongations).toBeGreaterThan(0);
    expect(tab).toBeGreaterThan(0);
  });

  it('match retour : le cumul aller-retour décide de la prolongation', () => {
    const { A, B, jouer } = laboratoire(75, 75);
    for (let i = 0; i < 60; i++) {
      const aller = jouer({ dom: B.id, ext: A.id });
      const retour = jouer({ aller: aller.id, elimination: true });
      const cumulA = aller.score![1] + retour.score![0], cumulB = aller.score![0] + retour.score![1];
      if (retour.tab) expect(cumulA).toBe(cumulB);
      else expect(cumulA).not.toBe(cumulB);
      if (retour.tab) expect(retour.prolongation).toBe(true);
    }
  });

  it('match non éliminatoire : pas de prolongation, nuls possibles', () => {
    const { jouer } = laboratoire(75, 75);
    let nuls = 0;
    for (let i = 0; i < 200; i++) {
      const m = jouer();
      expect(m.prolongation).toBe(false);
      expect(m.tab).toBeNull();
      if (m.score![0] === m.score![1]) nuls++;
    }
    expect(nuls).toBeGreaterThan(20);
  });

  it('simulation déterministe : même match, même résultat', () => {
    const a = laboratoire(75, 72).jouer();
    const b = laboratoire(75, 72).jouer();
    expect(a.score).toEqual(b.score);
    expect(a.evenements).toEqual(b.evenements);
  });
});

describe('remplacements', () => {
  it("un joueur n'est jamais remplacé deux fois et n'entre qu'une fois", () => {
    const etat = cloner(etatBase);
    while (etat.jour < 60) avancerJour(etat);
    const matchs = Object.values(etat.matchs).filter((m) => m.joue);
    expect(matchs.length).toBeGreaterThan(100);
    for (const m of matchs) {
      const sortants = m.evenements.filter((ev) => ev.type === 'remplacement').map((ev) => ev.remplace);
      const entrants = m.evenements.filter((ev) => ev.type === 'remplacement').map((ev) => ev.joueur);
      expect(new Set(sortants).size).toBe(sortants.length);
      expect(new Set(entrants).size).toBe(entrants.length);
      expect(sortants.filter((id) => entrants.includes(id))).toEqual([]);
    }
  });
});
