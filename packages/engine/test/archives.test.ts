import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, archiveDe, avancerJour, ceremonieAVoir, dateDe, mercatoDeLaSaison, mettreAJourPartie, palmaresBallonDor, placesBallonDor, statsDeLaSaison, type EtatJeu } from '../src/index';
import { CHAMPIONNATS } from '../src/competitions/creation';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
let etat: EtatJeu;
let enCours: EtatJeu;
let avantClose: ReturnType<typeof archiveDe>;
let fevrier: EtatJeu;
let juin: EtatJeu;

beforeAll(() => {
  etat = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'Test', club: PSG }] });
  const saison = etat.saison;
  while (etat.saison === saison) {
    avancerJour(etat);
    if (etat.jour === 100) enCours = cloner(etat);
    const d = dateDe(etat.jour);
    if (d.mois === 2 && d.jour === 15) fevrier = cloner(etat);
    if (d.mois === 6 && d.jour === 20) { avantClose = cloner(archiveDe(etat, saison)); juin = cloner(etat); }
  }
});

describe('archives de saison', () => {
  it('la saison terminée est archivée et close au 1er juillet', () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    expect(a).toBeTruthy();
    expect(a.close).toBe(true);
    expect(avantClose).toBeTruthy();
    expect(avantClose!.close).toBe(false);
    expect(avantClose!.humains[PSG].arrivees).toBeNull();
  });

  it('classements complets, coupes avec vainqueur et parcours, statistiques', () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    expect(a.championnats.map((c) => c.comp).sort()).toEqual(Object.keys(CHAMPIONNATS).sort());
    for (const c of a.championnats) expect(c.lignes.length).toBeGreaterThanOrEqual(16);
    expect(a.phasesLigue.map((c) => c.comp).sort()).toEqual(['LC', 'LDC', 'LE']);
    for (const c of a.coupes.filter((x) => x.type !== 'barrage')) {
      expect(c.vainqueur, c.comp).toBeTruthy();
      expect(c.finaliste, c.comp).toBeTruthy();
      expect(c.tours.at(-1)!.confrontations[0].matchs.every((m) => m.score)).toBe(true);
    }
    const l1 = a.stats.find((s) => s.comp === 'L1')!;
    expect(l1.buteurs.length).toBe(10);
    // chaque joueur cité garde son nom, même s'il a pris sa retraite depuis
    for (const s of a.stats) for (const x of [...s.buteurs, ...s.passeurs, ...s.notes]) expect(a.joueurs[x.joueur]?.nom).toBeTruthy();
    const retraites = Object.keys(a.joueurs).filter((id) => !etat.joueurs[id]);
    expect(retraites.length).toBeGreaterThan(0);
  });

  it('saison du club humain : bilan, parcours, effectif, mouvements et finances', () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    const h = a.humains[PSG];
    expect(h.complet).toBe(true);
    expect(h.comp).toBe('L1');
    expect(h.rang).toBe(etat.clubs[PSG].historique.find((x) => x.saison === a.saison && x.comp === 'L1')!.rang);
    expect(h.matchs.joues).toBe(h.matchs.v + h.matchs.n + h.matchs.d);
    expect(h.matchs.joues).toBeGreaterThanOrEqual(34);
    expect(h.parcours.some((p) => p.comp === 'L1' && p.rang === h.rang)).toBe(true);
    expect(h.objectif).toBeTruthy();
    expect(h.joueurs.reduce((s, j) => s + j.buts, 0)).toBeLessThanOrEqual(h.matchs.bp);
    expect(h.effectif.debut).not.toBeNull();
    expect(h.arrivees).not.toBeNull();
    expect(h.departs).not.toBeNull();
    for (const m of [...h.arrivees!, ...h.departs!]) expect(a.joueurs[m.joueur]?.nom).toBe(m.nom);
    expect(Object.keys(h.finances!.recettes).length).toBeGreaterThan(0);
    expect(h.finances!.soldeDebut).not.toBeNull();
  });

  it("l'archive reste légère", () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    expect(JSON.stringify(a).length).toBeLessThan(400_000);
  });

  it('une ancienne partie reçoit un suivi partiel', () => {
    const e = cloner(enCours);
    delete e.archives;
    delete e.suivis;
    mettreAJourPartie(e);
    expect(e.archives).toEqual([]);
    expect(e.suivis![PSG].partiel).toBe(true);
  });
});

describe('récompenses et onze type', () => {
  it('chaque championnat a ses lauréats, qui ont assez joué', () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    expect(a.recompenses.map((r) => r.comp).sort()).toEqual(Object.keys(CHAMPIONNATS).sort());
    for (const r of a.recompenses) {
      const stats = a.stats.find((s) => s.comp === r.comp)!;
      expect(r.matchsMin, r.comp).toBeGreaterThanOrEqual(10);
      for (const x of [r.meilleurJoueur, r.meilleurJeune, r.meilleurGardien]) {
        expect(x, r.comp).toBeTruthy();
        expect(x!.matchs).toBeGreaterThanOrEqual(r.matchsMin);
        expect(a.joueurs[x!.joueur]?.nom).toBeTruthy();
      }
      expect(r.meilleurJoueur!.note).toBeGreaterThanOrEqual(r.meilleurJeune!.note);
      expect(r.meilleurJoueur!.note).toBeGreaterThanOrEqual(r.meilleurGardien!.note);
      expect(a.joueurs[r.meilleurJeune!.joueur].age).toBeLessThanOrEqual(21);
      expect(a.joueurs[r.meilleurGardien!.joueur].ligne).toBe('G');
      expect(r.meilleurButeur!.buts).toBe(stats.buteurs[0].buts);
      expect(r.meilleurPasseur!.passes).toBe(stats.passeurs[0].passes);
    }
  });

  it('onze type des grands championnats : 11 joueurs différents, aux bonnes lignes', () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    for (const r of a.recompenses) {
      if (CHAMPIONNATS[r.comp].division === 2) { expect(r.onze).toBeNull(); continue; }
      const o = r.onze!;
      expect(o, r.comp).toBeTruthy();
      expect(o.joueurs.length).toBe(11);
      expect(new Set(o.joueurs.map((x) => x.joueur)).size).toBe(11);
      const [d, m, at] = o.formation.split('-').map(Number);
      const compte = (l: string) => o.joueurs.filter((x) => x.ligne === l).length;
      expect([compte('G'), compte('D'), compte('M'), compte('A')]).toEqual([1, d, m, at]);
      for (const x of o.joueurs) {
        expect(a.joueurs[x.joueur].ligne).toBe(x.ligne);
        expect(x.matchs).toBeGreaterThanOrEqual(r.matchsMin);
      }
      expect(o.joueurs.map((x) => x.joueur)).toContain(r.meilleurJoueur!.joueur);
    }
  });

  it('récompenses du club humain', () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    const h = a.humains[PSG];
    const r = h.recompenses;
    expect(r.joueurSaison).toBeTruthy();
    const max = Math.max(...h.joueurs.map((j) => j.matchs));
    expect(r.joueurSaison!.matchs * 2).toBeGreaterThanOrEqual(max);
    for (const x of [r.joueurSaison, r.recrue]) if (x) expect(h.joueurs.some((j) => j.joueur === x.joueur)).toBe(true);
    if (r.recrue) expect(etat.suivis).toBeTruthy();
    if (r.revelation) {
      expect(r.revelation.fin).toBeGreaterThan(r.revelation.debut);
      expect(h.jeunes.some((j) => j.joueur === r.revelation!.joueur)).toBe(true);
    }
  });
});

describe('statistiques et changement de club en cours de saison', () => {
  it("chaque club garde les matchs joués sous ses couleurs, et le total de la saison est conservé", () => {
    const e = fevrier;
    // apparitions réelles par joueur et par club, d'après les feuilles de match
    const app = new Map<string, Map<string, number>>();
    for (const m of Object.values(e.matchs)) {
      if (!m.joue || !m.compos) continue;
      for (const [cote, club] of [['dom', m.dom], ['ext', m.ext]] as const) {
        for (const id of m.compos[cote]) {
          const p = app.get(id) ?? new Map<string, number>();
          p.set(club, (p.get(club) ?? 0) + 1);
          app.set(id, p);
        }
      }
    }
    let changes = 0;
    for (const j of Object.values(e.joueurs)) {
      const lignes = [...j.carriere.filter((c) => c.saison === e.saison), j.stats];
      const reel = app.get(j.id) ?? new Map<string, number>();
      const total = [...reel.values()].reduce((a, b) => a + b, 0);
      expect(statsDeLaSaison(j, e.saison).matchs, j.id).toBe(total);
      if (lignes.length < 2) continue;
      changes++;
      for (const l of lignes) if (l.clubId && l.matchs > 0) expect(l.matchs, `${j.id} ${l.clubId}`).toBe(reel.get(l.clubId));
    }
    expect(changes).toBeGreaterThan(5);
  });
});

describe('cérémonie de fin de saison', () => {
  it('la progression est enregistrée par manager, et le mercato provisoire est lisible avant le 1er juillet', () => {
    const e = cloner(juin);
    const a = archiveDe(e, e.saison)!;
    expect(ceremonieAVoir(e, 'm1')).toBe(a);
    const m = mercatoDeLaSaison(e, a, PSG);
    expect(m.provisoire).toBe(true);
    expect(m.arrivees).not.toBeNull();
    expect(m.finances!.soldeFin).toBe(e.clubs[PSG].finances.solde);
    // lecture seule : l'archive n'a pas bougé
    expect(a.humains[PSG].arrivees).toBeNull();
    expect(appliquerCommande(e, 'm1', { type: 'ceremonie', saison: a.saison, page: 2, finie: false }).ok).toBe(true);
    expect(a.ceremonie!.m1).toEqual({ page: 2, finie: false });
    expect(ceremonieAVoir(e, 'm1')).toBe(a);
    appliquerCommande(e, 'm1', { type: 'ceremonie', saison: a.saison, page: 5, finie: true });
    expect(ceremonieAVoir(e, 'm1')).toBeNull();
    // revenir en arrière ne fait pas oublier qu'on l'a vue jusqu'au bout
    appliquerCommande(e, 'm1', { type: 'ceremonie', saison: a.saison, page: 0, finie: false });
    expect(a.ceremonie!.m1).toEqual({ page: 0, finie: true });
    expect(appliquerCommande(e, 'm1', { type: 'ceremonie', saison: 1900, page: 0, finie: false }).ok).toBe(false);
  });

  it("une fois close, la cérémonie lit le mercato de l'archive", () => {
    const a = archiveDe(etat, etat.saison - 1)!;
    const m = mercatoDeLaSaison(etat, a, PSG);
    expect(m.provisoire).toBe(false);
    expect(m.arrivees).toBe(a.humains[PSG].arrivees);
  });
});

describe("Ballon d'Or", () => {
  const derniere = () => archiveDe(etat, etat.saison - 1)!;

  it('dix nommés classés, chiffres cohérents, trois par club au plus, sans doublon', () => {
    const n = derniere().ballonDor!.nomines;
    expect(n).toHaveLength(10);
    expect(new Set(n.map((x) => x.joueur)).size).toBe(10);
    for (let i = 1; i < n.length; i++) expect(n[i].points).toBeLessThanOrEqual(n[i - 1].points);
    for (const x of n) {
      expect(x.matchs).toBeGreaterThanOrEqual(20);
      expect(x.note).toBeGreaterThan(6);
      expect(derniere().joueurs[x.joueur]?.nom).toBe(x.nom);
      expect(derniere().clubs[x.club]).toBeTruthy();
      expect(n.filter((y) => y.club === x.club).length).toBeLessThanOrEqual(3);
    }
  });

  it('déterministe : recalculé sur les mêmes matchs, même classement', () => {
    const e = cloner(juin);
    const a = archiveDe(e, e.saison)!;
    const attendu = a.ballonDor;
    delete a.ballonDor;
    // sauvegarde d'avant le Ballon d'Or, rouverte en juin : il est calculé
    mettreAJourPartie(e);
    expect(archiveDe(e, e.saison)!.ballonDor!.nomines.map((x) => x.joueur)).toEqual(attendu!.nomines.map((x) => x.joueur));
  });

  it('pas décerné si la saison est incomplète ; les saisons passées sans Ballon d\'Or le restent', () => {
    const e = cloner(juin);
    delete archiveDe(e, e.saison)!.ballonDor;
    for (const [id, m] of Object.entries(e.matchs)) if (m.comp === 'L1') delete e.matchs[id];
    mettreAJourPartie(e);
    expect(archiveDe(e, e.saison)!.ballonDor!.nomines).toEqual([]);
    expect(palmaresBallonDor(e)).toEqual([]);

    const passee = cloner(etat);
    delete archiveDe(passee, passee.saison - 1)!.ballonDor;
    mettreAJourPartie(passee);
    expect(archiveDe(passee, passee.saison - 1)!.ballonDor).toBeUndefined();
  });

  it("palmarès, places d'un joueur et progression de la soirée, séparée de la cérémonie", () => {
    const e = cloner(juin);
    const vainqueur = archiveDe(e, e.saison)!.ballonDor!.nomines[0];
    expect(palmaresBallonDor(e)[0]).toMatchObject({ saison: e.saison, vainqueur: { joueur: vainqueur.joueur } });
    expect(placesBallonDor(e, vainqueur.joueur)).toEqual([{ saison: e.saison, rang: 1 }]);
    expect(appliquerCommande(e, 'm1', { type: 'ceremonie', soiree: 'ballon', saison: e.saison, page: 4, finie: false }).ok).toBe(true);
    expect(archiveDe(e, e.saison)!.ballonDorVu!.m1).toEqual({ page: 4, finie: false });
    expect(archiveDe(e, e.saison)!.ceremonie?.m1).toBeUndefined();
  });
});
