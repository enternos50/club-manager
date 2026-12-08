import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, etatScouting, ficheEstimee, maxRecruteurs, messagesPour, NIVEAUX_RECRUTEUR, type EtatJeu } from '../src/index';
import { forceReference } from '../src/club/compo';
import { connaissanceDe } from '../src/joueurs/evolution';
import { interet, scoutingHebdo, scoutingMensuel } from '../src/scouting';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
});

function embaucher(etat: EtatJeu, niveau: number): string {
  const res = appliquerCommande(etat, M, { type: 'embaucherRecruteur', niveau });
  expect(res.ok).toBe(true);
  const sc = etatScouting(etat, M);
  return sc.recruteurs[sc.recruteurs.length - 1].id;
}

function semaines(etat: EtatJeu, n: number): void {
  for (let i = 0; i < n; i++) { etat.jour += 7; scoutingHebdo(etat); }
}

describe('recruteurs', () => {
  it('les coûts mensuels et les capacités augmentent avec le niveau', () => {
    for (let i = 1; i < NIVEAUX_RECRUTEUR.length; i++) {
      expect(NIVEAUX_RECRUTEUR[i].cout).toBeGreaterThan(NIVEAUX_RECRUTEUR[i - 1].cout);
      expect(NIVEAUX_RECRUTEUR[i].gain).toBeGreaterThan(NIVEAUX_RECRUTEUR[i - 1].gain);
      expect(NIVEAUX_RECRUTEUR[i].bruit).toBeLessThan(NIVEAUX_RECRUTEUR[i - 1].bruit);
    }
    expect(NIVEAUX_RECRUTEUR[3].cout * 12).toBeLessThan(3_000_000);
  });

  it('embauche, limite selon le service de recrutement, licenciement', () => {
    const etat = cloner(base);
    const club = etat.clubs[PSG];
    const max = maxRecruteurs(club);
    for (let i = 0; i < max; i++) embaucher(etat, 1);
    expect(appliquerCommande(etat, M, { type: 'embaucherRecruteur', niveau: 1 }).ok).toBe(false);
    expect(appliquerCommande(etat, M, { type: 'embaucherRecruteur', niveau: 9 }).ok).toBe(false);
    const id = etatScouting(etat, M).recruteurs[0].id;
    expect(appliquerCommande(etat, M, { type: 'licencierRecruteur', recruteur: id }).ok).toBe(true);
    expect(etatScouting(etat, M).recruteurs).toHaveLength(max - 1);
    expect(appliquerCommande(etat, M, { type: 'licencierRecruteur', recruteur: id }).ok).toBe(false);
  });

  it('le salaire mensuel est prélevé sur les finances du club', () => {
    const etat = cloner(base);
    embaucher(etat, 2);
    embaucher(etat, 3);
    const solde = etat.clubs[PSG].finances.solde;
    scoutingMensuel(etat);
    expect(solde - etat.clubs[PSG].finances.solde).toBe(NIVEAUX_RECRUTEUR[1].cout + NIVEAUX_RECRUTEUR[2].cout);
  });
});

describe('missions', () => {
  it('une mission de pays augmente la connaissance des joueurs de ce pays et se termine par un rapport', () => {
    const etat = cloner(base);
    const rec = embaucher(etat, 3);
    const brs = Object.values(etat.joueurs).filter((j) => j.nationalite === 'Brazil' && j.clubId !== PSG);
    expect(brs.length).toBeGreaterThan(10);
    const avant = new Map(brs.map((j) => [j.id, connaissanceDe(etat, PSG, j)]));
    const res = appliquerCommande(etat, M, { type: 'missionScouting', mission: { recruteur: rec, cible: { type: 'pays', valeur: 'Brazil' }, semaines: 4 } });
    expect(res.ok).toBe(true);
    semaines(etat, 3);
    expect(etatScouting(etat, M).missions).toHaveLength(1);
    expect(messagesPour(etat, M).some((m) => m.categorie === 'scouting' && m.sujet.startsWith('Rapport'))).toBe(false);
    semaines(etat, 1);
    const sc = etatScouting(etat, M);
    expect(sc.missions).toHaveLength(0);
    expect(sc.rapports).toHaveLength(1);
    expect(sc.rapports[0].joueurs.length).toBeGreaterThan(0);
    expect(sc.rapports[0].joueurs.length).toBeLessThanOrEqual(5);
    const mieux = brs.filter((j) => connaissanceDe(etat, PSG, j) > avant.get(j.id)!);
    expect(mieux.length).toBeGreaterThanOrEqual(10);
    for (const id of sc.rapports[0].joueurs) expect(etat.joueurs[id].nationalite).toBe('Brazil');
    const msg = messagesPour(etat, M).find((m) => m.categorie === 'scouting' && m.sujet.startsWith('Rapport'));
    expect(msg).toBeDefined();
    expect(msg!.corps).toContain('potentiel');
  });

  it('un seul recruteur par mission, durée et cibles validées', () => {
    const etat = cloner(base);
    const rec = embaucher(etat, 1);
    const ok = { recruteur: rec, cible: { type: 'ligue' as const, valeur: 'L1' }, semaines: 3 };
    expect(appliquerCommande(etat, M, { type: 'missionScouting', mission: ok }).ok).toBe(true);
    expect(appliquerCommande(etat, M, { type: 'missionScouting', mission: ok }).ok).toBe(false);
    const rec2 = embaucher(etat, 1);
    expect(appliquerCommande(etat, M, { type: 'missionScouting', mission: { ...ok, recruteur: rec2, semaines: 40 } }).ok).toBe(false);
    expect(appliquerCommande(etat, M, { type: 'missionScouting', mission: { ...ok, recruteur: rec2, cible: { type: 'ligue', valeur: 'XXX' } } }).ok).toBe(false);
    expect(appliquerCommande(etat, M, { type: 'missionScouting', mission: { ...ok, recruteur: rec2, cible: { type: 'pays' } } }).ok).toBe(false);
    const id = etatScouting(etat, M).missions[0].id;
    expect(appliquerCommande(etat, M, { type: 'annulerMission', mission: id }).ok).toBe(true);
    expect(etatScouting(etat, M).missions).toHaveLength(0);
  });

  it('le profil (poste, âge max, valeur max) filtre les joueurs examinés ; les jeunes à fort potentiel arrivent en tête', () => {
    const etat = cloner(base);
    const rec = embaucher(etat, 4);
    appliquerCommande(etat, M, { type: 'missionScouting', mission: { recruteur: rec, cible: { type: 'profil', ligne: 'A', ageMax: 21, valeurMax: 30e6 }, semaines: 2 } });
    semaines(etat, 2);
    const r = etatScouting(etat, M).rapports[0];
    expect(r.joueurs.length).toBeGreaterThan(0);
    const niveau = forceReference(etat, etat.clubs[PSG]);
    for (const id of r.joueurs) {
      const j = etat.joueurs[id];
      expect(j.ligne).toBe('A');
      expect(j.age).toBeLessThanOrEqual(21);
      expect(j.valeur).toBeLessThanOrEqual(30e6);
    }
    // le meilleur de la liste vaut mieux que la moyenne des candidats
    const tous = Object.values(etat.joueurs).filter((j) => j.ligne === 'A' && j.age <= 21 && j.valeur <= 30e6 && j.clubId !== PSG);
    const moy = tous.reduce((s, j) => s + interet(j, niveau), 0) / tous.length;
    expect(interet(etat.joueurs[r.joueurs[0]], niveau)).toBeGreaterThan(moy);
  });

  it('un meilleur recruteur fait plus progresser la connaissance', () => {
    const gain = (niveau: number) => {
      const etat = cloner(base);
      const rec = embaucher(etat, niveau);
      appliquerCommande(etat, M, { type: 'missionScouting', mission: { recruteur: rec, cible: { type: 'pays', valeur: 'Argentina' }, semaines: 2 } });
      const js = Object.values(etat.joueurs).filter((j) => j.nationalite === 'Argentina' && j.clubId !== PSG);
      const avant = js.map((j) => connaissanceDe(etat, PSG, j));
      semaines(etat, 2);
      return js.reduce((s, j, i) => s + connaissanceDe(etat, PSG, j) - avant[i], 0);
    };
    expect(gain(4)).toBeGreaterThan(gain(1));
  });

  it('les estimations deviennent plus précises avec la connaissance', () => {
    const etat = cloner(base);
    const j = Object.values(etat.joueurs).find((x) => x.clubId && x.clubId !== PSG && x.age <= 22)!;
    j.connaissance[PSG] = 10;
    const flou = ficheEstimee(etat, PSG, j);
    j.connaissance[PSG] = 95;
    const net = ficheEstimee(etat, PSG, j);
    expect(net.potMax - net.potMin).toBeLessThan(flou.potMax - flou.potMin);
    expect(net.noteMax - net.noteMin).toBeLessThan(flou.noteMax - flou.noteMin);
  });

  it('une piste chaude est signalée au plus une fois par mission', () => {
    const etat = cloner(base);
    const rec = embaucher(etat, 4);
    // un diamant brut : jeune, note moyenne, énorme potentiel
    const j = Object.values(etat.joueurs).find((x) => x.clubId && x.clubId !== PSG && x.ligne === 'M')!;
    j.age = 18; j.note = 60; j.plafond = 95; j.nationalite = 'Testland'; j.valeur = 1e6;
    appliquerCommande(etat, M, { type: 'missionScouting', mission: { recruteur: rec, cible: { type: 'pays', valeur: 'Testland' }, semaines: 3 } });
    semaines(etat, 3);
    const chauds = messagesPour(etat, M).filter((m) => m.sujet.startsWith('Piste chaude'));
    expect(chauds).toHaveLength(1);
    expect(chauds[0].lien).toBe(`joueur/${j.id}`);
  });

  it('suivre un joueur (shortlist)', () => {
    const etat = cloner(base);
    const j = Object.values(etat.joueurs).find((x) => x.clubId && x.clubId !== PSG)!;
    expect(appliquerCommande(etat, M, { type: 'suivreJoueur', joueur: j.id, suivre: true }).ok).toBe(true);
    expect(etatScouting(etat, M).suivis).toEqual([j.id]);
    appliquerCommande(etat, M, { type: 'suivreJoueur', joueur: j.id, suivre: true });
    expect(etatScouting(etat, M).suivis).toEqual([j.id]);
    appliquerCommande(etat, M, { type: 'suivreJoueur', joueur: j.id, suivre: false });
    expect(etatScouting(etat, M).suivis).toEqual([]);
    expect(appliquerCommande(etat, M, { type: 'suivreJoueur', joueur: 'zz', suivre: true }).ok).toBe(false);
  });

  it("est déterministe, et une ancienne sauvegarde sans scouting fonctionne", () => {
    const run = () => {
      const etat = cloner(base);
      delete etat.scouting;
      const rec = embaucher(etat, 2);
      appliquerCommande(etat, M, { type: 'missionScouting', mission: { recruteur: rec, cible: { type: 'ligue', valeur: 'PL' }, semaines: 3 } });
      semaines(etat, 3);
      return JSON.stringify(etatScouting(etat, M).rapports);
    };
    expect(run()).toBe(run());
  });
});
