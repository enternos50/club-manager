import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, CATEGORIES_BOITE, estDerby, messagesPour, type EtatJeu, type Match } from '../src/index';
import { compoAuto } from '../src/club/compo';
import { DELAI_PRESSE, EFFETS_PRESSE, presseJour } from '../src/presse';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const OM = 'olympique-de-marseille';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
});

const presse = (etat: EtatJeu) => messagesPour(etat, M).filter((m) => m.categorie === 'presse');

/** Essaie plusieurs graines (la conférence n'est pas systématique) jusqu'à obtenir une conférence. */
function avecConference(prepare: (etat: EtatJeu) => void): EtatJeu {
  for (let i = 0; i < 40; i++) {
    const etat = cloner(base);
    etat.graine = `${etat.graine}-p${i}`;
    prepare(etat);
    presseJour(etat);
    if (presse(etat).length) return etat;
  }
  throw new Error('aucune conférence générée');
}

function premierMatchContre(etat: EtatJeu, adv: string): Match {
  return Object.values(etat.matchs).filter((m) => (m.dom === PSG && m.ext === adv) || (m.ext === PSG && m.dom === adv)).sort((a, b) => a.jour - b.jour)[0];
}

/** Rend un match de PSG joué, avec un score donné (du point de vue de PSG) et des notes. */
function jouer(etat: EtatJeu, m: Match, pour: number, contre: number, notes: Record<string, number> = {}): void {
  const domPSG = m.dom === PSG;
  m.joue = true;
  m.score = domPSG ? [pour, contre] : [contre, pour];
  m.compos = { dom: compoAuto(etat, etat.clubs[m.dom]).titulaires, ext: compoAuto(etat, etat.clubs[m.ext]).titulaires };
  m.notes = {};
  for (const id of [...m.compos.dom, ...m.compos.ext]) m.notes[id] = notes[id] ?? 6.5;
  etat.jour = m.jour;
}

describe('conférences de presse', () => {
  it('« presse » fait partie des catégories de la boîte', () => {
    expect(CATEGORIES_BOITE).toContain('presse');
  });

  it('reconnaît les derbys', () => {
    expect(estDerby(PSG, OM)).toBe(true);
    expect(estDerby(OM, PSG)).toBe(true);
    expect(estDerby(PSG, 'arsenal')).toBe(false);
  });

  it('la veille d\'un derby, le journaliste pose une question avec trois réponses', () => {
    const etat = avecConference((e) => { e.jour = premierMatchContre(e, OM).jour - 1; });
    const [m] = presse(etat);
    expect(m.sujet).toContain('derby');
    expect(m.sujet).toContain('OM');
    expect(m.reponses).toHaveLength(3);
    expect(m.lu).toBe(false);
    expect(m.expediteur.length).toBeGreaterThan(3);
  });

  it('après une lourde défaite, la question porte sur le joueur le plus faible', () => {
    const etat = avecConference((e) => {
      const m = premierMatchContre(e, OM);
      const ids = compoAuto(e, e.clubs[PSG]).titulaires;
      jouer(e, m, 0, 4, { [ids[3]]: 3.9 });
    });
    const [m] = presse(etat);
    expect(m.sujet).toContain('défaite');
    expect(m.joueur).toBeDefined();
    expect(m.reponses!.map((r) => r.id).sort()).toEqual(['assume', 'critiquer', 'proteger']);
    const j = etat.joueurs[m.joueur!];
    expect(m.corps).toContain(j.nom);
  });

  it('une lourde victoire donne une question sur le héros du match', () => {
    const etat = avecConference((e) => {
      const m = premierMatchContre(e, OM);
      const ids = compoAuto(e, e.clubs[PSG]).titulaires;
      jouer(e, m, 4, 0, { [ids[9]]: 9.1 });
    });
    const [m] = presse(etat);
    expect(m.sujet).toContain('succès');
    expect(m.joueur).toBeDefined();
  });

  it('les réponses changent le moral de l\'équipe, du joueur concerné et la confiance de la direction', () => {
    const etat = avecConference((e) => {
      const m = premierMatchContre(e, OM);
      jouer(e, m, 0, 4);
    });
    const [m] = presse(etat);
    const j = etat.joueurs[m.joueur!];
    const autre = etat.clubs[PSG].effectif.map((id) => etat.joueurs[id]).find((x) => x.id !== j.id)!;
    j.moral = 60; autre.moral = 60;
    const conf = etat.managers[M].confiance;
    const res = appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'proteger' });
    expect(res.ok).toBe(true);
    expect(j.moral).toBe(60 + EFFETS_PRESSE.proteger.joueur + EFFETS_PRESSE.proteger.equipe);
    expect(autre.moral).toBe(60 + EFFETS_PRESSE.proteger.equipe);
    expect(etat.managers[M].confiance).toBeCloseTo(conf + EFFETS_PRESSE.proteger.direction, 5);
    // une seule réponse possible
    expect(appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'critiquer' }).ok).toBe(false);
    expect(m.reponseChoisie).toBe('proteger');
  });

  it('critiquer un joueur fait baisser son moral ; les effets restent modestes', () => {
    const etat = avecConference((e) => jouer(e, premierMatchContre(e, OM), 0, 4));
    const [m] = presse(etat);
    const j = etat.joueurs[m.joueur!];
    j.moral = 60;
    appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'critiquer' });
    expect(j.moral).toBeLessThan(60);
    for (const e of Object.values(EFFETS_PRESSE)) {
      expect(Math.abs(e.equipe)).toBeLessThanOrEqual(3);
      expect(Math.abs(e.joueur)).toBeLessThanOrEqual(10);
      expect(Math.abs(e.direction)).toBeLessThanOrEqual(1);
    }
  });

  it('au plus une conférence par semaine', () => {
    const etat = avecConference((e) => jouer(e, premierMatchContre(e, OM), 0, 4));
    expect(presse(etat)).toHaveLength(1);
    const jour = etat.jour;
    for (let k = 1; k < DELAI_PRESSE; k++) { etat.jour = jour + k; presseJour(etat); }
    expect(presse(etat)).toHaveLength(1);
  });

  it('une confiance exprimée fait peser une attente : un revers coûte plus à la direction', () => {
    const etat = avecConference((e) => { e.jour = premierMatchContre(e, OM).jour - 1; });
    const [m] = presse(etat);
    appliquerCommande(etat, M, { type: 'repondreMessage', message: m.id, reponse: 'confiant' });
    expect(etat.presse![M].pression).toBe(EFFETS_PRESSE.confiant.pression);
    const match = premierMatchContre(etat, OM);
    jouer(etat, match, 0, 2);
    const conf = etat.managers[M].confiance;
    presseJour(etat);
    expect(etat.managers[M].confiance).toBeLessThan(conf);
    expect(etat.presse![M].pression).toBe(0);
  });

  it('est déterministe', () => {
    const run = () => {
      const etat = cloner(base);
      etat.jour = premierMatchContre(etat, OM).jour - 1;
      presseJour(etat);
      return JSON.stringify(presse(etat).map((m) => [m.sujet, m.corps, m.reponses]));
    };
    expect(run()).toBe(run());
  });

  it('une ancienne sauvegarde sans suivi de presse fonctionne', () => {
    const etat = cloner(base);
    delete etat.presse;
    presseJour(etat);
    expect(etat.presse).toBeDefined();
  });

  it('les phrases varient : plusieurs formulations pour la même situation', () => {
    const corps = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const etat = cloner(base);
      etat.graine = `var-${i}`;
      etat.jour = premierMatchContre(etat, OM).jour - 1;
      presseJour(etat);
      for (const m of presse(etat)) corps.add(m.corps);
    }
    expect(corps.size).toBeGreaterThanOrEqual(2);
  });
});
