import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, idClubCree, type ClubCreeConfig, type EtatJeu } from '../src/index';
import { cloner, moyenne, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
let etatBase: EtatJeu;

beforeAll(() => {
  etatBase = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'Test', club: PSG }] });
});

describe('commandes du manager', () => {
  it('le manager humain contrôle son club', () => {
    expect(etatBase.clubs[PSG].manager).toBe('m1');
    expect(etatBase.managers.m1.objectif).not.toBeNull();
  });

  it('la composition doit compter 11 titulaires sans doublon', () => {
    const etat = cloner(etatBase);
    const ids = etat.clubs[PSG].effectif;
    expect(appliquerCommande(etat, 'm1', { type: 'compo', titulaires: ids.slice(0, 10), remplacants: [] }).ok).toBe(false);
    expect(appliquerCommande(etat, 'm1', { type: 'compo', titulaires: [...ids.slice(0, 10), ids[0]], remplacants: [] }).ok).toBe(false);
    const res = appliquerCommande(etat, 'm1', { type: 'compo', titulaires: ids.slice(0, 11), remplacants: ids.slice(11, 18) });
    expect(res.ok).toBe(true);
    expect(etat.clubs[PSG].tactique.titulaires).toEqual(ids.slice(0, 11));
  });

  it("refuse un joueur d'un autre club dans la composition", () => {
    const etat = cloner(etatBase);
    const ids = etat.clubs[PSG].effectif.slice(0, 10);
    const autre = etat.clubs['olympique-de-marseille'].effectif[0];
    expect(appliquerCommande(etat, 'm1', { type: 'compo', titulaires: [...ids, autre], remplacants: [] }).ok).toBe(false);
  });

  it('échange un titulaire et un remplaçant', () => {
    const etat = cloner(etatBase);
    const ids = etat.clubs[PSG].effectif;
    appliquerCommande(etat, 'm1', { type: 'compo', titulaires: ids.slice(0, 11), remplacants: ids.slice(11, 18) });
    const res = appliquerCommande(etat, 'm1', { type: 'echanger', a: ids[3], b: ids[12] });
    expect(res.ok).toBe(true);
    expect(etat.clubs[PSG].tactique.titulaires[3]).toBe(ids[12]);
    expect(etat.clubs[PSG].tactique.remplacants).toContain(ids[3]);
  });

  it('la prolongation renvoie une réponse avec un message', () => {
    const etat = cloner(etatBase);
    const j = etat.joueurs[etat.clubs[PSG].effectif[5]];
    const bas = appliquerCommande(etat, 'm1', { type: 'prolonger', joueur: j.id, salaire: 10_000, duree: 3 });
    expect(bas.ok).toBe(false);
    expect(bas.message.length).toBeGreaterThan(5);
    const etat2 = cloner(etatBase);
    const j2 = etat2.joueurs[j.id];
    const haut = appliquerCommande(etat2, 'm1', { type: 'prolonger', joueur: j2.id, salaire: (j2.contrat!.salaire) * 4, duree: 4 });
    expect(haut.ok).toBe(true);
    expect(etat2.joueurs[j2.id].contrat!.fin).toBe(etat2.saison + 4);
  });

  it('prolonger ne raccourcit jamais un contrat', () => {
    const etat = cloner(etatBase);
    const j = etat.joueurs[etat.clubs[PSG].effectif[5]];
    j.contrat!.fin = etat.saison + 3;
    const res = appliquerCommande(etat, 'm1', { type: 'prolonger', joueur: j.id, salaire: j.contrat!.salaire * 4, duree: 1 });
    expect(res.ok).toBe(false);
    expect(j.contrat!.fin).toBe(etat.saison + 3);
  });

  it('une offre de prolongation trop basse se discute avant la rupture', () => {
    const etat = cloner(etatBase);
    const j = etat.joueurs[etat.clubs[PSG].effectif[5]];
    j.moral = 80; j.tempsJeu = 0.8;
    const proposer = (salaire: number) => appliquerCommande(etat, 'm1', { type: 'prolonger', joueur: j.id, salaire, duree: 3 });
    const d = proposer(10_000).donnees as { type: string; salaire: number };
    expect(d.type).toBe('contre');
    // sa demande reste acceptable après un premier refus
    expect(proposer(d.salaire).ok).toBe(true);
    const etat2 = cloner(etatBase);
    const j2 = etat2.joueurs[j.id];
    j2.moral = 80; j2.tempsJeu = 0.8;
    for (let i = 0; i < 2; i++) appliquerCommande(etat2, 'm1', { type: 'prolonger', joueur: j2.id, salaire: 10_000, duree: 3 });
    expect(j2.refusNegociationJusqua).toBeGreaterThan(etat2.jour);
  });

  it('mise en vente et au prêt', () => {
    const etat = cloner(etatBase);
    const id = etat.clubs[PSG].effectif[20];
    expect(appliquerCommande(etat, 'm1', { type: 'mettreEnVente', joueur: id, enVente: true, prix: 5e6 }).ok).toBe(true);
    expect(etat.joueurs[id].enVente).toBe(true);
    expect(etat.joueurs[id].prixVente).toBe(5e6);
    expect(appliquerCommande(etat, 'm1', { type: 'mettreEnPret', joueur: id, enPret: true }).ok).toBe(true);
    expect(etat.joueurs[id].enPret).toBe(true);
  });

  it("l'amélioration d'une installation coûte de l'argent", () => {
    const etat = cloner(etatBase);
    const club = etat.clubs[PSG];
    club.finances.solde = 500e6;
    const avant = club.installations.medical;
    const res = appliquerCommande(etat, 'm1', { type: 'installation', installation: 'medical' });
    if (avant >= 5) { expect(res.ok).toBe(false); return; }
    expect(res.ok).toBe(true);
    expect(club.installations.medical).toBe(avant + 1);
    expect(club.finances.solde).toBeLessThan(500e6);
  });

  it('une offre pour un joueur se dépose pendant le mercato', () => {
    const etat = cloner(etatBase);
    const cible = etat.joueurs[etat.clubs['fc-nantes'].effectif[0]];
    const res = appliquerCommande(etat, 'm1', { type: 'offre', offre: { joueur: cible.id, type: 'transfert', montant: cible.valeur, salaire: 2e6, duree: 3 } });
    expect(res.ok).toBe(true);
    expect(etat.offres.some((o) => o.joueur === cible.id && o.acheteur === PSG)).toBe(true);
  });
});

describe('Créer mon club', () => {
  const clubCree = (manager: string, remplace: string, nom: string): ClubCreeConfig => ({
    manager, remplace, nom, court: nom.slice(0, 3).toUpperCase(), ville: 'Ville', couleurs: ['#123456', '#FFFFFF'],
    logo: { forme: 'blason', couleurs: ['#123456'], symbole: 'etoile' },
    maillots: { domicile: { couleurs: ['#123456', '#FFFFFF'], motif: 'rayures' }, exterieur: { couleurs: ['#FFFFFF', '#123456'], motif: 'uni' } },
    stade: { nom: 'Stade Test', capacite: 15000 },
  });

  it('remplace un club réel, effectif inventé de niveau moyen, joueurs du club remplacé libres', () => {
    const etat = nouvellePartie({
      mode: 'multi', niveauClubCree: 'moyen',
      managers: [{ id: 'a', nom: 'A' }, { id: 'b', nom: 'B' }],
      clubsCrees: [clubCree('a', 'fc-lorient', 'Alpha FC'), clubCree('b', 'stade-brestois', 'Beta FC')],
    });
    expect(etat.clubs['fc-lorient']).toBeUndefined();
    const a = etat.clubs[idClubCree(clubCree('a', 'fc-lorient', 'Alpha FC'))];
    const b = etat.clubs[idClubCree(clubCree('b', 'stade-brestois', 'Beta FC'))];
    expect(a.ligue).toBe('L1');
    expect(a.manager).toBe('a');
    const notes = (id: string) => etat.clubs[id].effectif.map((j) => Math.round(etat.joueurs[j].note)).sort((x, y) => y - x);
    expect(notes(a.id)).toEqual(notes(b.id));
    expect(moyenne(notes(a.id).slice(0, 11))).toBeGreaterThan(70);
    expect(moyenne(notes(a.id).slice(0, 11))).toBeLessThan(74.5);
    expect(a.effectif.every((id) => etat.joueurs[id].genere)).toBe(true);
    // les noms diffèrent
    expect(a.effectif.map((id) => etat.joueurs[id].nom)).not.toEqual(b.effectif.map((id) => etat.joueurs[id].nom));
    const anciens = Object.values(etat.joueurs).filter((j) => !j.clubId && !j.genere);
    expect(anciens.length).toBeGreaterThan(40);
  });
});
