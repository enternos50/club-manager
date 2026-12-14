/**
 * Match en 2D (packages/web/src/match2d/scenario.ts) : la mise en scène respecte le moteur et reste crédible.
 * Le scénario n'utilise pas le DOM : on le teste ici, avec les matchs du moteur.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { simulerMatch } from '../src/match/simulation';
import type { EtatJeu, Match } from '../src/types';
import { BALLE, creerScenario, DT, onzeA, statsEquipes, type Scenario } from '../../web/src/match2d/scenario';
import { cloner, nouvellePartie } from './aide';

let matchs: { m: Match; s: Scenario }[] = [];

beforeAll(() => {
  const etat: EtatJeu = cloner(nouvellePartie());
  const l1 = Object.values(etat.clubs).filter((c) => c.ligue === 'L1').map((c) => c.id);
  for (let i = 0; i < 30; i++) {
    const a = l1[i % l1.length], b = l1[(i * 7 + 3) % l1.length];
    if (a === b) continue;
    for (const c of [a, b]) for (const id of etat.clubs[c].effectif) Object.assign(etat.joueurs[id], { energie: 100, blessure: null, suspension: 0 });
    const m: Match = {
      id: `m2d-test-${i}`, comp: 'LABO', tour: 'test', jour: etat.jour, dom: a, ext: b, neutre: false, joue: false, score: null,
      prolongation: false, tab: null, aller: null, elimination: false, evenements: [], compos: null, notes: null, cotes: null,
    };
    etat.matchs[m.id] = m;
    simulerMatch(etat, m);
    matchs.push({ m, s: creerScenario(etat, m) });
  }
});

describe('match 2D', () => {
  it('score et cartons identiques au moteur ; statistiques comptées sur les actions jouées', () => {
    for (const { m, s } of matchs) {
      expect([0, 1].map((e) => s.buts.filter((b) => b.equipe === e).length)).toEqual(m.score);
      const st = statsEquipes(s);
      const cartons = (club: string, type: string) => m.evenements.filter((e) => e.club === club && e.type === type).length;
      expect(st.jaunes).toEqual([cartons(m.dom, 'jaune'), cartons(m.ext, 'jaune')]);
      expect(st.rouges).toEqual([cartons(m.dom, 'rouge'), cartons(m.ext, 'rouge')]);
      expect(st.penalties).toEqual([cartons(m.dom, 'penalty'), cartons(m.ext, 'penalty')]);
      expect(st.tirs[0]).toBe(s.tirs.filter((x) => x.equipe === 0).length + Math.max(0, m.score![0] - s.tirs.filter((x) => x.equipe === 0 && x.kind === 'but').length));
      for (const e of [0, 1]) expect(st.cadres[e]).toBeGreaterThanOrEqual(m.score![e]);
      expect(st.possession[0] + st.possession[1]).toBe(100);
    }
  });

  it('les tirs ne sont pas presque tous cadrés', () => {
    let tirs = 0, cadres = 0;
    for (const { s } of matchs) { const st = statsEquipes(s); tirs += st.tirs[0] + st.tirs[1]; cadres += st.cadres[0] + st.cadres[1]; }
    expect(cadres / tirs).toBeGreaterThan(0.3);
    expect(cadres / tirs).toBeLessThan(0.55);
  });

  it('chaque faute donne un coup franc ; une faute dangereuse précède chaque carton (hors contestation)', () => {
    let fautes = 0, dangereuses = 0, cartons = 0, contestations = 0;
    for (const { s } of matchs) {
      const cf = s.annonces.filter((a) => a.texte.startsWith('COUP FRANC'));
      const f = s.annonces.filter((a) => a.texte.startsWith('FAUTE'));
      expect(cf.length).toBe(f.length);
      fautes += f.length;
      dangereuses += f.filter((a) => /^FAUTE (DANGEREUSE|GRAVE)/.test(a.texte)).length;
      cartons += s.cartons.length;
      contestations += s.annonces.filter((a) => a.texte.includes('(contestation)')).length;
    }
    // environ 15 fautes par match, dont 1 sur 5 sanctionnée
    expect(fautes / matchs.length).toBeGreaterThan(11);
    expect(dangereuses / fautes).toBeLessThan(0.3);
    expect(dangereuses + contestations).toBeGreaterThan(0.85 * cartons);
  });

  it('coups francs et penalties : bandeau jusqu\'à la frappe et ralenti', () => {
    let vus = 0;
    for (const { s } of matchs) {
      // (sauf faute sifflée juste avant la fin d'une période : le bandeau est coupé, la reprise est un engagement)
      for (const a of s.annonces.filter((x) => (x.texte.startsWith('COUP FRANC') || x.texte.startsWith('PENALTY ·')) && !(x.fin !== undefined && s.periodes.some((p) => p.fin === x.fin || x.fin! < x.t + 0.1)))) {
        vus++;
        expect(s.ralentis.some(([d, f]) => d <= a.t && f > a.t + 2)).toBe(true);
      }
    }
    expect(vus).toBeGreaterThan(100);
  });

  it('les buts ne viennent pas de loin et l\'action ne traverse pas la défense en slalom', () => {
    let buts = 0, dribbles = 0;
    for (const { m, s } of matchs) {
      const equipe = (id: string) => (m.compos!.dom.includes(id) ? 0 : 1);
      for (const x of s.tirs) if (x.kind === 'but') expect(x.d).toBeLessThan(26);
      for (const g of s.buts) {
        if (g.penalty) continue;
        const k = Math.round(g.t / DT);
        let q = k; while (q > 0 && s.etat[q] !== BALLE.TIR) q--;
        let q1 = q; while (q1 > 0 && (s.poss[q1 - 1] === g.equipe || s.etat[q1 - 1] === BALLE.ARRET) && q - q1 < 300) q1--;
        buts++;
        dribbles += s.stats.filter((st) => st.type === 'dribOk' && st.t >= q1 * DT && st.t <= q * DT && equipe(st.id) === g.equipe).length;
      }
    }
    expect(buts).toBeGreaterThan(40);
    // avant : plus de 4 défenseurs battus d'office par but
    expect(dribbles / buts).toBeLessThan(1.6);
  });

  it('une passe ratée d\'un joueur libre (aucun adversaire à 6 m) ne sort pas du terrain', () => {
    let sorties = 0;
    for (const { m, s } of matchs) {
      for (const an of s.annonces.filter((a) => /^(TOUCHE|SORTIE DE BUT|CORNER)/.test(a.texte))) {
        const tx = s.textes.filter((x) => x.t < an.t - 1e-6).pop();
        if (!tx?.texte.startsWith('Passe de')) continue;
        const k = Math.round(tx.t / DT);
        const pid = s.porteur[Math.max(0, k - 1)];
        if (pid < 0) continue;
        const e: 0 | 1 = m.compos!.dom.includes(s.ids[pid]) ? 0 : 1;
        const { ids, d, orig } = onzeA(s, e === 0 ? 1 : 0, k * DT);
        const dp = Math.min(...ids.map((_, j) => (d.lignes[orig[j]] === 'G' ? 99 : Math.hypot(s.pos[e === 0 ? 1 : 0][k * 22 + j * 2] - s.bx[k], s.pos[e === 0 ? 1 : 0][k * 22 + j * 2 + 1] - s.by[k]))));
        if (dp > 6) sorties++;
      }
    }
    expect(sorties).toBe(0);
  });
});
