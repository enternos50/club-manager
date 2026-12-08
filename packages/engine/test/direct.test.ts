import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, avancerJour, messagesPour, type EtatJeu } from '../src/index';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const OM = 'olympique-de-marseille';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
  base.clubs[PSG].finances.solde = 1e9;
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
