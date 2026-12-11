import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { avancerJour, creerPartie } from '../src/index';
import { accepterEmploi, genererOffresEmploi, licencier, poidsOffreEmploi } from '../src/club/board';
import { marcheEntraineurs } from '../src/entraineurs/marche';

const base = readFileSync('data/base-2025-26.json', 'utf8');

/** Offres reçues par l'entraîneur du PSG (très apprécié, ou renvoyé) sur 400 tirages indépendants. */
function offres(reussites: number, renvoye = false) {
  const e = creerPartie(JSON.parse(base), { mode: 'solo', managers: [{ id: 'moi', nom: 'Moi', club: 'paris-saint-germain' }] });
  const man = e.managers.moi;
  man.confiance = 100;
  man.historique = Array.from({ length: reussites }, (_, i) => ({ saison: 2025 + i, club: man.club!, comp: 'L1', rang: 1, objectif: '', atteint: true }));
  if (renvoye) { e.clubs[man.club!].manager = null; man.club = null; man.reputation -= 8; }
  const recues: number[] = [];
  for (let i = 0; i < 400; i++) {
    e.jour += 31;
    genererOffresEmploi(e, renvoye);
    for (const o of e.offresEmploi) recues.push(e.clubs[o.club].reputation);
    e.offresEmploi = [];
  }
  return recues;
}

describe("offres d'emploi", () => {
  it('première saison : rares et jamais d’un grand club', () => {
    const r = offres(0);
    expect(r.length).toBeLessThan(40);
    expect(Math.max(0, ...r)).toBeLessThanOrEqual(60);
    expect(Math.min(...r)).toBeLessThan(35);
  });

  it('renvoyé tôt : des offres jusqu’aux petits clubs, sans géant', () => {
    const r = offres(0, true);
    expect(r.length).toBeGreaterThan(100);
    expect(Math.min(...r)).toBeLessThan(35);
    expect(Math.max(...r)).toBeLessThanOrEqual(60);
  });

  it('après plusieurs saisons réussies, les grands clubs appellent', () => {
    expect(Math.max(...offres(4))).toBeGreaterThan(85);
  });
});

describe("offres d'emploi et entraîneurs de l'ordinateur", () => {
  const partie = () => creerPartie(JSON.parse(base), { mode: 'solo', managers: [{ id: 'moi', nom: 'Moi', club: 'paris-saint-germain' }] });

  it('les clubs vacants ou au coach fragile appellent plus souvent', () => {
    const e = partie();
    const man = e.managers.moi;
    const club = Object.values(e.clubs).find((c) => !c.manager && c.ligue === 'L1')!;
    const coach = e.entraineurs![club.entraineur!];
    coach.poste!.confiance = 80; coach.reputation = 99;
    expect(poidsOffreEmploi(e, man, club)).toBe(0.5);
    coach.reputation = man.reputation - 1;
    expect(poidsOffreEmploi(e, man, club)).toBe(2);
    coach.poste!.confiance = 30;
    expect(poidsOffreEmploi(e, man, club)).toBe(3);
    club.entraineur = null;
    expect(poidsOffreEmploi(e, man, club)).toBe(4);
  });

  it('le humain accepte : le coach de l’ordinateur devient libre ; son ancien club, vacant, est pourvu', () => {
    const e = partie();
    const man = e.managers.moi;
    const club = Object.values(e.clubs).find((c) => !c.manager && c.ligue === 'L1' && c.entraineur)!;
    const coach = e.entraineurs![club.entraineur!];
    accepterEmploi(e, man, club.id);
    expect(club.manager).toBe('moi');
    expect(club.entraineur).toBeNull();
    expect(coach.statut).toBe('libre');
    expect(coach.periodes[coach.periodes.length - 1].motifFin).toBe('remplace-humain');
    const h = e.entraineurs![man.entraineur!];
    expect(h.periodes.map((p) => [p.club, p.fin === null, p.motifFin])).toEqual([['paris-saint-germain', false, 'depart'], [club.id, true, undefined]]);
    const psg = e.clubs['paris-saint-germain'];
    expect(psg.manager).toBeNull();
    expect(psg.vacantDepuis).toBe(e.jour);
    marcheEntraineurs(e, 'hebdo');
    expect(psg.entraineur).toBeTruthy();
    for (const c of Object.values(e.clubs)) expect(!!(c.manager && c.entraineur)).toBe(false);
  });

  it('le humain est licencié : le club est vacant puis pourvu', () => {
    const e = partie();
    const man = e.managers.moi;
    licencier(e, man, 'Test.');
    const psg = e.clubs['paris-saint-germain'];
    expect(psg.entraineur).toBeNull();
    expect(psg.vacantDepuis).toBe(e.jour);
    const h = e.entraineurs![man.entraineur!];
    expect(h.periodes[0].motifFin).toBe('licencie');
    expect(h.statut).toBe('libre');
    for (let i = 0; i < 28; i++) avancerJour(e);
    expect(psg.entraineur).toBeTruthy();
    expect(psg.manager).toBeNull();
  });
});
