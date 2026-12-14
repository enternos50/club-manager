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
  // moteur seul : pas d'entraîneur de part et d'autre (même malus des deux côtés, il s'annule ; changements automatiques)
  A.entraineur = null; B.entraineur = null;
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

  it('un avant-centre seul en pointe, bien meilleur que ses partenaires, ne marque pas plus de ~35 % des buts dans le jeu', () => {
    const { etat, A, B } = laboratoire(72, 72);
    A.tactique.formation = '4-5-1';
    const buts: Record<string, number> = {};
    let total = 0;
    for (let i = 0; i < 300; i++) {
      for (const c of [A, B]) for (const id of c.effectif) Object.assign(etat.joueurs[id], { note: 72, energie: 100, forme: 0, moral: 50, blessure: null, historiqueBlessures: [], suspension: 0 });
      for (const id of A.effectif) if (etat.joueurs[id].ligne === 'A') etat.joueurs[id].note = 92;
      const m: Match = {
        id: `avant-centre-${i}`, comp: 'LABO', tour: 'test', jour: etat.jour, dom: A.id, ext: B.id, neutre: false, joue: false,
        score: null, prolongation: false, tab: null, aller: null, elimination: false, evenements: [], compos: null, notes: null, cotes: null,
      };
      etat.matchs[m.id] = m;
      simulerMatch(etat, m);
      for (const e of m.evenements) if (e.type === 'but' && !e.penalty && e.club === A.id && e.joueur) { buts[e.joueur] = (buts[e.joueur] ?? 0) + 1; total++; }
    }
    const meilleur = Math.max(...Object.values(buts));
    expect(total).toBeGreaterThan(200);
    // sans plafond : 46 %
    expect(meilleur / total).toBeLessThan(0.39);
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

describe('interventions en direct', () => {
  it('ne changent rien avant leur minute, et peuvent changer la suite', () => {
    const base = cloner(etatBase);
    const club = base.clubs['paris-saint-germain'];
    const m0: Match = {
      id: 'direct-1', comp: 'LABO', tour: 'test', jour: base.jour, dom: club.id, ext: 'olympique-de-marseille', neutre: false, joue: false,
      score: null, prolongation: false, tab: null, aller: null, elimination: false, evenements: [], compos: null, notes: null, cotes: null,
    };
    const a = cloner(base);
    a.matchs[m0.id] = cloner(m0);
    simulerMatch(a, a.matchs[m0.id]);
    const ref = a.matchs[m0.id];

    // à la 46e : passage en 5-3-2 défensif, deux remplaçants entrent
    const presents = ref.compos!.dom.slice(0, 11);
    const banc = a.clubs[club.id].tactique.remplacants.filter((id) => !ref.compos!.dom.slice(0, 11).includes(id));
    const titulaires = [...presents.slice(0, 9), banc[0], banc[1]];
    let differents = 0;
    for (const minute of [20, 46, 52]) {
      const b = cloner(base);
      b.matchs[m0.id] = { ...cloner(m0), interventions: [{ minute, club: club.id, formation: '5-3-2', style: 'defensif', titulaires }] };
      simulerMatch(b, b.matchs[m0.id]);
      const m = b.matchs[m0.id];
      const avant = (x: Match) => x.evenements.filter((e) => e.minute < minute && e.type !== 'remplacement');
      expect(avant(m)).toEqual(avant(ref));
      expect(m.evenements.filter((e) => e.type === 'remplacement' && e.minute === minute && e.club === club.id).length).toBeGreaterThan(0);
      if (JSON.stringify(m.evenements) !== JSON.stringify(ref.evenements)) differents++;
    }
    expect(differents).toBeGreaterThan(0);
  });
});
