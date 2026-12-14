import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, avancerJour, messagesPour, type EtatJeu } from '../src/index';
import { deposerOffre } from '../src/marche/offres';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const OM = 'olympique-de-marseille';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
  base.clubs[PSG].finances.solde = 1e9;
  base.clubs[PSG].finances.budgetSalarial += 1e8; // assez de marge pour les salaires proposés plus bas
});

/** Dépose une offre pour le dernier joueur de l'OM et renvoie son identifiant. */
function offrir(etat: EtatJeu, montant: number): string {
  const joueur = etat.clubs[OM].effectif.map((id) => etat.joueurs[id]).sort((a, b) => a.note - b.note)[0].id;
  const res = appliquerCommande(etat, M, { type: 'offre', offre: { joueur, type: 'transfert', montant, salaire: 1e6, duree: 3 } });
  expect(res.ok, res.message).toBe(true);
  return (res.donnees as { offre: string }).offre;
}
const offre = (etat: EtatJeu, id: string) => etat.offres.find((o) => o.id === id)!;
/** Passe les jours tant que l'interlocuteur demande à patienter. */
function attendre(etat: EtatJeu, id: string): void {
  for (let i = 0; i < 10 && offre(etat, id).reflexion && ['attente_club', 'attente_joueur'].includes(offre(etat, id).statut); i++) avancerJour(etat);
}

describe('négociation en direct', () => {
  it('achat : le club répond tout de suite, puis le joueur, jusqu\'à la signature', () => {
    const etat = cloner(base);
    const id = offrir(etat, 1000);
    appliquerCommande(etat, M, { type: 'discuter', offre: id, action: 'proposer' });
    attendre(etat, id);
    expect(offre(etat, id).statut).toBe('contre_club');
    appliquerCommande(etat, M, { type: 'discuter', offre: id, action: 'accepter' });
    expect(offre(etat, id).statut).toBe('attente_joueur');
    appliquerCommande(etat, M, { type: 'discuter', offre: id, action: 'proposer', salaire: 3e7, duree: 3 });
    expect(offre(etat, id).statut).toBe('conclue');
    expect(etat.joueurs[offre(etat, id).joueur].clubId).toBe(PSG);
    expect(messagesPour(etat, M).some((m) => m.sujet.endsWith('a signé !'))).toBe(true);
  });

  it('le club perd patience devant des offres dérisoires', () => {
    const etat = cloner(base);
    const id = offrir(etat, 1000);
    for (let i = 0; i < 2; i++) { appliquerCommande(etat, M, { type: 'discuter', offre: id, action: 'proposer' }); attendre(etat, id); }
    expect(offre(etat, id).statut).toBe('refusee');
  });

  it('vente : l\'acheteur monte son prix sans dépasser son plafond', () => {
    const etat = cloner(base);
    const joueur = etat.clubs[PSG].effectif[0];
    etat.offres.push({ id: 'o999', joueur, acheteur: OM, vendeur: PSG, type: 'transfert', montant: 1e6, salaire: 1e6, duree: 3, tempsDeJeu: 'titulaire', pret: null, statut: 'attente_club', creee: etat.jour, decision: etat.jour + 3, contreMontant: null, contreSalaire: null, echanges: 0, journal: [] });
    etat.clubs[OM].finances.solde = 5e8;
    etat.joueurs[joueur].valeur = 10e6;
    appliquerCommande(etat, M, { type: 'discuter', offre: 'o999', action: 'proposer', montant: 14e6 });
    const o = offre(etat, 'o999');
    expect(o.montant).toBeGreaterThan(1e6);
    expect(o.montant).toBeLessThanOrEqual(14e6);
  });
});

describe('après un transfert', () => {
  it('le club vendeur ne cherche pas à racheter le joueur', () => {
    const etat = cloner(base);
    const id = offrir(etat, 1000);
    appliquerCommande(etat, M, { type: 'discuter', offre: id, action: 'proposer' });
    attendre(etat, id);
    appliquerCommande(etat, M, { type: 'discuter', offre: id, action: 'accepter' });
    appliquerCommande(etat, M, { type: 'discuter', offre: id, action: 'proposer', salaire: 3e7, duree: 3 });
    const joueur = offre(etat, id).joueur;
    expect(etat.joueurs[joueur].ancienClub?.club).toBe(OM);
    etat.joueurs[joueur].enVente = true;
    etat.joueurs[joueur].prixVente = 1000;
    for (let i = 0; i < 40; i++) {
      avancerJour(etat);
      expect(etat.offres.some((o) => o.joueur === joueur && o.acheteur === OM && o.vendeur === PSG)).toBe(false);
    }
  });
});

describe('clubs intéressés par un de mes joueurs', () => {
  it('3 à la fois, 6 par mercato, jamais deux fois le même', () => {
    const etat = cloner(base);
    const joueur = etat.clubs[PSG].effectif[0];
    const clubs = Object.keys(etat.clubs).filter((c) => c !== PSG).slice(0, 8);
    for (const c of clubs) etat.clubs[c].finances.solde = 1e9;
    const proposer = (c: string) => deposerOffre(etat, c, { joueur, type: 'transfert', montant: 1e6, salaire: 1e6, duree: 3 });
    const refuser = () => { for (const o of etat.offres) if (o.joueur === joueur) o.statut = 'refusee'; };
    for (const c of clubs.slice(0, 3)) expect(typeof proposer(c)).toBe('object');
    expect(typeof proposer(clubs[3])).toBe('string');
    refuser();
    expect(typeof proposer(clubs[0])).toBe('string');
    for (const c of clubs.slice(3, 6)) expect(typeof proposer(c)).toBe('object');
    refuser();
    expect(typeof proposer(clubs[6])).toBe('string');
  });
});
