/**
 * Distinctions de fin de saison, score de carrière, Panthéon des entraîneurs et compaction des retraités.
 * La carrière d'avant 2025 des vrais entraîneurs (`avant`, nouveau format) compte en partie : `POIDS_AVANT` des points de titres,
 * et tous ses matchs pour la longévité. L'ancien format (valeurs fabriquées) n'est qu'affiché.
 */
import { ajouterMessage } from '../boite';
import { CHAMPIONNATS } from '../competitions/creation';
import { libelleSaison } from '../dates';
import { borner } from '../rng';
import { actuEntraineur } from '../util';
import type { CarriereAvant, ClubId, DistinctionEntraineur, EtatJeu, Entraineur } from '../types';
import { coachDuClub, comparerIds, entraineursTries, pctVictoires, rangFinal, type Attendus } from './carriere';
import { D1, MAX_RETRAITES, POIDS_AVANT, estCoupeNationale, pointsTitre } from './constantes';

export function nbExploits(e: Entraineur): number {
  return e.titres.filter((t) => t.exploit).length;
}

/** Carrière d'avant 2025 au nouveau format (celle du fichier des vrais entraîneurs), sinon null. */
export function avantCompte(e: Entraineur): Required<CarriereAvant> | null {
  const a = e.avant;
  if (!a || a.championnats === undefined) return null;
  return { matchs: a.matchs, titres: a.titres ?? 0, championnats: a.championnats, coupes: a.coupes ?? 0, ldc: a.ldc ?? 0, europe: a.europe ?? 0 };
}

/**
 * Points d'avant 2025, déjà pondérés par `POIDS_AVANT` (0 pour l'ancien format) : titres comptés comme dans la partie,
 * plus la distinction qui va avec en jeu (entraîneur de l'année pour un championnat, européen de l'année pour une
 * Ligue des champions), absente du fichier.
 */
export function pointsAvant(e: Entraineur): number {
  const a = avantCompte(e);
  if (!a) return 0;
  return POIDS_AVANT * (a.championnats * (pointsTitre('L1') + 3) + a.coupes * pointsTitre('CDF') + a.ldc * (pointsTitre('LDC') + 6) + a.europe * pointsTitre('LE'));
}

/** Matchs de carrière pour la longévité : ceux de la partie plus ceux d'avant 2025 (nouveau format). */
export function matchsCarriere(e: Entraineur): number {
  return e.carriere.j + (avantCompte(e)?.matchs ?? 0);
}

/** Part du score de carrière qui vient d'avant 2025 (titres pondérés et longévité ajoutée), 0 pour l'ancien format. */
export function partDuPasse(e: Entraineur): number {
  if (!avantCompte(e)) return 0;
  return pointsAvant(e) + Math.min(20, matchsCarriere(e) / 50) - Math.min(20, e.carriere.j / 50);
}

/** Score de carrière (classement historique, Panthéon). */
export function scoreCarriere(e: Entraineur): number {
  let s = e.titres.reduce((t, x) => t + pointsTitre(x.comp), 0) + 8 * nbExploits(e) + pointsAvant(e);
  for (const d of e.distinctions) s += d.type === 'annee-europe' ? 6 : 3;
  s += Math.min(20, matchsCarriere(e) / 50);
  if (e.carriere.j >= 200) s += borner((pctVictoires(e.carriere) - 0.4) * 60, -6, 12);
  return Math.round(s * 10) / 10;
}

/** Saisons de carrière pendant la partie (de la première période à aujourd'hui ou à la retraite). */
export function saisonsDeCarriere(etat: EtatJeu, e: Entraineur): number {
  if (!e.periodes.length) return 0;
  const fin = e.retraite?.saison ?? etat.saison;
  return fin - e.periodes[0].saisonDebut + 1;
}

/**
 * Saisons comptées pour l'entrée d'un actif au Panthéon : celles de la partie, plus la moitié des saisons d'avant
 * 2025 (vraie carrière du fichier, environ 40 matchs par saison).
 */
export function saisonsPourLePantheon(etat: EtatJeu, e: Entraineur): number {
  return saisonsDeCarriere(etat, e) + Math.floor(POIDS_AVANT * (avantCompte(e)?.matchs ?? 0) / 40);
}

/**
 * Seuils du Panthéon (très sélectif). Test long (graine long-20, vraie carrière d'avant 2025 comptée à 50 %) :
 * voir test/long/simulation-20-saisons.test.ts.
 * - dominateur : score de carrière ≥ 130 (par exemple 8 titres de D1 et 2 Ligues des champions) ;
 * - petit club mené au sommet : score ≥ 80 avec au moins 3 exploits (titres majeurs avec un club modeste).
 */
export const PANTHEON_SCORE = 130;
export const PANTHEON_SCORE_EXPLOITS = 80;
export const PANTHEON_EXPLOITS = 3;

/** Remplit les conditions d'entrée au Panthéon (sans tenir compte des 15 saisons exigées des actifs). */
export function meriteLePantheon(e: Entraineur): boolean {
  const score = scoreCarriere(e);
  return matchsCarriere(e) >= 300 && (score >= PANTHEON_SCORE || (score >= PANTHEON_SCORE_EXPLOITS && nbExploits(e) >= PANTHEON_EXPLOITS));
}

// ───────────────────────── Distinctions ─────────────────────────

/** Le humain apprend une bonne nouvelle par la presse (au plus 2 messages par saison). */
function presseHumain(etat: EtatJeu, e: Entraineur, sujet: string, corps: string): void {
  if (!e.manager) return;
  const prefixe = `entraineur-${etat.saison}-`;
  if ((etat.boite ?? []).filter((m) => m.manager === e.manager && m.cle?.startsWith(prefixe)).length >= 2) return;
  ajouterMessage(etat, { manager: e.manager, categorie: 'presse', expediteur: 'La presse', sujet, corps, lien: `entraineur/${e.id}`, cle: `${prefixe}${sujet}` });
}

function decerner(etat: EtatJeu, e: Entraineur, d: DistinctionEntraineur, libelle: string): void {
  e.distinctions.push(d);
  const club = etat.clubs[d.club];
  actuEntraineur(etat, 'distinction', `${e.nomComplet} (${club?.nom ?? d.club}) est élu ${libelle} ${libelleSaison(d.saison)}.`, [d.club], e);
  presseHumain(etat, e, 'Distinction', `Tu es élu ${libelle} ${libelleSaison(d.saison)}. Félicitations !`);
}

/**
 * Fin de saison (avant les montées et descentes) : entraîneur de l'année de chaque championnat de D1 et
 * entraîneur européen de l'année. Il faut avoir dirigé le club au moins 20 matchs dans la saison.
 */
export function distinctionsSaison(etat: EtatJeu, attendus: Attendus): void {
  if (!etat.entraineurs) return;
  const saison = etat.saison;
  const titresDe = (e: Entraineur, club: ClubId) => e.titres.filter((t) => t.saison === saison && t.club === club);
  const surperf = (club: ClubId) => {
    const c = etat.clubs[club];
    const rang = rangFinal(etat, c), att = attendus.get(club);
    return rang !== null && att && c.ligue && CHAMPIONNATS[c.ligue].division === 1 ? 10 * (att.rang - rang) / att.taille : 0;
  };
  const eligible = (club: ClubId) => {
    const e = coachDuClub(etat, club);
    return e && e.saisonEnCours?.saison === saison && e.saisonEnCours.club === club && e.saisonEnCours.j >= 20 ? e : null;
  };
  const meilleur = (liste: { e: Entraineur; club: ClubId; score: number }[]) =>
    liste.sort((a, b) => b.score - a.score || b.e.reputation - a.e.reputation || comparerIds(a.e.id, b.e.id))[0];

  for (const id of D1) {
    const comp = etat.competitions[id];
    if (!comp) continue;
    const candidats: { e: Entraineur; club: ClubId; score: number }[] = [];
    for (const club of comp.clubs) {
      const e = eligible(club);
      if (!e) continue;
      const t = titresDe(e, club);
      const score = 5 * (t.some((x) => x.comp === id) ? 1 : 0) + surperf(club) + 2 * t.filter((x) => estCoupeNationale(x.comp)).length
        + 3 * t.filter((x) => x.comp === 'LDC' || x.comp === 'LE' || x.comp === 'LC').length;
      candidats.push({ e, club, score });
    }
    const m = meilleur(candidats);
    if (m) decerner(etat, m.e, { saison, type: 'annee-championnat', comp: id, club: m.club }, `entraîneur de l'année en ${comp.nom}`);
  }

  const europe: { e: Entraineur; club: ClubId; score: number }[] = [];
  const vus = new Set<ClubId>();
  for (const id of ['LDC', 'LE', 'LC', ...D1]) {
    for (const club of etat.competitions[id]?.clubs ?? []) {
      if (vus.has(club)) continue;
      vus.add(club);
      const e = eligible(club);
      if (!e) continue;
      const t = titresDe(e, club);
      const a = (c: string) => (t.some((x) => x.comp === c) ? 1 : 0);
      const score = 10 * a('LDC') + 6 * a('LE') + 4 * a('LC') + 4 * (t.some((x) => D1.includes(x.comp)) ? 1 : 0) + surperf(club);
      europe.push({ e, club, score });
    }
  }
  const m = meilleur(europe);
  if (m) decerner(etat, m.e, { saison, type: 'annee-europe', club: m.club }, "entraîneur européen de l'année");
}

/** Distinctions décernées pour une saison. */
export function distinctionsDeLaSaison(etat: EtatJeu, saison: number): { entraineur: string; nom: string; distinction: DistinctionEntraineur }[] {
  const res: { entraineur: string; nom: string; distinction: DistinctionEntraineur }[] = [];
  for (const e of entraineursTries(etat)) for (const d of e.distinctions) if (d.saison === saison) res.push({ entraineur: e.id, nom: e.nomComplet, distinction: d });
  return res.sort((a, b) => (a.distinction.type === b.distinction.type ? D1.indexOf(a.distinction.comp ?? '') - D1.indexOf(b.distinction.comp ?? '') : a.distinction.type === 'annee-championnat' ? -1 : 1));
}

// ───────────────────────── Panthéon ─────────────────────────

/**
 * Fin de saison : entrées au Panthéon (définitives). Retraités : dès la retraite ; actifs (humains compris) :
 * seulement après 15 saisons de carrière, dont la moitié des saisons d'avant 2025 (`saisonsPourLePantheon`).
 */
export function verifierPantheon(etat: EtatJeu): Entraineur[] {
  if (!etat.entraineurs) return [];
  const liste = (etat.pantheon ??= []);
  const entres: Entraineur[] = [];
  for (const e of entraineursTries(etat)) {
    if (e.pantheon || !meriteLePantheon(e)) continue;
    if (e.statut !== 'retraite' && saisonsPourLePantheon(etat, e) < 15) continue;
    e.pantheon = { saison: etat.saison, score: scoreCarriere(e) };
    liste.push(e.id);
    entres.push(e);
    actuEntraineur(etat, 'pantheon', `${e.nomComplet} entre au Panthéon des entraîneurs (${e.titres.length} titre${e.titres.length > 1 ? 's' : ''}, ${e.carriere.j} matchs).`, [], e);
    presseHumain(etat, e, 'Panthéon', 'Ta carrière te vaut une place au Panthéon des entraîneurs. Félicitations !');
  }
  return entres;
}

// ───────────────────────── Compaction ─────────────────────────

/**
 * Au-delà de 500 retraités, les plus anciens sans titre, sans distinction, hors Panthéon et avec moins de 300 matchs
 * sont oubliés (taille de la sauvegarde bornée).
 */
export function compacterEntraineurs(etat: EtatJeu): number {
  if (!etat.entraineurs) return 0;
  const retraites = Object.values(etat.entraineurs).filter((e) => e.statut === 'retraite');
  let trop = retraites.length - MAX_RETRAITES;
  if (trop <= 0) return 0;
  const oubliables = retraites
    .filter((e) => !e.titres.length && !e.distinctions.length && !e.pantheon && matchsCarriere(e) < 300)
    .sort((a, b) => (a.retraite?.saison ?? 0) - (b.retraite?.saison ?? 0) || comparerIds(a.id, b.id));
  let n = 0;
  for (const e of oubliables) {
    if (trop <= 0) break;
    delete etat.entraineurs[e.id];
    trop--; n++;
  }
  return n;
}
