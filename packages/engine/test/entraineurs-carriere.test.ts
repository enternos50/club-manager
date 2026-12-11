/**
 * Entraîneurs, lot 1 : carrière sur une saison simulée (bilans, titres, réputation, distinctions, records,
 * invariant « club humain »), plus des cas construits (titre après un changement de coach, licenciement).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { avancerJusqua, jourDe, type EtatJeu, type Entraineur, type Match } from '../src/index';
import { bilanEntraineursSaison, crediterTitre, nommer, quitterClub } from '../src/entraineurs/carriere';
import { licencierEntraineur, rangsAttendus } from '../src/entraineurs/marche';
import { distinctionsDeLaSaison } from '../src/entraineurs/pantheon';
import { anciensEntraineurs, classementHistorique, entraineurDuClub, ficheEntraineur, pantheon, recordsEntraineurs } from '../src/index';
import { cloner, moyenne, nouvellePartie } from './aide';

const D1 = ['L1', 'PL', 'LIGA', 'SA', 'BL'];
let etat: EtatJeu;
let depart: EtatJeu;

beforeAll(() => {
  depart = nouvellePartie({ graine: 'carriere-coachs', mode: 'solo', licenciement: false, managers: [{ id: 'moi', nom: 'Moi', club: 'stade-rennais' }] });
  etat = cloner(depart);
  // jusqu'au 30 juin inclus : les matchs de la saison sont encore là (ils sont effacés le 1er juillet)
  avancerJusqua(etat, jourDe(2026, 7, 1));
}, 120_000);

const coachs = () => Object.values(etat.entraineurs!);

/** Matchs du club joués pendant la période (après le jour d'arrivée, jusqu'au jour de départ inclus). */
function matchsDe(club: string, debut: number, fin: number | null): Match[] {
  return Object.values(etat.matchs).filter((m) => m.joue && m.score && (m.dom === club || m.ext === club) && m.jour > debut && (fin === null || m.jour <= fin))
    .sort((a, b) => a.jour - b.jour || a.id.localeCompare(b.id, 'en', { numeric: true }));
}

function resultat(m: Match, club: string): 'v' | 'n' | 'd' {
  const [a, b] = m.dom === club ? m.score! : [m.score![1], m.score![0]];
  return a > b ? 'v' : a === b ? 'n' : 'd';
}

describe('carrière des entraîneurs sur une saison', () => {
  it('le total de carrière est la somme des périodes', () => {
    for (const e of coachs()) {
      const t = { j: 0, v: 0, n: 0, d: 0, bp: 0, bc: 0 };
      for (const p of e.periodes) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += p.bilan[k];
      expect(e.carriere, e.id).toEqual(t);
    }
    expect(moyenne(coachs().filter((e) => e.statut === 'poste').map((e) => e.carriere.j))).toBeGreaterThan(25);
  });

  it('le bilan V/N/D de chaque période correspond aux résultats du club', () => {
    let verifiees = 0;
    for (const e of coachs()) {
      for (const p of e.periodes) {
        if (p.saisonDebut > 2026) continue; // 2026 : nommés à l’intersaison (la période vaut pour 2026-27)
        const ms = matchsDe(p.club, e.manager ? p.debut - 1 : p.debut, p.fin);
        const v = ms.filter((m) => resultat(m, p.club) === 'v').length;
        const n = ms.filter((m) => resultat(m, p.club) === 'n').length;
        expect({ j: p.bilan.j, v: p.bilan.v, n: p.bilan.n }, `${e.id} ${p.club}`).toEqual({ j: ms.length, v, n });
        verifiees++;
      }
    }
    expect(verifiees).toBeGreaterThan(300);
  });

  it('le humain a sa carrière comme les autres', () => {
    const h = etat.entraineurs![etat.managers.moi.entraineur!];
    expect(h.manager).toBe('moi');
    expect(h.carriere.j).toBe(matchsDe('stade-rennais', -1, null).length);
    expect(h.reputation).toBe(etat.managers.moi.reputation);
  });

  it('titres crédités au coach en poste du vainqueur, réputation en hausse pour les champions de D1', () => {
    for (const pal of etat.palmares.filter((p) => p.saison === 2025)) {
      const titulaires = coachs().filter((e) => e.titres.some((t) => t.saison === 2025 && t.comp === pal.comp));
      expect(titulaires, pal.comp).toHaveLength(1);
      expect(titulaires[0].titres.find((t) => t.comp === pal.comp)!.club).toBe(pal.vainqueur);
    }
    const champions = D1.map((c) => etat.palmares.find((p) => p.saison === 2025 && p.comp === c)!.vainqueur)
      .map((club) => coachs().find((e) => e.titres.some((t) => t.saison === 2025 && t.club === club && D1.includes(t.comp)))!)
      .filter((e) => !e.manager);
    const avant = (e: Entraineur) => depart.entraineurs![e.id].reputation;
    expect(moyenne(champions.map((e) => e.reputation - avant(e)))).toBeGreaterThan(0);
  });

  it('une distinction par championnat de D1 et un entraîneur européen de l’année', () => {
    const d = distinctionsDeLaSaison(etat, 2025);
    expect(d.filter((x) => x.distinction.type === 'annee-championnat').map((x) => x.distinction.comp).sort()).toEqual([...D1].sort());
    expect(d.filter((x) => x.distinction.type === 'annee-europe')).toHaveLength(1);
    for (const x of d) {
      const e = etat.entraineurs![x.entraineur];
      expect(e.periodes.some((p) => p.club === x.distinction.club && p.bilan.j >= 20)).toBe(true);
    }
  });

  it('records cohérents avec les matchs', () => {
    let verifies = 0;
    for (const e of coachs()) {
      expect(e.records.serieSansDefaite).toBeLessThanOrEqual(e.carriere.j);
      if (e.periodes.length !== 1 || e.periodes[0].saisonDebut !== 2025 || e.manager) continue;
      const p = e.periodes[0];
      const ms = matchsDe(p.club, p.debut, p.fin);
      let serie = 0, best = 0, large = 0;
      for (const m of ms) {
        const r = resultat(m, p.club);
        serie = r === 'd' ? 0 : serie + 1;
        best = Math.max(best, serie);
        const [a, b] = m.dom === p.club ? m.score! : [m.score![1], m.score![0]];
        large = Math.max(large, a - b);
      }
      expect(e.records.serieSansDefaite, e.id).toBe(best);
      expect(e.records.plusLargeVictoire?.ecart ?? 0, e.id).toBe(large);
      expect(e.records.plusLonguePeriode).toBeGreaterThanOrEqual(1);
      verifies++;
    }
    expect(verifies).toBeGreaterThan(150);
  });

  it('invariant club humain, postes pourvus, un seul changement de club par coach', () => {
    for (const c of Object.values(etat.clubs)) expect(!!(c.manager && c.entraineur), c.id).toBe(false);
    expect(Object.values(etat.clubs).filter((c) => !c.manager && !c.entraineur).length).toBeLessThanOrEqual(6);
    for (const e of coachs()) {
      if (e.statut === 'poste' && !e.manager) expect(etat.clubs[e.club!].entraineur).toBe(e.id);
      expect(e.periodes.filter((p) => p.debut > 0 && p.saisonDebut === 2025).length, e.id).toBeLessThanOrEqual(1);
      expect(e.periodes.filter((p) => p.fin === null).length).toBeLessThanOrEqual(1);
    }
    const s = etat.stats.entraineurs!;
    expect(s.changements).toBeGreaterThan(5);
    expect(s.licenciements).toBeGreaterThan(3);
  });
});

describe('vues pour l’interface', () => {
  it('fiche, classement historique, Panthéon, records, entraîneur et anciens entraîneurs d’un club', () => {
    const club = etat.clubs['olympique-lyonnais'];
    const e = entraineurDuClub(etat, club.id)!;
    expect(e).not.toHaveProperty('potentiel');
    const f = ficheEntraineur(etat, e.id)!;
    expect(f.etoiles).toBeGreaterThanOrEqual(1);
    expect(f.etoiles).toBeLessThanOrEqual(5);
    expect(f.clubs[0].club).toBe(club.id);
    expect(f.parSaison.some((s) => s.saison === 2025)).toBe(true);
    expect(f.entraineur).not.toHaveProperty('potentiel');
    const h = ficheEntraineur(etat, etat.managers.moi.entraineur!)!;
    expect(h.etoiles).toBeNull();
    expect(entraineurDuClub(etat, 'stade-rennais')!.id).toBe(h.entraineur.id);
    const top = classementHistorique(etat);
    expect(top).toHaveLength(50);
    expect(top[0].score).toBeGreaterThanOrEqual(top[49].score);
    expect(top.map((l) => l.rang)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(classementHistorique(etat, { limite: 1000 }).some((l) => l.humain)).toBe(true);
    expect(classementHistorique(etat, { actifs: true, limite: 1000 }).every((l) => l.statut !== 'retraite')).toBe(true);
    expect(pantheon(etat)).toEqual([]);
    const r = recordsEntraineurs(etat);
    expect(r.plusDeMatchs!.valeur).toBeGreaterThan(40);
    expect(r.plusLargeVictoire!.valeur).toBeGreaterThanOrEqual(3);
    expect(r.plusJeuneChampion).not.toBeNull();
    // un club qui a changé d'entraîneur pendant la saison a des anciens entraîneurs
    const change = Object.values(etat.clubs).find((c) => anciensEntraineurs(etat, c.id).length > 0)!;
    const anciens = anciensEntraineurs(etat, change.id);
    expect(anciens[0].periode.club).toBe(change.id);
    expect(anciens[0].periode.fin).not.toBeNull();
  });
});

describe('carrière : cas construits', () => {
  it('le titre va au coach en poste après un changement en cours de saison', () => {
    const e = cloner(depart);
    const club = e.clubs['olympique-de-marseille'];
    const ancien = e.entraineurs![club.entraineur!];
    e.jour = jourDe(2026, 2, 1);
    licencierEntraineur(e, ancien, true);
    const nouveau = Object.values(e.entraineurs!).find((x) => !x.manager && x.statut === 'libre' && x.id !== ancien.id)!;
    if (!club.entraineur) nommer(e, nouveau, club, { finContrat: e.saison + 1, salaire: 1e6 });
    const coach = e.entraineurs![club.entraineur!];
    e.jour = jourDe(2026, 5, 20);
    e.palmares.push({ saison: 2025, comp: 'L1', nom: 'Ligue 1', vainqueur: club.id });
    crediterTitre(e, e.palmares[e.palmares.length - 1]);
    expect(coach.titres.map((t) => t.comp)).toEqual(['L1']);
    expect(coach.periodes[coach.periodes.length - 1].titres).toBe(1);
    expect(ancien.titres).toHaveLength(0);
    expect(ancien.periodes[ancien.periodes.length - 1].motifFin).toBe('licencie');
  });

  it('réputation : hausse après un titre et une saison réussie, baisse au licenciement', () => {
    const e = cloner(depart);
    const club = e.clubs['olympique-de-marseille'];
    const coach = e.entraineurs![club.entraineur!];
    coach.saisonEnCours = { saison: e.saison, club: club.id, j: 38 };
    coach.poste!.objectif = { type: 'ldc', rangCible: 4, libelle: '' };
    club.historique.push({ saison: e.saison, comp: 'L1', rang: 1 });
    coach.titres.push({ saison: e.saison, comp: 'L1', nom: 'Ligue 1', club: club.id, age: coach.age });
    const avant = coach.reputation;
    bilanEntraineursSaison(e, rangsAttendus(e), new Set());
    expect(coach.reputation).toBeGreaterThan(avant);
    const r = coach.reputation;
    licencierEntraineur(e, coach, true);
    expect(coach.reputation).toBe(r - 5);
    expect(coach.statut).toBe('libre');
    expect(club.entraineur === null || club.entraineur !== coach.id).toBe(true);
    // un coach qui part ne dirige plus aucun club
    quitterClub(e, coach, 'depart');
    expect(coach.club).toBeNull();
  });
});
