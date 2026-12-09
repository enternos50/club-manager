import { describe, expect, it } from 'vitest';
import { compoAuto, lignesDesTitulaires, titulariser } from '../src/club/compo';
import { repondre } from '../src/boite';
import { cloner, nouvellePartie } from './aide';

const base = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'T', club: 'paris-saint-germain' }] });

describe('ajouter un joueur à la composition', () => {
  it('le place à sa ligne, à la place du moins bon, et le remplacé va sur le banc', () => {
    const etat = cloner(base);
    const club = etat.clubs['paris-saint-germain'];
    Object.assign(club.tactique, compoAuto(etat, club));
    const remplacant = club.effectif.map((id) => etat.joueurs[id]).find((j) => j.ligne !== 'G' && !club.tactique.titulaires.includes(j.id))!;
    const res = titulariser(etat, club, remplacant.id);
    expect(res.ok).toBe(true);
    const k = club.tactique.titulaires.indexOf(remplacant.id);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(lignesDesTitulaires(club.tactique.formation)[k]).toBe(remplacant.ligne);
    expect(new Set(club.tactique.titulaires).size).toBe(11);
    expect(club.tactique.remplacants).not.toContain(remplacant.id);
    expect(club.tactique.auto).toBe(false);
  });

  it('refuse un joueur blessé', () => {
    const etat = cloner(base);
    const club = etat.clubs['paris-saint-germain'];
    const j = etat.joueurs[club.effectif[3]];
    j.blessure = { type: 'test', jusqua: etat.jour + 10 } as never;
    expect(titulariser(etat, club, j.id).ok).toBe(false);
  });

  it('la réponse « Ajouter à la composition » d\'une plainte titularise le joueur', () => {
    const etat = cloner(base);
    const club = etat.clubs['paris-saint-germain'];
    Object.assign(club.tactique, compoAuto(etat, club));
    const j = club.effectif.map((id) => etat.joueurs[id]).find((x) => x.ligne !== 'G' && !club.tactique.titulaires.includes(x.id))!;
    (etat.boite ??= []).push({ id: 'x1', manager: 'm1', jour: etat.jour, lu: false, categorie: 'joueur', expediteur: j.nom, joueur: j.id, cle: `temps:${j.id}`, sujet: 's', corps: 'c', reponses: [{ id: 'titulariser', texte: 'Ajouter à la composition' }] });
    const res = repondre(etat, 'm1', 'x1', 'titulariser');
    expect(res.ok).toBe(true);
    expect(club.tactique.titulaires).toContain(j.id);
  });
});
