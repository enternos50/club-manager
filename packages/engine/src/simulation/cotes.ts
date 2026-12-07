/**
 * Probabilités de titre estimées par simulation de nombreuses saisons (matchs seulement,
 * sans mercato) : affichées au moment de choisir son club.
 */
import { compoAuto, forceEquipe } from '../club/compo';
import { clubsDuChampionnat } from '../competitions/creation';
import { rondes } from '../competitions/calendrier';
import { lambdas } from '../match/simulation';
import { rng } from '../rng';
import type { ClubId, EtatJeu } from '../types';

export interface CoteClub { club: ClubId; titre: number; top4: number; relegation: number; rangMoyen: number }

export function cotesChampionnat(etat: EtatJeu, ligue: string, n = 400): CoteClub[] {
  const clubs = clubsDuChampionnat(etat, ligue);
  const forces = Object.fromEntries(clubs.map((id) => {
    const club = etat.clubs[id];
    const { titulaires } = compoAuto(etat, club);
    return [id, forceEquipe(etat, titulaires, club.tactique.formation, 'equilibre')];
  }));
  const r = rng(etat.graine, 'cotes', ligue, etat.saison);
  const calendrier = rondes(clubs, r).flat();
  const lam = calendrier.map(([d, e]) => lambdas(forces[d], forces[e], false));
  const res: Record<ClubId, CoteClub> = Object.fromEntries(clubs.map((c) => [c, { club: c, titre: 0, top4: 0, relegation: 0, rangMoyen: 0 }]));
  const descentes = ligue === 'L1' || ligue === 'BL' ? 2 : 3;
  for (let s = 0; s < n; s++) {
    const pts: Record<ClubId, number> = Object.fromEntries(clubs.map((c) => [c, 0]));
    const diff: Record<ClubId, number> = Object.fromEntries(clubs.map((c) => [c, 0]));
    calendrier.forEach(([d, e], i) => {
      const a = r.poisson(lam[i][0]), b = r.poisson(lam[i][1]);
      if (a > b) pts[d] += 3; else if (a < b) pts[e] += 3; else { pts[d]++; pts[e]++; }
      diff[d] += a - b; diff[e] += b - a;
    });
    const tri = [...clubs].sort((x, y) => pts[y] - pts[x] || diff[y] - diff[x] || r.suivant() - 0.5);
    tri.forEach((c, i) => {
      res[c].rangMoyen += (i + 1) / n;
      if (i === 0) res[c].titre += 1 / n;
      if (i < 4) res[c].top4 += 1 / n;
      if (i >= tri.length - descentes) res[c].relegation += 1 / n;
    });
  }
  return Object.values(res).sort((a, b) => a.rangMoyen - b.rangMoyen);
}
