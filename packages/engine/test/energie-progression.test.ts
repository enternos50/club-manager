import { beforeAll, describe, expect, it } from 'vitest';
import { avancerJour, avancerJusquAuProchainMatch } from '../src/jeu';
import { progressionHebdo, recuperationJour } from '../src/joueurs/evolution';
import { ENERGIE, PROGRESSION } from '../src/reglages';
import type { EtatJeu, Joueur, Ligne } from '../src/types';
import { cloner, nouvellePartie } from './aide';

let etatBase: EtatJeu;
beforeAll(() => { etatBase = nouvellePartie(); });

describe('énergie', () => {
  it('les titulaires perdent de l\'énergie en match puis récupèrent chaque jour', () => {
    const etat = cloner(etatBase);
    const club = 'paris-saint-germain';
    const rapports = avancerJusquAuProchainMatch(etat, club);
    const dernier = rapports[rapports.length - 1];
    const m = Object.values(etat.matchs).find((x) => dernier.matchs.includes(x.id) && (x.dom === club || x.ext === club))!;
    expect(m).toBeDefined();
    const titulaires = (m.dom === club ? m.compos!.dom : m.compos!.ext).filter((id) => {
      const ev = m.evenements.find((e) => e.type === 'remplacement' && e.joueur === id);
      return !ev; // titulaires (pas entrés en cours de match)
    });
    expect(titulaires.length).toBeGreaterThanOrEqual(11);
    const apres = titulaires.map((id) => etat.joueurs[id].energie);
    // perte d'un match complet nettement supérieure à une journée de récupération
    for (const e of apres) expect(e).toBeLessThan(100 - ENERGIE.perteMatch / 3);
    // un remplaçant non utilisé reste à 100
    const nonUtilise = etat.clubs[club].effectif.find((id) => !m.compos!.dom.includes(id) && !m.compos!.ext.includes(id) && !etat.joueurs[id].blessure);
    if (nonUtilise) expect(etat.joueurs[nonUtilise].energie).toBe(100);
    avancerJour(etat);
    const lendemain = titulaires.map((id) => etat.joueurs[id].energie);
    lendemain.forEach((e, i) => expect(e).toBeGreaterThan(apres[i]));
  });

  it('récupération quotidienne plafonnée à 100, plus rapide au repos', () => {
    const etat = cloner(etatBase);
    const club = etat.clubs['paris-saint-germain'];
    const [a, b] = club.effectif.map((id) => etat.joueurs[id]);
    a.energie = 50; b.energie = 99.9;
    recuperationJour(etat);
    expect(a.energie).toBeGreaterThan(50);
    expect(b.energie).toBe(100);
    const normal = a.energie - 50;
    a.energie = 50; club.tactique.entrainement = 'repos';
    recuperationJour(etat);
    expect(a.energie - 50).toBeGreaterThan(normal);
  });
});

describe('progression et déclin', () => {
  /** État réduit aux joueurs de test (progressionHebdo parcourt tous les joueurs). */
  function laboratoire(specs: { age: number; note: number; plafond: number; ligne: Ligne; tempsJeu: number }[]) {
    const etat = cloner(etatBase);
    const club = etat.clubs['paris-saint-germain'];
    const modele = etat.joueurs[club.effectif[0]];
    const joueurs: Joueur[] = specs.map((s, i) => ({
      ...cloner(modele), id: `test${i}`, clubId: club.id, age: s.age, note: s.note, plafond: s.plafond, ligne: s.ligne, tempsJeu: s.tempsJeu,
      traits: { pro: 1, fragilite: 1, physique: 1, ambition: 0.5, loyaute: 0.5 },
    }));
    etat.joueurs = Object.fromEntries(joueurs.map((j) => [j.id, j]));
    club.effectif = joueurs.map((j) => j.id);
    const saisons = (n: number, tempsJeu?: number[]) => {
      for (let s = 0; s < n; s++) {
        for (let w = 0; w < 52; w++) {
          if (tempsJeu) joueurs.forEach((j, i) => { j.tempsJeu = tempsJeu[i]; });
          progressionHebdo(etat);
          etat.jour += 7;
        }
        for (const j of joueurs) j.age++;
      }
    };
    return { etat, joueurs, saisons };
  }

  it('un jeune de 17 ans à fort potentiel qui joue s\'approche de son plafond ; sur le banc il progresse moins', () => {
    const { joueurs, saisons } = laboratoire([
      { age: 17, note: 60, plafond: 86, ligne: 'M', tempsJeu: 1 },
      { age: 17, note: 60, plafond: 86, ligne: 'M', tempsJeu: 0 },
    ]);
    saisons(4, [1, 0]);
    const [titulaire, banc] = joueurs;
    expect(titulaire.note).toBeGreaterThan(86 - 10);
    expect(titulaire.note).toBeLessThanOrEqual(86);
    expect(titulaire.note - banc.note).toBeGreaterThan(4);
    expect(banc.note).toBeGreaterThan(60); // progresse quand même un peu
  });

  it('un joueur de 33 ans décline', () => {
    const { joueurs, saisons } = laboratoire([{ age: 33, note: 80, plafond: 80, ligne: 'M', tempsJeu: 1 }]);
    saisons(1);
    expect(joueurs[0].note).toBeLessThan(80 - PROGRESSION.declin(33, 'M') * 0.5);
    expect(joueurs[0].plafond).toBeLessThanOrEqual(joueurs[0].note + 0.5 + 1e-9);
  });

  it('un gardien décline plus tard qu\'un joueur de champ du même âge', () => {
    const { joueurs, saisons } = laboratoire([
      { age: 32, note: 80, plafond: 80, ligne: 'G', tempsJeu: 1 },
      { age: 32, note: 80, plafond: 80, ligne: 'D', tempsJeu: 1 },
    ]);
    saisons(2);
    const [g, d] = joueurs;
    expect(g.note).toBeGreaterThan(d.note);
    expect(PROGRESSION.declin(31, 'G')).toBe(0);
    expect(PROGRESSION.declin(31, 'D')).toBeGreaterThan(0);
  });

  it('la note ne dépasse jamais la note maximale', () => {
    const { joueurs, saisons } = laboratoire([
      { age: 18, note: 93, plafond: 99, ligne: 'A', tempsJeu: 1 },
      { age: 22, note: 94.9, plafond: 120, ligne: 'A', tempsJeu: 1 },
    ]);
    saisons(3);
    for (const j of joueurs) expect(j.note).toBeLessThanOrEqual(PROGRESSION.noteMax);
    expect(PROGRESSION.noteMax).toBeLessThanOrEqual(95);
  });

  it('progression nulle passé 29 ans, k décroissant avec l\'âge', () => {
    for (let a = 16; a < 35; a++) expect(PROGRESSION.k(a + 1)).toBeLessThanOrEqual(PROGRESSION.k(a));
    expect(PROGRESSION.k(30)).toBe(0);
    for (let a = 30; a < 40; a++) expect(PROGRESSION.declin(a + 1, 'M')).toBeGreaterThanOrEqual(PROGRESSION.declin(a, 'M'));
  });
});
