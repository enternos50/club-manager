import { beforeAll, describe, expect, it } from 'vitest';
import { estimationJeune, academieDe } from '../src/club/academie';
import { connaissanceDe, connaissanceMensuelle } from '../src/joueurs/evolution';
import { estimation } from '../src/joueurs/recrutement';
import { facteursOffre, raisonChoix, reponseProlongation, salaireDemande, utiliteOffre, type OffreExaminee } from '../src/marche/negociation';
import { deposerOffre, traiterOffres } from '../src/marche/offres';
import type { EtatJeu, Joueur, Offre } from '../src/types';
import { cloner, nouvellePartie } from './aide';

let base: EtatJeu;
beforeAll(() => { base = nouvellePartie({ graine: 'decisions', mode: 'solo', managers: [{ id: 'm1', nom: 'Test', club: 'as-monaco' }] }); });

const meilleurs = (etat: EtatJeu, club: string) => etat.clubs[club].effectif.map((id) => etat.joueurs[id]).sort((a, b) => b.note - a.note);
const offre = (etat: EtatJeu, j: Joueur, acheteur: string, p: Partial<OffreExaminee> = {}): OffreExaminee => ({
  joueur: j.id, acheteur, type: 'transfert', salaire: salaireDemande(etat, j, etat.clubs[acheteur]), duree: 3, tempsDeJeu: 'rotation', ...p,
});

describe('supervision', () => {
  it('resserre la fourchette sans jamais sortir de la précédente ni perdre le vrai potentiel', () => {
    const etat = cloner(base);
    const jeunes = Object.values(etat.joueurs).filter((j) => j.age < 29);
    for (const j of jeunes) {
      const reel = j.plafond;
      let avant = { min: -Infinity, max: Infinity };
      for (const c of [10, 35, 60, 85, 100]) {
        j.connaissance['as-monaco'] = c;
        const e = estimation(etat, 'as-monaco', j);
        expect(e.min).toBeGreaterThanOrEqual(avant.min);
        expect(e.max).toBeLessThanOrEqual(avant.max);
        expect(e.min).toBeLessThanOrEqual(Math.round(reel));
        expect(e.max).toBeGreaterThanOrEqual(Math.round(reel));
        avant = e;
      }
      expect(j.plafond).toBe(reel);
    }
  });

  it('même chose pour les jeunes de l’académie', () => {
    const etat = cloner(base);
    for (let graine = 0; graine < 60; graine++) {
      etat.graine = `aca-${graine}`;
      for (const y of academieDe(etat.clubs['as-monaco'])) {
        let avant = { min: -Infinity, max: Infinity };
        for (const c of [20, 45, 70, 100]) {
          y.connaissance = c;
          const e = estimationJeune(etat, y);
          expect(e.min).toBeGreaterThanOrEqual(avant.min);
          expect(e.max).toBeLessThanOrEqual(avant.max);
          avant = e;
        }
      }
    }
  });

  it('la connaissance de mes propres joueurs ne recule pas au premier du mois', () => {
    const etat = cloner(base);
    const j = meilleurs(etat, 'as-monaco')[0];
    delete j.connaissance['as-monaco'];
    const avant = connaissanceDe(etat, 'as-monaco', j);
    connaissanceMensuelle(etat);
    expect(connaissanceDe(etat, 'as-monaco', j)).toBeGreaterThan(avant);
  });
});

describe('choix des joueurs', () => {
  it('une meilleure offre ne plaît jamais moins, et un nouveau tour de table ne change pas l’humeur', () => {
    const etat = cloner(base);
    const j = meilleurs(etat, 'as-monaco')[5];
    const o = offre(etat, j, 'liverpool');
    const u = utiliteOffre(etat, o);
    expect(utiliteOffre(etat, { ...o })).toBe(u);
    expect(utiliteOffre(etat, { ...o, salaire: o.salaire * 1.2 })).toBeGreaterThan(u);
    etat.jour += 20;
    expect(utiliteOffre(etat, o)).toBeCloseTo(u, 5);
  });

  it('les raisons données sont celles qui pèsent', () => {
    const etat = cloner(base);
    const star = meilleurs(etat, 'liverpool')[0];
    const petit = Object.values(etat.clubs).filter((c) => c.ligue === 'L2').sort((a, b) => a.reputation - b.reputation)[0];
    const o = offre(etat, star, petit.id, { salaire: 100_000 });
    expect(utiliteOffre(etat, o)).toBeLessThan(0);
    const pires = facteursOffre(etat, o).filter((f) => f.poids < 0).sort((a, b) => a.poids - b.poids).slice(0, 2);
    for (const f of pires) expect(raisonChoix(etat, o, false)).toContain(f.texte);
    expect(facteursOffre(etat, o).find((f) => f.cle === 'division')!.texte).toContain('deuxième division');
    expect(facteursOffre(etat, o).find((f) => f.cle === 'salaire')!.texte).toContain('trop bas');
  });

  it('la coupe d’Europe compte : perdre la Ligue des champions retient le joueur', () => {
    const etat = cloner(base);
    const enLdc = etat.competitions.LDC.clubs.filter((c) => etat.clubs[c].ligue === 'PL')[0];
    const sans = Object.values(etat.clubs).find((c) => c.ligue === 'PL' && !['LDC', 'LE', 'LC'].some((k) => etat.competitions[k].clubs.includes(c.id)))!;
    const j = meilleurs(etat, enLdc)[3];
    const europe = facteursOffre(etat, offre(etat, j, sans.id)).find((f) => f.cle === 'europe')!;
    expect(europe.poids).toBeLessThan(0);
    expect(europe.texte).toContain('Ligue des champions');
  });

  it('le joueur explique sa réponse dans le dossier', () => {
    const etat = cloner(base);
    etat.clubs.liverpool.finances.solde = 5e9;
    const j = meilleurs(etat, 'angers-sco')[4] ?? meilleurs(etat, 'as-monaco')[12];
    const o = deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'transfert', montant: j.valeur * 4, salaire: salaireDemande(etat, j, etat.clubs.liverpool) * 3, duree: 4 }) as Offre;
    for (let i = 0; i < 10; i++) { traiterOffres(etat); etat.jour++; }
    expect(['conclue', 'refusee_joueur']).toContain(o.statut);
    expect(o.raison).toBeTruthy();
  });

  it('une prolongation refusée ne passe pas en revenant le lendemain', () => {
    const etat = cloner(base);
    const club = etat.clubs['as-monaco'];
    for (const j of meilleurs(etat, 'as-monaco')) {
      const s = salaireDemande(etat, j, club);
      const avant = reponseProlongation(etat, j, club, s, 3);
      etat.jour += 1;
      expect(reponseProlongation(etat, j, club, s, 3)).toEqual(avant);
      expect(avant.raison).toBeTruthy();
    }
  });
});
