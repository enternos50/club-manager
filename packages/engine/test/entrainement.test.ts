import { beforeAll, describe, expect, it } from 'vitest';
import { appliquerCommande, attribut, attributsCarte, forceEquipe, mettreAJourPartie, type EtatJeu, type Joueur } from '../src/index';
import { BONUS_TACTIQUE_MAX, BORNE_BONUS, entrainementHebdo, PROGRAMMES } from '../src/club/entrainement';
import { facteurRisque } from '../src/joueurs/blessures';
import { recuperationJour } from '../src/joueurs/evolution';
import { cloner, nouvellePartie } from './aide';

const PSG = 'paris-saint-germain';
const M = 'm1';
let base: EtatJeu;

beforeAll(() => {
  base = nouvellePartie({ mode: 'solo', managers: [{ id: M, nom: 'Test', club: PSG }] });
});

const effectif = (etat: EtatJeu): Joueur[] => etat.clubs[PSG].effectif.map((id) => etat.joueurs[id]);

/** Fait passer n semaines d'entraînement. */
function semaines(etat: EtatJeu, n: number): void {
  for (let i = 0; i < n; i++) { etat.jour += 7; entrainementHebdo(etat); }
}

describe('entraînement : programme', () => {
  it("l'équilibré est le programme par défaut et ne change aucun attribut", () => {
    const etat = cloner(base);
    expect(etat.clubs[PSG].tactique.programme ?? 'equilibre').toBe('equilibre');
    semaines(etat, 30);
    expect(effectif(etat).every((j) => !j.bonusAttributs)).toBe(true);
  });

  it('la commande change le programme et refuse un programme inconnu', () => {
    const etat = cloner(base);
    expect(appliquerCommande(etat, M, { type: 'programme', programme: 'finition' }).ok).toBe(true);
    expect(etat.clubs[PSG].tactique.programme).toBe('finition');
    // @ts-expect-error programme invalide volontaire
    expect(appliquerCommande(etat, M, { type: 'programme', programme: 'danse' }).ok).toBe(false);
  });

  it('chaque programme fait monter les bons attributs, avec des gains modestes et bornés', () => {
    const cas: ['physique' | 'finition' | 'defense' | 'technique', string][] = [
      ['physique', 'PHY'], ['finition', 'TIR'], ['defense', 'DEF'], ['technique', 'DRI'],
    ];
    for (const [programme, cle] of cas) {
      const etat = cloner(base);
      appliquerCommande(etat, M, { type: 'programme', programme });
      const champ = effectif(etat).filter((j) => j.ligne !== 'G');
      const avant = new Map(champ.map((j) => [j.id, attribut(j, cle as 'PHY')]));
      semaines(etat, 46);
      const gains = champ.map((j) => attribut(j, cle as 'PHY') - avant.get(j.id)!);
      const moyenne = gains.reduce((a, b) => a + b, 0) / gains.length;
      expect(moyenne).toBeGreaterThan(0.4);
      expect(moyenne).toBeLessThan(4);
      for (const j of champ) expect(Math.abs(j.bonusAttributs?.[cle] ?? 0)).toBeLessThanOrEqual(BORNE_BONUS);
    }
  });

  it('les bonus restent bornés à ±6 même après des années de travail avec un focus', () => {
    const etat = cloner(base);
    appliquerCommande(etat, M, { type: 'programme', programme: 'finition' });
    const j = effectif(etat).find((x) => x.ligne === 'A')!;
    j.age = 18;
    appliquerCommande(etat, M, { type: 'focus', joueur: j.id, attribut: 'TIR' });
    semaines(etat, 300);
    expect(j.bonusAttributs!.TIR).toBeLessThanOrEqual(BORNE_BONUS);
    expect(j.bonusAttributs!.TIR).toBeGreaterThan(2.5);
  });

  it("l'ancien acquis s'oublie progressivement quand on arrête de travailler", () => {
    const etat = cloner(base);
    appliquerCommande(etat, M, { type: 'programme', programme: 'physique' });
    semaines(etat, 40);
    const j = effectif(etat).find((x) => x.ligne === 'D')!;
    const pic = j.bonusAttributs!.PHY;
    appliquerCommande(etat, M, { type: 'programme', programme: 'equilibre' });
    semaines(etat, 40);
    expect(j.bonusAttributs?.PHY ?? 0).toBeLessThan(pic * 0.7);
  });

  it('énergie : le repos récupère plus que l\'équilibré, le physique moins', () => {
    const rec = (programme: 'repos' | 'equilibre' | 'physique') => {
      const etat = cloner(base);
      appliquerCommande(etat, M, { type: 'programme', programme });
      const j = effectif(etat)[0];
      j.energie = 50;
      recuperationJour(etat);
      return j.energie;
    };
    expect(rec('repos')).toBeGreaterThan(rec('equilibre'));
    expect(rec('equilibre')).toBeGreaterThan(rec('physique'));
  });

  it('risque de blessure : physique > équilibré > repos', () => {
    const risque = (programme: 'repos' | 'equilibre' | 'physique') => {
      const etat = cloner(base);
      appliquerCommande(etat, M, { type: 'programme', programme });
      return facteurRisque(etat, effectif(etat)[0]);
    };
    expect(risque('physique')).toBeGreaterThan(risque('equilibre'));
    expect(risque('equilibre')).toBeGreaterThan(risque('repos'));
    expect(PROGRAMMES.physique.risque).toBeLessThan(1.3);
  });

  it('la forme remonte pendant une semaine de repos', () => {
    const etat = cloner(base);
    appliquerCommande(etat, M, { type: 'programme', programme: 'repos' });
    const j = effectif(etat)[0];
    j.forme = 0;
    semaines(etat, 3);
    expect(j.forme).toBeGreaterThan(0.3);
  });

  it("le travail tactique donne jusqu'à +0,5 de force d'équipe et s'estompe ensuite", () => {
    const etat = cloner(base);
    const t = etat.clubs[PSG].tactique;
    const f = () => forceEquipe(etat, t.titulaires.length === 11 ? t.titulaires : effectif(etat).slice(0, 11).map((j) => j.id), t.formation, t.style);
    const avant = f();
    appliquerCommande(etat, M, { type: 'programme', programme: 'tactique' });
    semaines(etat, 1);
    expect(t.bonusTactique).toBe(0.25);
    semaines(etat, 3);
    expect(t.bonusTactique).toBe(BONUS_TACTIQUE_MAX);
    const apres = f();
    t.bonusTactique = 0;
    const sans = f();
    t.bonusTactique = BONUS_TACTIQUE_MAX;
    expect(apres.att - sans.att).toBeCloseTo(0.5, 5);
    expect(apres.def - sans.def).toBeCloseTo(0.5, 5);
    expect(avant.att).toBeLessThanOrEqual(sans.att + 0.5);
    appliquerCommande(etat, M, { type: 'programme', programme: 'equilibre' });
    semaines(etat, 2);
    expect(t.bonusTactique).toBe(0);
  });
});

describe('entraînement : focus individuel', () => {
  it('le focus fait progresser un attribut, plus vite chez un jeune que chez un vétéran', () => {
    const etat = cloner(base);
    const [jeune, vieux] = effectif(etat).filter((j) => j.ligne === 'M');
    jeune.age = 18; vieux.age = 33;
    jeune.traits.pro = 1; vieux.traits.pro = 1;
    appliquerCommande(etat, M, { type: 'focus', joueur: jeune.id, attribut: 'PAS' });
    appliquerCommande(etat, M, { type: 'focus', joueur: vieux.id, attribut: 'PAS' });
    semaines(etat, 30);
    expect(jeune.bonusAttributs!.PAS).toBeGreaterThan(vieux.bonusAttributs!.PAS * 2);
    expect(vieux.bonusAttributs!.PAS).toBeGreaterThan(0);
    expect(etat.joueurs[jeune.id].gainSaison!.total).toBeGreaterThan(0);
  });

  it("refuse un attribut inconnu et supprime le focus avec null", () => {
    const etat = cloner(base);
    const j = effectif(etat).find((x) => x.ligne === 'A')!;
    expect(appliquerCommande(etat, M, { type: 'focus', joueur: j.id, attribut: 'PLO' }).ok).toBe(false);
    expect(appliquerCommande(etat, M, { type: 'focus', joueur: j.id, attribut: 'TIR' }).ok).toBe(true);
    expect(j.focus).toBe('TIR');
    expect(appliquerCommande(etat, M, { type: 'focus', joueur: j.id, attribut: null }).ok).toBe(true);
    expect(j.focus).toBeNull();
    const g = effectif(etat).find((x) => x.ligne === 'G')!;
    expect(appliquerCommande(etat, M, { type: 'focus', joueur: g.id, attribut: 'REF' }).ok).toBe(true);
  });

  it("le bonus est pris en compte par les attributs de carte (clé de cache comprise)", () => {
    const etat = cloner(base);
    const j = effectif(etat).find((x) => x.ligne === 'A')!;
    const avant = attributsCarte(j).valeurs.find(([c]) => c === 'TIR')![1];
    j.bonusAttributs = { TIR: 4 };
    const apres = attributsCarte(j).valeurs.find(([c]) => c === 'TIR')![1];
    expect(apres - avant).toBe(4);
    j.bonusAttributs = { TIR: -2 };
    expect(attributsCarte(j).valeurs.find(([c]) => c === 'TIR')![1] - avant).toBe(-2);
  });

  it("l'entraînement ne touche pas les clubs de l'ordinateur", () => {
    const etat = cloner(base);
    semaines(etat, 20);
    const autres = Object.values(etat.joueurs).filter((j) => j.clubId && j.clubId !== PSG);
    expect(autres.every((j) => !j.bonusAttributs)).toBe(true);
  });
});

describe('entraînement : déterminisme et anciennes sauvegardes', () => {
  it('deux parties identiques donnent exactement les mêmes bonus', () => {
    const run = () => {
      const etat = cloner(base);
      appliquerCommande(etat, M, { type: 'programme', programme: 'technique' });
      appliquerCommande(etat, M, { type: 'focus', joueur: effectif(etat)[3].id, attribut: 'DRI' });
      semaines(etat, 25);
      return JSON.stringify(effectif(etat).map((j) => [j.id, j.bonusAttributs, j.gainSaison]));
    };
    expect(run()).toBe(run());
  });

  it('une sauvegarde sans programme ni bonus se charge avec les valeurs par défaut', () => {
    const etat = cloner(base);
    for (const c of Object.values(etat.clubs)) { delete c.tactique.programme; delete c.tactique.bonusTactique; delete c.academie; }
    for (const j of Object.values(etat.joueurs)) { delete j.bonusAttributs; delete j.focus; delete j.gainSaison; }
    delete etat.scouting; delete etat.presse;
    mettreAJourPartie(etat);
    expect(etat.clubs[PSG].tactique.programme).toBe('equilibre');
    expect(etat.clubs[PSG].tactique.bonusTactique).toBe(0);
    expect(etat.clubs[PSG].academie).toEqual([]);
    expect(etat.scouting).toEqual({});
    expect(etat.presse).toEqual({});
    semaines(etat, 2);
    expect(effectif(etat).every((j) => !j.bonusAttributs)).toBe(true);
  });
});
