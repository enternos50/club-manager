import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, messagesADecider, nbNonLus, type EtatJeu } from '../src/index';
import { ajouterMessage } from '../src/boite';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
});

describe('messages à traiter', () => {
  it('garde les décisions après « tout lire », sans doublon ni politesses', () => {
    const etat = cloner(base);
    const joueur = etat.clubs[PSG].effectif[0];
    const msg = (reponses: string[]) => ajouterMessage(etat, {
      manager: M, categorie: 'joueur', expediteur: 'X', joueur, sujet: 's', corps: 'c', reponses: reponses.map((id) => ({ id, texte: id })),
    });
    msg(['chance']);
    const dernier = msg(['chance']);
    msg(['bravo']);
    appliquerCommande(etat, M, { type: 'toutLire' });
    expect(nbNonLus(etat, M)).toBe(0);
    expect([...messagesADecider(etat, M)]).toEqual([dernier.id]);
    expect(dernier.reponseChoisie).toBeUndefined();
    appliquerCommande(etat, M, { type: 'repondreMessage', message: dernier.id, reponse: 'chance' });
    expect(messagesADecider(etat, M).size).toBe(0);
  });
});
