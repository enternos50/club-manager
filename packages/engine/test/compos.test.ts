import { describe, expect, it } from 'vitest';
import { appliquerCommande, type Commande, type EtatJeu } from '../src/index';
import { compoAuto } from '../src/club/compo';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const base = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'T', club: PSG }] });
const cmd = (etat: EtatJeu, c: Commande) => appliquerCommande(etat, 'm1', c);

describe('compositions enregistrées', () => {
  it('enregistrer, renommer, mettre à jour, charger, supprimer', () => {
    const etat = cloner(base);
    const t = etat.clubs[PSG].tactique;
    Object.assign(t, compoAuto(etat, etat.clubs[PSG]));
    t.auto = false;
    const onze = [...t.titulaires];
    expect(cmd(etat, { type: 'compoEnregistrer', nom: '  Équipe type ' }).ok).toBe(true);
    expect(t.compos![0].nom).toBe('Équipe type');
    expect(cmd(etat, { type: 'compoEnregistrer', nom: 'équipe TYPE' }).ok).toBe(false); // doublon
    const id = t.compos![0].id;

    // on change tout, puis on recharge
    expect(cmd(etat, { type: 'tactique', formation: '3-5-2', style: 'offensif' }).ok).toBe(true);
    cmd(etat, { type: 'echanger', a: t.titulaires[1], b: t.remplacants[0] });
    expect(cmd(etat, { type: 'compoCharger', id }).ok).toBe(true);
    expect(t.titulaires).toEqual(onze);
    expect(t.formation).toBe(t.compos![0].formation);
    expect(t.style).toBe(t.compos![0].style);

    expect(cmd(etat, { type: 'compoRenommer', id, nom: 'Coupe' }).ok).toBe(true);
    cmd(etat, { type: 'tactique', style: 'defensif' });
    expect(cmd(etat, { type: 'compoEnregistrer', nom: 'Coupe', id }).ok).toBe(true);
    expect(t.compos).toHaveLength(1);
    expect(t.compos![0].style).toBe('defensif');
    expect(cmd(etat, { type: 'compoSupprimer', id }).ok).toBe(true);
    expect(t.compos).toHaveLength(0);
  });

  it('au chargement, un joueur blessé ou parti est remplacé', () => {
    const etat = cloner(base);
    const club = etat.clubs[PSG];
    Object.assign(club.tactique, compoAuto(etat, club));
    club.tactique.auto = false;
    cmd(etat, { type: 'compoEnregistrer', nom: 'A' });
    const blesse = etat.joueurs[club.tactique.titulaires[5]];
    blesse.blessure = { type: 'test', jusqua: etat.jour + 20 } as never;
    const parti = etat.joueurs[club.tactique.titulaires[9]];
    club.effectif = club.effectif.filter((id) => id !== parti.id);
    parti.clubId = null as never;
    const res = cmd(etat, { type: 'compoCharger', id: club.tactique.compos![0].id });
    expect(res.ok).toBe(true);
    expect(res.message).toContain('remplacé');
    expect(club.tactique.titulaires).not.toContain(blesse.id);
    expect(club.tactique.titulaires).not.toContain(parti.id);
    expect(new Set(club.tactique.titulaires).size).toBe(11);
  });

  it('une ancienne sauvegarde sans compositions fonctionne', () => {
    const etat = cloner(base);
    delete etat.clubs[PSG].tactique.compos;
    expect(cmd(etat, { type: 'compoEnregistrer', nom: 'B' }).ok).toBe(true);
  });
});
