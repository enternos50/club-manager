import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, avancerJusqua, jourDe, messagesPour, type EtatJeu, type JeuneAcademie, type Joueur } from '../src/index';
import { academieDe, academieHebdo } from '../src/club/academie';
import { facteurPretJeune, propositionsPretJeune, rolePourClub } from '../src/club/pret-jeunes';
import { progressionHebdo } from '../src/joueurs/evolution';
import { cloner, moyenne, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
});

/** Jeune de test ajouté à l'académie du PSG. */
function jeune(etat: EtatJeu, id: string, p: Partial<JeuneAcademie> = {}): JeuneAcademie {
  const y: JeuneAcademie = {
    id, nom: `Jeune ${id}`, nomComplet: `Jeune ${id}`, nationalite: 'France', age: 17, ligne: 'M', postes: ['CM'],
    note: 60, plafond: 80, classe: 2, traits: { ...Object.values(etat.joueurs)[0].traits, pro: 1, physique: 1 },
    connaissance: 60, arrivee: 0, ...p,
  };
  academieDe(etat.clubs[PSG]).push(y);
  return y;
}

function commande(etat: EtatJeu, cmd: Parameters<typeof appliquerCommande>[2]) {
  return appliquerCommande(etat, M, cmd);
}

/** Demande un prêt et avance jusqu'aux réponses. */
function chercher(etat: EtatJeu, y: JeuneAcademie) {
  const res = commande(etat, { type: 'jeuneAcademie', jeune: y.id, action: 'chercherPret' });
  expect(res.ok, res.message).toBe(true);
  const reponse = y.recherchePret!.reponse;
  expect(reponse - etat.jour).toBeGreaterThanOrEqual(2);
  expect(reponse - etat.jour).toBeLessThanOrEqual(5);
  avancerJusqua(etat, reponse + 1);
}

describe('prêt des jeunes : recherche et propositions', () => {
  it('refuse les trop jeunes, les trop faibles et hors mercato', () => {
    const etat = cloner(base);
    etat.jour = jourDe(etat.saison, 7, 10);
    const petit = jeune(etat, 't-petit', { age: 16 });
    const faible = jeune(etat, 't-faible', { note: 45 });
    expect(commande(etat, { type: 'jeuneAcademie', jeune: petit.id, action: 'chercherPret' }).ok).toBe(false);
    expect(commande(etat, { type: 'jeuneAcademie', jeune: faible.id, action: 'chercherPret' }).ok).toBe(false);
    const ok = jeune(etat, 't-ok');
    etat.jour = jourDe(etat.saison, 10, 10);
    const hors = commande(etat, { type: 'jeuneAcademie', jeune: ok.id, action: 'chercherPret' });
    expect(hors.ok).toBe(false);
    expect(hors.message).toMatch(/mercato/);
  });

  it('2 à 4 clubs de D2 ou du bas de D1 répondent, avec un rôle cohérent et la part du salaire', () => {
    const etat = cloner(base);
    etat.jour = jourDe(etat.saison, 7, 10);
    const y = jeune(etat, 't-bon', { note: 63, plafond: 80 });
    chercher(etat, y);
    const props = y.recherchePret!.propositions!;
    expect(props.length).toBeGreaterThanOrEqual(2);
    expect(props.length).toBeLessThanOrEqual(4);
    for (const p of props) {
      const c = etat.clubs[p.club];
      expect(c.manager).toBeNull();
      expect(c.pays).toBe('FRA');
      expect(rolePourClub(etat, c, y.ligne, y.note)).toBe(p.role);
      expect(p.partSalaire).toBeGreaterThanOrEqual(0.5);
      expect(p.partSalaire).toBeLessThanOrEqual(1);
    }
    const msg = messagesPour(etat, M).find((m) => m.cle?.startsWith(`pret-jeune:${y.id}`))!;
    expect(msg.reponses!.length).toBe(props.length + 1);
  });

  it('un jeune trop juste reçoit 0 ou 1 proposition, avec un message explicatif', () => {
    let zero = 0, un = 0;
    for (let i = 0; i < 12; i++) {
      const etat = cloner(base);
      etat.jour = jourDe(etat.saison, 7, 10);
      const y = jeune(etat, `t-juste-${i}`, { note: 51, plafond: 70, ligne: 'A', postes: ['ST'] });
      const n = propositionsPretJeune(etat, etat.clubs[PSG], { ...y, recherchePret: { demande: etat.jour + i, reponse: 0 } }).length;
      expect(n).toBeLessThanOrEqual(1);
      if (n === 0) zero++; else un++;
      if (i === 0) {
        chercher(etat, y);
        if (!y.recherchePret) expect(messagesPour(etat, M).some((m) => m.sujet.startsWith('Pas de club pour'))).toBe(true);
      }
    }
    expect(zero + un).toBe(12);
  });

  it('accepter depuis la boîte : vrai joueur prêté au club, sorti de l\'académie ; refus possible', () => {
    const etat = cloner(base);
    etat.jour = jourDe(etat.saison, 7, 10);
    const y = jeune(etat, 't-accepte', { note: 63 });
    const autre = jeune(etat, 't-refuse', { note: 63, ligne: 'D', postes: ['CB'] });
    chercher(etat, y);
    commande(etat, { type: 'jeuneAcademie', jeune: autre.id, action: 'chercherPret' });
    avancerJusqua(etat, autre.recherchePret!.reponse + 1);
    const p = y.recherchePret!.propositions![0];
    const msg = messagesPour(etat, M).find((m) => m.cle?.startsWith(`pret-jeune:${y.id}`))!;
    const res = commande(etat, { type: 'repondreMessage', message: msg.id, reponse: `pretjeune:${p.club}` });
    expect(res.ok, res.message).toBe(true);
    expect(academieDe(etat.clubs[PSG]).some((x) => x.id === y.id)).toBe(false);
    const j = Object.values(etat.joueurs).find((x) => x.nom === y.nom)!;
    expect(j.clubId).toBe(p.club);
    expect(etat.clubs[p.club].effectif).toContain(j.id);
    expect(etat.clubs[PSG].effectif).not.toContain(j.id);
    expect(j.pret?.clubPreteur).toBe(PSG);
    expect(j.pret?.academie?.role).toBe(p.role);
    expect(j.pret?.fin).toBe(jourDe(etat.saison + 1, 6, 30));
    expect(j.contrat!.fin).toBe(etat.saison + 2);
    // refus des propositions du second
    expect(commande(etat, { type: 'jeuneAcademie', jeune: autre.id, action: 'refuserPret' }).ok).toBe(true);
    expect(autre.recherchePret).toBeUndefined();
  });

  it('les propositions expirent à la fermeture du mercato', () => {
    const etat = cloner(base);
    etat.jour = jourDe(etat.saison, 8, 20);
    const y = jeune(etat, 't-expire', { note: 63 });
    chercher(etat, y);
    expect(y.recherchePret?.propositions).toBeDefined();
    avancerJusqua(etat, jourDe(etat.saison, 9, 2));
    expect(y.recherchePret).toBeUndefined();
    expect(messagesPour(etat, M).find((m) => m.cle?.startsWith(`pret-jeune:${y.id}`))!.reponseChoisie).toBe('expire');
  });
});

describe('prêt des jeunes : progression selon le temps de jeu', () => {
  /** Gain moyen sur une saison de prêt (août à juin, 45 semaines) avec une part de temps de jeu fixée. */
  function gainPret(tempsJeu: number): number {
    const etat = cloner(base);
    etat.jour = jourDe(etat.saison, 8, 4);
    const ids: string[] = [];
    for (let i = 0; i < 40; i++) {
      const y = jeune(etat, `t-prog-${i}`);
      const res = commande(etat, { type: 'jeuneAcademie', jeune: y.id, action: 'chercherPret' });
      expect(res.ok).toBe(true);
      // proposition fictive dans un club de L2 : seul le mécanisme de progression est mesuré ici
      const l2 = Object.values(etat.clubs).find((c) => c.ligue === 'L2' && !c.manager)!.id;
      y.recherchePret!.propositions = [{ club: l2, role: 'titulaire', partSalaire: 1 }];
      const r = commande(etat, { type: 'jeuneAcademie', jeune: y.id, action: 'accepterPret', club: l2 });
      expect(r.ok, r.message).toBe(true);
      ids.push((r.donnees as { joueur: string }).joueur);
    }
    const debut = ids.map((id) => etat.joueurs[id].note);
    for (let s = 0; s < 45; s++) {
      for (const id of ids) etat.joueurs[id].tempsJeu = tempsJeu;
      progressionHebdo(etat);
      etat.jour += 7;
    }
    return moyenne(ids.map((id, i) => etat.joueurs[id].note - debut[i]));
  }

  function gainAcademie(reserve: boolean): number {
    const etat = cloner(base);
    etat.jour = jourDe(etat.saison, 8, 4);
    etat.clubs[PSG].academie = [];
    const ys = Array.from({ length: 40 }, (_, i) => jeune(etat, `t-aca-${i}`, { enPret: reserve }));
    for (let s = 0; s < 45; s++) { academieHebdo(etat); etat.jour += 7; }
    return moyenne(ys.map((y) => y.note - 60));
  }

  it('titulaire en prêt : nettement mieux que la réserve ; remplaçant peu utilisé : moins bien que rester', () => {
    const titulaire = gainPret(0.9);
    const rotation = gainPret(0.5);
    const remplacant = gainPret(0.12);
    const reserve = gainAcademie(true);
    const centre = gainAcademie(false);
    console.log(`progression sur une saison (60 → potentiel 80) : titulaire ${titulaire.toFixed(1)}, rotation ${rotation.toFixed(1)}, remplaçant ${remplacant.toFixed(1)}, réserve ${reserve.toFixed(1)}, centre ${centre.toFixed(1)}`);
    expect(titulaire).toBeGreaterThan(5.5);
    expect(titulaire).toBeLessThan(8.5);
    expect(titulaire).toBeGreaterThan(reserve * 1.15);
    expect(remplacant).toBeGreaterThan(1);
    expect(remplacant).toBeLessThan(2.8);
    expect(remplacant).toBeLessThan(centre);
    expect(rotation).toBeGreaterThan(remplacant);
    expect(rotation).toBeLessThan(titulaire);
    expect(facteurPretJeune(0)).toBeGreaterThan(0);
  });
});

describe('prêt des jeunes : une saison complète', () => {
  it('joue réellement, rapports mensuels, rappel en janvier possible, retour au 1er juillet avec message', () => {
    const etat = cloner(base);
    etat.jour = jourDe(etat.saison, 7, 20);
    avancerJusqua(etat, jourDe(etat.saison, 7, 20));
    const y = jeune(etat, 't-saison', { note: 64, plafond: 80 });
    const y2 = jeune(etat, 't-rappel', { note: 64, plafond: 80, ligne: 'D', postes: ['CB'] });
    chercher(etat, y);
    commande(etat, { type: 'jeuneAcademie', jeune: y2.id, action: 'chercherPret' });
    avancerJusqua(etat, Math.max(etat.jour, y2.recherchePret!.reponse + 1));
    const choisir = (x: JeuneAcademie): Joueur => {
      const p = [...x.recherchePret!.propositions!].sort((a, b) => (a.role === 'titulaire' ? 0 : 1) - (b.role === 'titulaire' ? 0 : 1))[0];
      const r = commande(etat, { type: 'jeuneAcademie', jeune: x.id, action: 'accepterPret', club: p.club });
      expect(r.ok, r.message).toBe(true);
      return etat.joueurs[(r.donnees as { joueur: string }).joueur];
    };
    const j = choisir(y);
    const j2 = choisir(y2);
    const role = j.pret!.academie!.role;
    const accueil = j.clubId!;
    const noteDebut = j.note;

    // hors mercato : pas de rappel
    avancerJusqua(etat, jourDe(etat.saison + 1, 1, 2));
    expect(j.pret).not.toBeNull();
    expect(j.stats.matchs).toBeGreaterThan(0);
    const suivis = messagesPour(etat, M).filter((m) => m.cle?.startsWith(`pret-jeune-suivi:${j.id}`));
    expect(suivis.length).toBeGreaterThanOrEqual(4);
    expect(suivis[0].corps).toMatch(/minutes/);
    // janvier : rappel du second
    expect(commande(etat, { type: 'rappelerPretJeune', joueur: j2.id }).ok).toBe(true);
    expect(j2.pret).toBeNull();
    expect(j2.clubId).toBe(PSG);
    expect(etat.clubs[PSG].effectif).toContain(j2.id);
    avancerJusqua(etat, jourDe(etat.saison + 1, 2, 10));
    expect(commande(etat, { type: 'rappelerPretJeune', joueur: j.id }).ok).toBe(false);

    const saison = etat.saison;
    avancerJusqua(etat, jourDe(saison + 1, 7, 2));
    expect(j.pret).toBeNull();
    expect(j.clubId).toBe(PSG);
    expect(etat.clubs[PSG].effectif).toContain(j.id);
    expect(messagesPour(etat, M).some((m) => m.cle === `pret-jeune-retour:${j.id}:${saison + 1}`)).toBe(true);
    const saisonPret = j.carriere.at(-1)!;
    console.log(`saison complète : rôle promis ${role} à ${accueil}, ${saisonPret.matchs} matchs, ${saisonPret.minutes} min, note ${noteDebut.toFixed(1)} → ${j.note.toFixed(1)}`);
    expect(saisonPret.clubId).toBe(accueil);
    // la promesse est tenue et la progression suit
    if (role === 'titulaire') { expect(saisonPret.minutes).toBeGreaterThan(1800); expect(j.note - noteDebut).toBeGreaterThan(3.5); }
    if (role === 'rotation') expect(saisonPret.minutes).toBeGreaterThan(800);
  });
});
