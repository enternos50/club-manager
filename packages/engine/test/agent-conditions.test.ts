import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { creerPartie } from '../src/index';
import { ajouterMessage, repondre } from '../src/boite';

it('« Envoie-moi ses conditions » : l’agent répond avec salaire et indemnité', () => {
  const e = creerPartie(JSON.parse(readFileSync('data/base-2025-26.json', 'utf8')), { mode: 'solo', managers: [{ id: 'moi', nom: 'Moi', club: 'paris-saint-germain' }] });
  const j = Object.values(e.joueurs).find((x) => x.clubId && x.clubId !== 'paris-saint-germain')!;
  const m = ajouterMessage(e, { manager: 'moi', categorie: 'recrutement', expediteur: 'Agent', joueur: j.id, sujet: 'x', corps: 'x', reponses: [{ id: 'conditions', texte: 'Envoie-moi ses conditions' }] });
  expect(repondre(e, 'moi', m.id, 'conditions').ok).toBe(true);
  const reponse = e.boite!.find((x) => x.sujet === `Les conditions de ${j.nom}`);
  expect(reponse?.corps).toContain('par an');
  expect(reponse?.corps).toContain(e.clubs[j.clubId!].nom);
});
