import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, estimationJeune, mettreAJourPartie, messagesPour, type EtatJeu, type JeuneAcademie } from '../src/index';
import { academieDe, academieHebdo, academieJour, academieNouvelleSaison, arriveeJeunes, niveauClub, REPARTITION_CLASSES, tirerClasse } from '../src/club/academie';
import { EFFECTIF } from '../src/reglages';
import { rng } from '../src/rng';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
});

describe('centre de formation : qualité des jeunes', () => {
  it('la répartition de base respecte la cible réaliste (70 % faibles ou moyens, <1 % exceptionnels)', () => {
    const r = rng('test-classes');
    const n = 200_000;
    const c = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) c[tirerClasse(r, 3, 50)]++;
    const part = c.map((x) => x / n);
    expect(part[0] + part[1]).toBeGreaterThan(0.67);
    expect(part[0] + part[1]).toBeLessThan(0.73);
    expect(part[2]).toBeGreaterThan(0.22);
    expect(part[2]).toBeLessThan(0.28);
    expect(part[3]).toBeGreaterThan(0.035);
    expect(part[3]).toBeLessThan(0.055);
    expect(part[4]).toBeLessThan(0.01);
    expect(part[4]).toBeGreaterThan(0.002);
    expect(REPARTITION_CLASSES.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });

  it('un meilleur centre et un club réputé sortent un peu plus de bons profils, sans exagérer', () => {
    const r = rng('test-classes-2');
    const bons = (f: number, rep: number) => { let k = 0; for (let i = 0; i < 100_000; i++) if (tirerClasse(r, f, rep) >= 3) k++; return k / 100_000; };
    expect(bons(5, 90)).toBeGreaterThan(bons(1, 20));
    expect(bons(5, 90)).toBeLessThan(0.12);
  });

  it('sur de nombreuses saisons, les fournées du club suivent la cible et les potentiels sont réalistes', () => {
    const etat = cloner(base);
    const club = etat.clubs[PSG];
    const N = niveauClub(etat, club);
    const tous: JeuneAcademie[] = [];
    for (let s = 0; s < 400; s++) {
      etat.saison = 2025 + s;
      club.academie = [];
      arriveeJeunes(etat, true, true);
      tous.push(...academieDe(club));
    }
    expect(tous.length).toBeGreaterThan(1000);
    const part = (f: (c: number) => boolean) => tous.filter((y) => f(y.classe)).length / tous.length;
    expect(part((c) => c <= 1)).toBeGreaterThan(0.55);
    expect(part((c) => c >= 3)).toBeLessThan(0.12);
    expect(part((c) => c === 4)).toBeLessThan(0.025);
    // la grande majorité ne rejoindra jamais le onze d'un grand club
    expect(tous.filter((y) => y.plafond >= N).length / tous.length).toBeLessThan(0.15);
    // âges et notes plausibles
    for (const y of tous) {
      expect(y.age).toBeGreaterThanOrEqual(15);
      expect(y.age).toBeLessThanOrEqual(17);
      expect(y.note).toBeLessThan(y.plafond);
      expect(y.plafond).toBeLessThanOrEqual(92);
    }
    expect(Math.max(...tous.map((y) => y.note))).toBeLessThan(80);
  });

  it('la taille de la fournée dépend du centre (2 à 6 jeunes) et les noms sont ceux du pays du club pour la plupart', () => {
    const etat = cloner(base);
    const club = etat.clubs[PSG];
    const tailles: number[] = [];
    let francais = 0, total = 0;
    for (let s = 0; s < 120; s++) {
      etat.saison = 3000 + s;
      club.academie = [];
      arriveeJeunes(etat, true, true);
      tailles.push(academieDe(club).length);
      for (const y of academieDe(club)) { total++; if (y.nationalite === 'France') francais++; }
    }
    expect(Math.min(...tailles)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...tailles)).toBeLessThanOrEqual(6);
    expect(francais / total).toBeGreaterThan(0.6);
  });

  it('est déterministe', () => {
    const run = () => {
      const etat = cloner(base);
      etat.clubs[PSG].academie = [];
      arriveeJeunes(etat, true, true);
      for (let i = 0; i < 20; i++) { etat.jour += 7; academieHebdo(etat); }
      return JSON.stringify(etat.clubs[PSG].academie);
    };
    expect(run()).toBe(run());
  });

  it("l'ordinateur n'a pas d'académie et les anciennes sauvegardes démarrent avec une académie vide", () => {
    const etat = cloner(base);
    expect(Object.values(etat.clubs).filter((c) => !c.manager).every((c) => !c.academie?.length)).toBe(true);
    delete etat.clubs[PSG].academie;
    mettreAJourPartie(etat);
    expect(etat.clubs[PSG].academie).toEqual([]);
  });
});

describe('centre de formation : fourchette de potentiel et progression', () => {
  it('la fourchette se resserre avec la connaissance, et le potentiel réel reste dedans le plus souvent', () => {
    const etat = cloner(base);
    const club = etat.clubs[PSG];
    club.academie = [];
    arriveeJeunes(etat, true, true);
    const y = academieDe(club)[0];
    y.connaissance = 30;
    const large = estimationJeune(etat, y);
    y.connaissance = 90;
    const serree = estimationJeune(etat, y);
    expect(serree.max - serree.min).toBeLessThan(large.max - large.min);
    expect(large.max - large.min).toBeGreaterThanOrEqual(8);
  });

  it('les jeunes progressent chaque semaine sans dépasser leur potentiel, plus vite en prêt', () => {
    const etat = cloner(base);
    const club = etat.clubs[PSG];
    club.academie = [];
    arriveeJeunes(etat, true, true);
    const ac = academieDe(club);
    const avant = ac.map((y) => y.note);
    ac[0].enPret = true;
    for (let i = 0; i < 60; i++) { etat.jour += 7; academieHebdo(etat); }
    ac.forEach((y, i) => { expect(y.note).toBeGreaterThanOrEqual(avant[i]); expect(y.note).toBeLessThanOrEqual(y.plafond); expect(y.connaissance).toBeGreaterThan(40); });
  });

  it("le message d'arrivée vient du directeur du centre (catégorie formation)", () => {
    const etat = cloner(base);
    etat.clubs[PSG].academie = [];
    arriveeJeunes(etat, true);
    const m = messagesPour(etat, M).find((x) => x.categorie === 'formation');
    expect(m).toBeDefined();
    expect(m!.corps.length).toBeGreaterThan(40);
    expect(m!.lien).toBe('formation');
  });
});

describe('centre de formation : décisions', () => {
  function avecJeunes() {
    const etat = cloner(base);
    etat.clubs[PSG].academie = [];
    arriveeJeunes(etat, true, true);
    return etat;
  }

  it('promouvoir crée un joueur professionnel et vide la place dans l\'académie', () => {
    const etat = avecJeunes();
    const club = etat.clubs[PSG];
    const y = academieDe(club)[0];
    const n = club.effectif.length;
    const res = appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: y.id, action: 'promouvoir' });
    expect(res.ok).toBe(true);
    expect(club.effectif.length).toBe(n + 1);
    expect(academieDe(club).some((x) => x.id === y.id)).toBe(false);
    const j = etat.joueurs[(res.donnees as { joueur: string }).joueur];
    expect(j.nom).toBe(y.nom);
    expect(j.clubId).toBe(PSG);
    expect(j.contrat).not.toBeNull();
    expect(j.note).toBe(y.note);
  });

  it("l'effectif complet bloque la promotion", () => {
    const etat = avecJeunes();
    const club = etat.clubs[PSG];
    while (club.effectif.length < EFFECTIF.max) club.effectif.push(club.effectif[0]);
    const res = appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: academieDe(club)[0].id, action: 'promouvoir' });
    expect(res.ok).toBe(false);
  });

  it('libérer, prêter et superviser fonctionnent', () => {
    const etat = avecJeunes();
    const club = etat.clubs[PSG];
    const [a, b] = academieDe(club);
    expect(appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: a.id, action: 'preter' }).ok).toBe(true);
    expect(a.enPret).toBe(true);
    expect(appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: a.id, action: 'promouvoir' }).ok).toBe(false);
    const c0 = b.connaissance;
    const solde = club.finances.solde;
    expect(appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: b.id, action: 'superviser' }).ok).toBe(true);
    // une fois tout connu, on ne peut plus payer
    b.connaissance = 100;
    expect(appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: b.id, action: 'superviser' }).ok).toBe(false);
    expect(b.connaissance).toBeGreaterThan(c0);
    expect(club.finances.solde).toBeLessThan(solde);
    expect(appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: b.id, action: 'liberer' }).ok).toBe(true);
    expect(academieDe(club).some((x) => x.id === b.id)).toBe(false);
    expect(appliquerCommande(etat, M, { type: 'jeuneAcademie', jeune: 'inconnu', action: 'liberer' }).ok).toBe(false);
  });

  it("à 19 ans le jeune doit être promu ou libéré : sans décision, le club tranche à l'échéance", () => {
    const etat = avecJeunes();
    const club = etat.clubs[PSG];
    const ac = academieDe(club);
    ac.forEach((y) => { y.age = 18; });
    ac[0].plafond = 90; // sera promu
    ac[1].plafond = 50; // sera libéré
    const ids = [ac[0].id, ac[1].id];
    academieNouvelleSaison(etat);
    expect(ac.every((y) => y.age === 19 && y.echeance !== undefined)).toBe(true);
    expect(messagesPour(etat, M).some((m) => m.categorie === 'formation' && m.sujet.includes('bout de leur formation'))).toBe(true);
    academieJour(etat);
    expect(academieDe(club).length).toBeGreaterThan(0); // pas encore l'échéance
    etat.jour += 61;
    academieJour(etat);
    expect(academieDe(club).length).toBe(0);
    const nom0 = ac[0].nom;
    expect(club.effectif.some((id) => etat.joueurs[id].nom === nom0)).toBe(true);
    expect(ids.length).toBe(2);
  });
});
