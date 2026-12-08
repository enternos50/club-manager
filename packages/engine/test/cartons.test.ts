import { beforeAll, describe, expect, it } from 'vitest';
import { compoAuto, forceEquipe, validerCompo } from '../src/club/compo';
import { lambdas, simulerMatch } from '../src/match/simulation';
import { DISCIPLINE } from '../src/reglages';
import { disponible } from '../src/util';
import type { EtatJeu, EvenementMatch, Match } from '../src/types';
import { cloner, nouvellePartie } from './aide';

let etatBase: EtatJeu;
beforeAll(() => { etatBase = nouvellePartie(); });

/** Série de matchs PSG - OM sur un même état (les joueurs gardent leurs suspensions d'un match à l'autre). */
function serie(etat: EtatJeu, n: number, debut = 0, appel?: (m: Match, i: number) => void): Match[] {
  const A = etat.clubs['paris-saint-germain'], B = etat.clubs['olympique-de-marseille'];
  const res: Match[] = [];
  for (let i = debut; i < debut + n; i++) {
    for (const c of [A, B]) for (const id of c.effectif) Object.assign(etat.joueurs[id], { energie: 100, forme: 0, moral: 50, blessure: null, historiqueBlessures: [] });
    const m: Match = {
      id: `cartons-${i}`, comp: 'LABO', tour: 'test', jour: etat.jour, dom: A.id, ext: B.id, neutre: false, joue: false,
      score: null, prolongation: false, tab: null, aller: null, elimination: false, evenements: [], compos: null, notes: null, cotes: null,
    };
    etat.matchs[m.id] = m;
    simulerMatch(etat, m);
    appel?.(m, i);
    res.push(m);
  }
  return res;
}

const compter = (ms: Match[], t: EvenementMatch['type']) => ms.reduce((s, m) => s + m.evenements.filter((e) => e.type === t).length, 0);

describe('cartons et penalties : fréquences', () => {
  it('~3,7 jaunes, ~0,15-0,2 rouge, ~0,27 penalty par match, ~76 % de réussite', () => {
    const etat = cloner(etatBase);
    // sans suspensions qui perturbent les compos : on remet les compteurs à zéro
    const ms = serie(etat, 300, 0, () => { for (const j of Object.values(etat.joueurs)) j.suspension = 0; });
    const n = ms.length;
    const jaunes = compter(ms, 'jaune') / n, rouges = compter(ms, 'rouge') / n, penalties = compter(ms, 'penalty') / n;
    const reussis = ms.reduce((s, m) => s + m.evenements.filter((e) => e.type === 'penalty' && e.reussi).length, 0);
    const conversion = reussis / compter(ms, 'penalty');
    expect(jaunes).toBeGreaterThan(3.0); expect(jaunes).toBeLessThan(4.6);
    expect(rouges).toBeGreaterThan(0.08); expect(rouges).toBeLessThan(0.3);
    expect(penalties).toBeGreaterThan(0.2); expect(penalties).toBeLessThan(0.38);
    expect(conversion).toBeGreaterThan(0.66); expect(conversion).toBeLessThan(0.86);
  });

  it('un penalty marqué produit aussi un événement « but » ; le score compte tous les buts', () => {
    const etat = cloner(etatBase);
    const ms = serie(etat, 150, 1000, () => { for (const j of Object.values(etat.joueurs)) j.suspension = 0; });
    let vus = 0;
    for (const m of ms) {
      const buts = [m.evenements.filter((e) => e.type === 'but' && e.club === m.dom).length, m.evenements.filter((e) => e.type === 'but' && e.club === m.ext).length];
      expect(buts).toEqual(m.score);
      for (const e of m.evenements.filter((x) => x.type === 'penalty' && x.reussi)) {
        vus++;
        expect(m.evenements.some((b) => b.type === 'but' && b.penalty && b.minute === e.minute && b.joueur === e.joueur && b.club === e.club)).toBe(true);
      }
      for (const e of m.evenements.filter((x) => x.type === 'but' && x.penalty)) expect(e.passeur).toBeUndefined();
    }
    expect(vus).toBeGreaterThan(10);
  });

  it('un second jaune est précédé d\'un jaune et donne un rouge', () => {
    const etat = cloner(etatBase);
    const ms = serie(etat, 300, 2000, () => { for (const j of Object.values(etat.joueurs)) j.suspension = 0; });
    let secondes = 0;
    for (const m of ms) {
      for (const e of m.evenements.filter((x) => x.type === 'rouge' && x.secondeJaune)) {
        secondes++;
        expect(m.evenements.filter((x) => x.type === 'jaune' && x.joueur === e.joueur).length).toBe(2);
      }
    }
    expect(secondes).toBeGreaterThan(0);
  });
});

describe('infériorité numérique', () => {
  it('la force d\'une équipe à dix baisse et l\'adversaire gagne en attaque', () => {
    const etat = cloner(etatBase);
    const club = etat.clubs['paris-saint-germain'], adv = etat.clubs['olympique-de-marseille'];
    const { titulaires } = compoAuto(etat, club);
    const f = club.tactique.formation, style = club.tactique.style;
    const complet = forceEquipe(etat, titulaires, f, style);
    const lignes = titulaires.map((id) => etat.joueurs[id].ligne);
    const dix = forceEquipe(etat, titulaires.slice(0, 10), f, style, lignes.slice(0, 10), 1);
    expect(dix.att).toBeLessThan(complet.att - 3);
    expect(dix.def).toBeLessThan(complet.def - 3);
    const fa = forceEquipe(etat, compoAuto(etat, adv).titulaires, adv.tactique.formation, adv.tactique.style);
    const [, lAvant] = lambdas(complet, fa, false);
    const [, lApres] = lambdas(dix, fa, false);
    expect(lApres).toBeGreaterThan(lAvant);
  });

  it('une équipe à dix encaisse plus qu\'avant son expulsion (mesuré avec beaucoup d\'expulsions)', () => {
    const etat = cloner(etatBase);
    const sauve = DISCIPLINE.rougesDirectsParMatch;
    DISCIPLINE.rougesDirectsParMatch = 1.4;
    try {
      let butsContreApres = 0, minutesApres = 0, butsContreAvant = 0, minutesAvant = 0;
      let butsPourApres = 0, butsPourAvant = 0;
      const ms = serie(etat, 500, 3000, () => { for (const j of Object.values(etat.joueurs)) j.suspension = 0; });
      for (const m of ms) {
        const rouges = m.evenements.filter((e) => e.type === 'rouge');
        // on ne garde que les matchs avec un seul expulsé : mesure propre
        if (rouges.length !== 1) continue;
        const r = rouges[0];
        const adv = r.club === m.dom ? m.ext : m.dom;
        for (const e of m.evenements.filter((x) => x.type === 'but')) {
          if (e.club === adv) { if (e.minute >= r.minute) butsContreApres++; else butsContreAvant++; }
          else if (e.minute >= r.minute) butsPourApres++; else butsPourAvant++;
        }
        minutesApres += 90 - r.minute; minutesAvant += r.minute;
      }
      const tauxContre = (butsContreApres / minutesApres) / (butsContreAvant / minutesAvant);
      const tauxPour = (butsPourApres / minutesApres) / (butsPourAvant / minutesAvant);
      expect(minutesApres).toBeGreaterThan(3000);
      expect(tauxContre).toBeGreaterThan(1.1);
      expect(tauxPour).toBeLessThan(tauxContre);
    } finally { DISCIPLINE.rougesDirectsParMatch = sauve; }
  });
});

describe('suspensions', () => {
  it('un joueur suspendu est indisponible, absent des compos, puis revient après son match de suspension', () => {
    const etat = cloner(etatBase);
    const club = etat.clubs['paris-saint-germain'];
    const star = etat.joueurs[compoAuto(etat, club).titulaires[5]];
    expect(disponible(star, etat.jour)).toBe(true);
    star.suspension = 2;
    expect(disponible(star, etat.jour)).toBe(false);
    expect(compoAuto(etat, club).titulaires).not.toContain(star.id);
    club.tactique.auto = false;
    club.tactique.titulaires = compoAuto(etatBase, club).titulaires;
    validerCompo(etat, club);
    expect(club.tactique.titulaires).not.toContain(star.id);

    const ms = serie(etat, 2, 4000, (m, i) => {
      // les autres joueurs peuvent être sanctionnés pendant la série : on ne contrôle que notre joueur
      expect(m.compos!.dom).not.toContain(star.id);
      if (i === 4000) expect(star.suspension).toBe(1);
    });
    expect(ms.length).toBe(2);
    expect(star.suspension).toBe(0);
    expect(disponible(star, etat.jour)).toBe(true);
  });

  it('un rouge entraîne au moins un match de suspension, 5 jaunes aussi, et les suspendus ne jouent pas', () => {
    const etat = cloner(etatBase);
    const suspendusAvant = new Set<string>();
    let rouges = 0, bans = 0;
    serie(etat, 100, 5000, (m) => {
      for (const id of [...m.compos!.dom, ...m.compos!.ext]) expect(suspendusAvant.has(id)).toBe(false);
      suspendusAvant.clear();
      for (const e of m.evenements) if (e.type === 'rouge') { rouges++; expect(etat.joueurs[e.joueur!].suspension).toBeGreaterThanOrEqual(1); }
      for (const j of Object.values(etat.joueurs)) {
        expect(j.cumulJaunes ?? 0).toBeLessThan(DISCIPLINE.jaunesPourSuspension);
        if (j.suspension && j.suspension > 0) { suspendusAvant.add(j.id); if (!m.evenements.some((e) => e.type === 'rouge' && e.joueur === j.id)) bans++; }
      }
    });
    expect(rouges).toBeGreaterThan(5);
    expect(bans).toBeGreaterThan(0);
  });

  it('au cinquième jaune, le joueur est suspendu un match', () => {
    const etat = cloner(etatBase);
    const club = etat.clubs['paris-saint-germain'];
    for (const id of club.effectif) etat.joueurs[id].cumulJaunes = 4;
    let ban = false;
    serie(etat, 30, 6000, (m) => {
      if (m.evenements.some((e) => e.type === 'jaune' && e.club === club.id)) ban = true;
    });
    expect(ban).toBe(true);
    expect(club.effectif.some((id) => (etat.joueurs[id].stats.jaunes ?? 0) > 0)).toBe(true);
  });
});

describe('déterminisme et interventions', () => {
  it('le même match donne les mêmes cartons et penalties', () => {
    const a = cloner(etatBase), b = cloner(etatBase);
    const ma = serie(a, 40, 7000), mb = serie(b, 40, 7000);
    expect(JSON.stringify(ma.map((m) => m.evenements))).toBe(JSON.stringify(mb.map((m) => m.evenements)));
  });

  it('ce qui précède une intervention reste identique, cartons compris', () => {
    for (let i = 0; i < 25; i++) {
      const a = cloner(etatBase);
      const ref = serie(a, 1, 8000 + i)[0];
      const b = cloner(etatBase);
      const club = b.clubs['paris-saint-germain'];
      b.matchs[`cartons-${8000 + i}`] = undefined as never;
      const compo = ref.compos!.dom.slice(0, 11).filter((id) => !ref.evenements.some((e) => e.type === 'rouge' && e.joueur === id && e.minute < 60));
      const intervention = { minute: 60, club: club.id, formation: club.tactique.formation, style: 'defensif' as const, titulaires: compo };
      const m: Match = { ...cloner(ref), joue: false, score: null, evenements: [], compos: null, notes: null, cotes: null, interventions: [intervention] };
      b.matchs[m.id] = m;
      simulerMatch(b, m);
      const avant = (x: Match) => x.evenements.filter((e) => e.minute < 60 && e.type !== 'remplacement');
      expect(avant(m)).toEqual(avant(ref));
    }
  });
});
