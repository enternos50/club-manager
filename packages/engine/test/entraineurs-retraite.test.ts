/**
 * Entraîneurs, lot 1 : retraites, nouvelles générations, reconversion des joueurs retraités, Panthéon, compaction.
 */
import { describe, expect, it } from 'vitest';
import type { EtatJeu, Entraineur, Joueur, TitreEntraineur } from '../src/index';
import { bilanVide, entraineursIAActifs, quitterClub, recordsVides, retraitesEntraineurs } from '../src/entraineurs/carriere';
import { MAX_RETRAITES, PART_LIBRES } from '../src/entraineurs/constantes';
import { nouvellesGenerations, probaReconversion, reconversionsJoueurs } from '../src/entraineurs/generation';
import { candidatsPour, marcheEntraineurs } from '../src/entraineurs/marche';
import { PANTHEON_SCORE, compacterEntraineurs, partDuPasse, saisonsPourLePantheon, scoreCarriere, verifierPantheon } from '../src/entraineurs/pantheon';
import { classementHistorique, ficheEntraineur, pantheon as pantheonVue } from '../src/index';
import { rng } from '../src/rng';
import { cloner, nouvellePartie } from './aide';

const base = nouvellePartie({ graine: 'retraite-coachs', mode: 'solo', managers: [{ id: 'moi', nom: 'Moi', club: 'fc-nantes' }] });

let n = 0;
/** Entraîneur construit pour les tests (carrière fictive). */
function synthetique(etat: EtatJeu, champs: Partial<Entraineur> & { j: number; v: number }): Entraineur {
  const id = `t${++n}`;
  const { j, v, ...reste } = champs;
  const e: Entraineur = {
    id, nom: `T. Test${n}`, nomComplet: `Test Test${n}`, nationalite: 'France', age: 66, reputation: 60, competence: 60, potentiel: 60,
    ambition: 'equilibre', style: 'equilibre', formateur: false, statut: 'retraite', club: null, poste: null, origine: 'nouveau',
    carriere: { ...bilanVide(), j, v, n: Math.round((j - v) / 2), d: j - v - Math.round((j - v) / 2) }, titres: [], distinctions: [],
    periodes: [{ club: 'fc-lorient', debut: 0, fin: 300, saisonDebut: etat.saison - 16, saisonFin: etat.saison - 1, bilan: bilanVide(), titres: 0 }],
    records: recordsVides(), retraite: { saison: etat.saison, age: 66 }, ...reste,
  };
  etat.entraineurs![id] = e;
  return e;
}

const titres = (comp: string, k: number, exploit = false): TitreEntraineur[] =>
  Array.from({ length: k }, (_, i) => ({ saison: 2010 + i, comp, nom: comp, club: 'fc-lorient', age: 50, ...(exploit ? { exploit: true } : {}) }));

describe('retraites des entraîneurs', () => {
  it('un retraité garde son historique, son club est vacant et il n’est plus jamais candidat', () => {
    const etat = cloner(base);
    const e = entraineursIAActifs(etat).find((x) => x.statut === 'poste' && etat.clubs[x.club!].ligue === 'L1')!;
    const club = etat.clubs[e.club!];
    e.age = 80;
    e.periodes[0].bilan = { j: 40, v: 20, n: 10, d: 10, bp: 60, bc: 40 };
    e.carriere = { ...e.periodes[0].bilan };
    const partis = retraitesEntraineurs(etat);
    expect(partis.map((x) => x.id)).toContain(e.id);
    expect(e.statut).toBe('retraite');
    expect(e.retraite).toEqual({ saison: etat.saison, age: 80 });
    expect(e.periodes[0]).toMatchObject({ motifFin: 'retraite', saisonFin: etat.saison });
    expect(e.carriere.j).toBe(40);
    expect(club.entraineur).toBeNull();
    const r = rng('test', 1);
    for (const c of Object.values(etat.clubs)) expect(candidatsPour(etat, c, Object.values(etat.entraineurs!), 'intersaison', undefined, r).some((x) => x.id === e.id)).toBe(false);
    marcheEntraineurs(etat, 'intersaison');
    // les candidats peuvent tous refuser au carrousel : le recrutement hebdomadaire prend le relais
    for (let k = 0; k < 6 && !club.entraineur; k++) { etat.jour += 7; marcheEntraineurs(etat, 'hebdo'); }
    expect(club.entraineur).toBeTruthy();
    expect(club.entraineur).not.toBe(e.id);
    expect(etat.entraineurs![e.id]).toBe(e);
    // les humains ne prennent jamais leur retraite
    const h = etat.entraineurs![etat.managers.moi.entraineur!];
    h.age = 90;
    retraitesEntraineurs(etat);
    expect(h.statut).toBe('poste');
  });

  it('retraites selon l’âge : rares avant 55 ans, systématiques à 74 ans', () => {
    const etat = cloner(base);
    const actifs = entraineursIAActifs(etat);
    actifs.forEach((e, i) => { e.age = i % 2 ? 45 : 74; });
    retraitesEntraineurs(etat);
    expect(actifs.filter((e) => e.age === 74).every((e) => e.statut === 'retraite')).toBe(true);
    expect(actifs.filter((e) => e.age === 45 && e.statut === 'retraite').length).toBeLessThanOrEqual(3);
  });

  it('les nouvelles générations maintiennent le vivier de libres', () => {
    const etat = cloner(base);
    const libres = entraineursIAActifs(etat).filter((e) => e.statut === 'libre');
    for (const e of libres.slice(0, 30)) e.statut = 'retraite';
    const cible = Math.round(PART_LIBRES * Object.keys(etat.clubs).length);
    const nouveaux = nouvellesGenerations(etat);
    expect(nouveaux).toHaveLength(Math.min(20, cible - (libres.length - 30)));
    const joueurs = new Set(Object.values(etat.joueurs).map((j) => j.nomComplet));
    for (const e of nouveaux) {
      expect(e.origine).toBe('nouveau');
      expect(e.statut).toBe('libre');
      expect(e.age).toBeGreaterThanOrEqual(34);
      expect(e.age).toBeLessThanOrEqual(45);
      expect(e.potentiel).toBeGreaterThanOrEqual(e.competence);
      expect(joueurs.has(e.nomComplet)).toBe(false);
    }
    expect(nouvellesGenerations(etat).length).toBeLessThanOrEqual(20);
  });
});

describe('reconversion des joueurs retraités', () => {
  /** Joueurs « retraités » : retirés de la partie comme le fait `retraites()`. */
  function retirer(etat: EtatJeu, js: Joueur[]): Joueur[] {
    for (const j of js) {
      const c = j.clubId ? etat.clubs[j.clubId] : null;
      if (c) c.effectif = c.effectif.filter((id) => id !== j.id);
      delete etat.joueurs[j.id];
    }
    return js;
  }

  it('une longue carrière augmente la probabilité ; même nom et nationalité ; bornes respectées ; nomination dans son dernier club', () => {
    const etat = cloner(base);
    const club = Object.values(etat.clubs).find((c) => c.ligue === 'L2' && !c.manager)!;
    const joueurs = Object.values(etat.joueurs).filter((j) => j.clubId === club.id).slice(0, 12);
    const autres = Object.values(etat.joueurs).filter((j) => j.clubId && j.clubId !== club.id && !etat.clubs[j.clubId].manager).slice(0, 20);
    const veteran = cloner(joueurs[0]);
    veteran.carriere = Array.from({ length: 12 }, (_, i) => ({ ...veteran.stats, saison: 2010 + i, matchs: 35, note: 82 }));
    veteran.ligne = 'M'; veteran.traits.pro = 1.3;
    const court = cloner(joueurs[0]);
    court.carriere = []; court.stats.matchs = 10; court.note = 60; court.ligne = 'A'; court.traits.pro = 0.8; court.traits.loyaute = 0;
    expect(probaReconversion(veteran)).toBeGreaterThan(probaReconversion(court) + 0.2);
    // tous très fidèles et expérimentés : la plupart deviennent entraîneurs
    for (const j of [...joueurs, ...autres]) {
      j.carriere = Array.from({ length: 10 }, (_, i) => ({ ...j.stats, saison: 2012 + i, matchs: 34, note: 81 }));
      j.traits.pro = 1.3; j.traits.loyaute = 1; j.ligne = 'M';
    }
    quitterClub(etat, etat.entraineurs![club.entraineur!], 'licencie');
    const partis = retirer(etat, [...joueurs, ...autres]);
    const coachs = reconversionsJoueurs(etat, partis);
    expect(coachs.length).toBeGreaterThan(10);
    expect(coachs.length).toBeLessThanOrEqual(30);
    for (const e of coachs) {
      const j = partis.find((x) => x.id === e.ancienJoueur!.joueur)!;
      expect(e.nomComplet).toBe(j.nomComplet);
      expect(e.nom).toBe(j.nom);
      expect(e.nationalite).toBe(j.nationalite);
      expect(e.age).toBe(j.age);
      expect(e.origine).toBe('ancien-joueur');
      expect(e.ancienJoueur).toMatchObject({ dernierClub: j.clubId, ligne: j.ligne, saisonRetraite: etat.saison });
      expect(e.ancienJoueur!.matchs).toBeGreaterThanOrEqual(340);
      expect(e.competence).toBeGreaterThanOrEqual(30);
      expect(e.competence).toBeLessThanOrEqual(72);
      expect(e.reputation).toBeGreaterThanOrEqual(10);
      expect(e.reputation).toBeLessThanOrEqual(50);
      expect(e.potentiel).toBeGreaterThan(e.competence);
    }
    // le dernier club, vacant, a nommé l'un de ses anciens joueurs
    const coach = etat.entraineurs![club.entraineur!];
    expect(coach.origine).toBe('ancien-joueur');
    expect(coach.ancienJoueur!.dernierClub).toBe(club.id);
    expect(etat.stats.entraineurs!.reconversions).toBe(coachs.length);
  });
});

describe('Panthéon', () => {
  it('sélectif : carrière modeste refusée, légende (même inventée) acceptée, petit club mené au titre accepté', () => {
    const etat = cloner(base);
    const modeste = synthetique(etat, { j: 450, v: 170, titres: titres('CDF', 1) });
    const legende = synthetique(etat, { j: 700, v: 380, titres: [...titres('L1', 8), ...titres('LDC', 2)], origine: 'nouveau' });
    const exploit = synthetique(etat, {
      j: 350, v: 175, titres: [...titres('L1', 3, true), ...titres('CDF', 1), ...titres('LE', 1)],
      distinctions: [1, 2, 3].map((i) => ({ saison: 2010 + i, type: 'annee-championnat' as const, comp: 'L1', club: 'fc-lorient' })),
    });
    // très belles carrières, mais pas exceptionnelles : admises avant le resserrement, refusées désormais
    const tresBon = synthetique(etat, { j: 760, v: 400, titres: [...titres('L1', 4), ...titres('LDC', 1), ...titres('LE', 2), ...titres('CDF', 2)] });
    const deuxExploits = synthetique(etat, { j: 900, v: 380, titres: [...titres('L1', 2, true), ...titres('LDC', 1)] });
    const court = synthetique(etat, { j: 250, v: 180, titres: titres('L1', 8) });
    const actifJeune = synthetique(etat, { j: 700, v: 400, titres: titres('L1', 8), statut: 'poste', retraite: undefined });
    actifJeune.periodes[0].saisonDebut = etat.saison - 5;
    expect(scoreCarriere(modeste)).toBeLessThan(65);
    expect(scoreCarriere(legende)).toBeGreaterThanOrEqual(130);
    expect(scoreCarriere(exploit)).toBeGreaterThanOrEqual(80);
    expect(scoreCarriere(exploit)).toBeLessThan(130);
    const entres = verifierPantheon(etat).map((e) => e.id);
    expect(entres).toContain(legende.id);
    expect(entres).toContain(exploit.id);
    expect(entres).not.toContain(modeste.id);
    expect(scoreCarriere(tresBon)).toBeGreaterThan(90);
    expect(entres).not.toContain(tresBon.id);
    expect(entres).not.toContain(deuxExploits.id);
    expect(entres).not.toContain(court.id); // moins de 300 matchs
    expect(entres).not.toContain(actifJeune.id); // actif depuis moins de 15 saisons
    expect(etat.pantheon).toEqual(entres);
    expect(legende.pantheon).toMatchObject({ saison: etat.saison });
    // définitif et sans doublon
    expect(verifierPantheon(etat)).toHaveLength(0);
    // ancien format de la carrière antérieure (valeurs estimées) : accepté, jamais compté
    const avant = synthetique(etat, { j: 100, v: 50, avant: { matchs: 2000, titres: 30 } });
    expect(scoreCarriere(avant)).toBeLessThan(10);
    expect(partDuPasse(avant)).toBe(0);
    expect(verifierPantheon(etat)).toHaveLength(0);
  });

  it('vraie carrière d’avant 2025 : une très grande entre à sa retraite, une moyenne non, un inventé peut toujours entrer', () => {
    const etat = cloner(base);
    // carrière à la Guardiola, retraité après trois saisons sans titre dans la partie
    const legendeReelle = synthetique(etat, {
      j: 120, v: 70, reel: true, origine: 'reel', avant: { matchs: 1050, championnats: 12, coupes: 6, ldc: 3, europe: 0, titres: 21 },
    });
    legendeReelle.periodes[0].saisonDebut = etat.saison - 2;
    // grande carrière (à la Mourinho) : il lui faut encore quelques titres dans la partie
    const tresGrande = synthetique(etat, { j: 120, v: 70, reel: true, origine: 'reel', avant: { matchs: 1150, championnats: 8, coupes: 4, ldc: 2, europe: 3 } });
    const tresGrandeTitree = synthetique(etat, {
      j: 150, v: 90, reel: true, origine: 'reel', avant: { matchs: 1150, championnats: 8, coupes: 4, ldc: 2, europe: 3 }, titres: [...titres('SA', 1), ...titres('CI', 2)],
      distinctions: [{ saison: 2010, type: 'annee-championnat' as const, comp: 'SA', club: 'fc-lorient' }],
    });
    // vrai entraîneur moyen : longue carrière, un championnat et deux coupes
    const moyen = synthetique(etat, { j: 200, v: 80, reel: true, origine: 'reel', avant: { matchs: 700, championnats: 1, coupes: 2, ldc: 0, europe: 0 } });
    // inventé sans passé, grande carrière dans la partie
    const invente = synthetique(etat, { j: 700, v: 380, titres: [...titres('L1', 8), ...titres('LDC', 2)], origine: 'nouveau' });
    // actif : la moitié des saisons d'avant 2025 (≈ 40 matchs chacune) compte pour les 15 saisons exigées
    const actifReel = synthetique(etat, {
      j: 120, v: 70, reel: true, origine: 'reel', statut: 'poste', retraite: undefined, avant: { matchs: 1050, championnats: 12, coupes: 6, ldc: 3, europe: 0 },
    });
    actifReel.periodes[0].saisonDebut = etat.saison - 2; // 3 saisons + 13 d'avant 2025
    const actifRecent = synthetique(etat, {
      j: 120, v: 70, reel: true, origine: 'reel', statut: 'poste', retraite: undefined, avant: { matchs: 400, championnats: 12, coupes: 6, ldc: 3, europe: 0 },
    });
    actifRecent.periodes[0].saisonDebut = etat.saison - 2; // 3 saisons + 5 d'avant 2025
    expect(saisonsPourLePantheon(etat, actifReel)).toBe(16);
    expect(saisonsPourLePantheon(etat, actifRecent)).toBe(8);
    expect(partDuPasse(legendeReelle)).toBeGreaterThan(100);
    expect(scoreCarriere(legendeReelle)).toBeGreaterThanOrEqual(PANTHEON_SCORE);
    expect(scoreCarriere(tresGrande)).toBeGreaterThan(100);
    expect(scoreCarriere(tresGrande)).toBeLessThan(PANTHEON_SCORE);
    expect(scoreCarriere(moyen)).toBeLessThan(50);
    const entres = verifierPantheon(etat).map((e) => e.id);
    expect(entres).toContain(legendeReelle.id);
    expect(entres).toContain(tresGrandeTitree.id);
    expect(entres).toContain(invente.id);
    expect(entres).not.toContain(tresGrande.id);
    expect(entres).not.toContain(moyen.id);
    expect(entres).toContain(actifReel.id);
    expect(entres).not.toContain(actifRecent.id);
    // la part du passé se voit dans les vues
    expect(classementHistorique(etat, { limite: 1000 }).find((l) => l.id === legendeReelle.id)?.passe).toBe(true);
    expect(classementHistorique(etat, { limite: 1000 }).find((l) => l.id === invente.id)?.passe).toBe(false);
    expect(pantheonVue(etat).find((m) => m.id === legendeReelle.id)?.passe).toBe(true);
    expect(ficheEntraineur(etat, legendeReelle.id)!.scorePasse).toBeGreaterThan(100);
  });

  it('le manager humain est éligible aux mêmes conditions (15 saisons pour un actif)', () => {
    const etat = cloner(base);
    const h = etat.entraineurs![etat.managers.moi.entraineur!];
    h.carriere = { j: 620, v: 360, n: 130, d: 130, bp: 1000, bc: 600 };
    h.titres = [...titres('L1', 8), ...titres('LDC', 2)];
    h.periodes[0].saisonDebut = etat.saison - 10;
    expect(verifierPantheon(etat)).toHaveLength(0);
    h.periodes[0].saisonDebut = etat.saison - 14;
    expect(verifierPantheon(etat).map((e) => e.id)).toEqual([h.id]);
    expect(etat.boite.some((m) => m.manager === 'moi' && m.categorie === 'presse' && m.sujet === 'Panthéon')).toBe(true);
  });

  it('compaction au-delà de 500 retraités : les plus anciens sans palmarès partent d’abord', () => {
    const etat = cloner(base);
    const deja = Object.values(etat.entraineurs!).filter((e) => e.statut === 'retraite').length;
    const anciens: Entraineur[] = [];
    for (let i = 0; i < MAX_RETRAITES + 40 - deja; i++) {
      const e = synthetique(etat, { j: 100, v: 40 });
      e.retraite = { saison: 2000 + (i % 20), age: 66 };
      anciens.push(e);
    }
    const titre = synthetique(etat, { j: 100, v: 40, titres: titres('CDF', 1) });
    titre.retraite = { saison: 1990, age: 66 };
    const supprimes = compacterEntraineurs(etat);
    expect(supprimes).toBe(41);
    expect(Object.values(etat.entraineurs!).filter((e) => e.statut === 'retraite').length).toBe(MAX_RETRAITES);
    expect(etat.entraineurs![titre.id]).toBeDefined();
    const restants = anciens.filter((e) => etat.entraineurs![e.id]).map((e) => e.retraite!.saison);
    const partis = anciens.filter((e) => !etat.entraineurs![e.id]).map((e) => e.retraite!.saison);
    expect(Math.max(...partis)).toBeLessThanOrEqual(Math.min(...restants));
  });
});
