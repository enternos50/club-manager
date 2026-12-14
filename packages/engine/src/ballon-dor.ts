/**
 * Ballon d'Or : classement des meilleurs joueurs d'une saison, tiré des feuilles de match (notes, buts, passes,
 * matchs sans encaisser), des titres remportés et du niveau des compétitions. Calculé à la fin du championnat et
 * rangé dans l'archive de la saison. Aucun tirage au hasard, rien n'est modifié dans la partie.
 */
import { CHAMPIONNATS } from './competitions/creation';
import type { ArchiveSaison, BallonDorSaison, ClubId, Competition, CompId, EtatJeu, JoueurId, Ligne, NomineBallonDor } from './types';

export const NB_NOMINES = 10;
/** Nombre minimum de matchs officiels dans la saison pour être nommé. */
const MATCHS_MIN = 20;
/** Pas plus de nommés d'un même club : une équipe qui gagne tout n'occupe pas tout le classement. */
export const MAX_PAR_CLUB = 3;

/** Niveau d'une compétition : ce qu'y valent un but, une passe ou une bonne note. */
const NIVEAU_CHAMPIONNAT: Record<string, number> = { PL: 1, LIGA: 1, SA: 0.95, BL: 0.95, L1: 0.9 };
const NIVEAU_EUROPE: Record<string, number> = { LDC: 1.2, LE: 0.8, LC: 0.6 };

function niveau(c: Competition): number {
  if (c.type === 'championnat') return NIVEAU_CHAMPIONNAT[c.id] ?? 0.45;
  if (c.type === 'europe') return NIVEAU_EUROPE[c.id] ?? 0.6;
  return c.type === 'coupe' ? 0.7 : 0.45;
}

/** Points d'un titre (vainqueur, finaliste) pour un joueur qui a disputé toute la compétition. */
function valeurTitre(c: Competition): [number, number] {
  if (c.type === 'europe') return c.id === 'LDC' ? [5.5, 2.5] : c.id === 'LE' ? [2.5, 1] : [1.5, 0.5];
  if (c.type === 'championnat') return [CHAMPIONNATS[c.id]?.division === 1 ? 2.8 * niveau(c) : 0.5, 0];
  return c.type === 'coupe' ? [1, 0.3] : [0, 0];
}

function vainqueurEtFinaliste(c: Competition): [ClubId | null, ClubId | null] {
  if (c.type === 'championnat') return [c.vainqueur ?? c.classement[0]?.club ?? null, null];
  const finale = c.tours.find((t) => t.final)?.confrontations[0];
  if (!c.vainqueur || !finale) return [null, null];
  return [c.vainqueur, finale.a === c.vainqueur ? finale.b : finale.a];
}

/** La partie conserve-t-elle bien toute la saison ? (sinon le classement serait injuste : pas de Ballon d'Or) */
function saisonComplete(etat: EtatJeu): boolean {
  const d1 = Object.keys(CHAMPIONNATS).filter((id) => CHAMPIONNATS[id].division === 1 && etat.competitions[id]);
  const joues = new Map<CompId, number>();
  for (const m of Object.values(etat.matchs)) if (m.joue) joues.set(m.comp, (joues.get(m.comp) ?? 0) + 1);
  return d1.length > 0 && d1.every((id) => {
    const cl = etat.competitions[id].classement;
    const attendus = cl.length * (cl.length - 1);
    return attendus > 0 && (joues.get(id) ?? 0) >= attendus * 0.95;
  });
}

interface Cumul {
  joueur: JoueurId; club: ClubId; matchs: number; buts: number; passes: number; notes: number; sansButEncaisse: number;
  niveaux: number; production: number; rideau: number; parComp: Map<string, number>;
}

/**
 * Ballon d'Or de la saison en cours (les matchs doivent encore être dans la partie).
 * `archive` : sert à retrouver un joueur parti à la retraite depuis la fin du championnat.
 */
export function calculerBallonDor(etat: EtatJeu, archive?: ArchiveSaison): BallonDorSaison {
  if (!saisonComplete(etat)) return { nomines: [] };
  const fiche = (id: JoueurId) => etat.joueurs[id] ?? archive?.joueurs[id];
  const cumul = new Map<JoueurId, Cumul>();
  /** matchs joués par chaque club dans chaque compétition : part prise par un joueur à un titre */
  const matchsClub = new Map<string, number>();
  const matchs = Object.values(etat.matchs).filter((m) => m.joue && m.score && etat.competitions[m.comp])
    .sort((a, b) => a.jour - b.jour);
  for (const m of matchs) {
    const coef = niveau(etat.competitions[m.comp]);
    for (const cote of ['dom', 'ext'] as const) {
      const club = m[cote];
      const cle = `${club}|${m.comp}`;
      matchsClub.set(cle, (matchsClub.get(cle) ?? 0) + 1);
      const encaisses = m.score![cote === 'dom' ? 1 : 0];
      for (const id of m.compos?.[cote] ?? []) {
        let s = cumul.get(id);
        if (!s) cumul.set(id, (s = { joueur: id, club, matchs: 0, buts: 0, passes: 0, notes: 0, sansButEncaisse: 0, niveaux: 0, production: 0, rideau: 0, parComp: new Map() }));
        s.club = club;
        s.matchs++;
        s.notes += m.notes?.[id] ?? 0;
        s.niveaux += coef;
        s.parComp.set(cle, (s.parComp.get(cle) ?? 0) + 1);
        if (encaisses === 0) { s.sansButEncaisse++; s.rideau += coef; }
      }
    }
    for (const ev of m.evenements) {
      if (ev.type !== 'but') continue;
      const b = ev.joueur ? cumul.get(ev.joueur) : undefined;
      const p = ev.passeur ? cumul.get(ev.passeur) : undefined;
      if (b) { b.buts++; b.production += coef; }
      if (p) { p.passes++; p.production += 0.6 * coef; }
    }
  }

  const eligibles = [...cumul.values()].filter((s) => s.matchs >= MATCHS_MIN && fiche(s.joueur));
  // note moyenne de référence par poste : un défenseur ou un gardien est comparé aux siens, pas aux buteurs
  const somme: Record<Ligne, number> = { G: 0, D: 0, M: 0, A: 0 }, nb: Record<Ligne, number> = { G: 0, D: 0, M: 0, A: 0 };
  for (const s of eligibles) { const l = fiche(s.joueur)!.ligne; somme[l] += s.notes / s.matchs; nb[l]++; }

  const titres = Object.values(etat.competitions)
    .filter((c) => c.saison === etat.saison)
    .map((c) => ({ c, issue: vainqueurEtFinaliste(c), valeur: valeurTitre(c) }));

  const classes = eligibles.map((s): NomineBallonDor => {
    const j = fiche(s.joueur)!;
    const note = s.notes / s.matchs;
    const niveauMoyen = s.niveaux / s.matchs;
    const regularite = Math.min(1, s.matchs / 38);
    let points = (note - somme[j.ligne] / nb[j.ligne]) * 10 * niveauMoyen * regularite + 0.22 * s.production;
    if (j.ligne === 'G') points += 0.45 * s.rideau;
    else if (j.ligne === 'D') points += 0.28 * s.rideau;
    const gagnes: string[] = [];
    for (const { c, issue: [vainqueur, finaliste], valeur } of titres) {
      for (const [club, pts, gagne] of [[vainqueur, valeur[0], true], [finaliste, valeur[1], false]] as const) {
        if (!club) continue;
        const cle = `${club}|${c.id}`;
        const joues = s.parComp.get(cle) ?? 0;
        if (!joues) continue;
        const part = Math.min(1, joues / ((matchsClub.get(cle) ?? joues) * 0.7));
        points += pts * part;
        if (gagne && part >= 0.4) gagnes.push(c.id);
      }
    }
    return {
      joueur: s.joueur, nom: j.nom, club: s.club, ligne: j.ligne, age: j.age,
      matchs: s.matchs, buts: s.buts, passes: s.passes, note: Math.round(note * 100) / 100,
      sansButEncaisse: s.sansButEncaisse, titres: gagnes, points: Math.round(points * 10) / 10,
    };
  });
  classes.sort((a, b) => b.points - a.points || b.note - a.note || a.joueur.localeCompare(b.joueur));
  const parClub = new Map<ClubId, number>();
  const nomines = classes.filter((n) => {
    const rang = (parClub.get(n.club) ?? 0) + 1;
    parClub.set(n.club, rang);
    return rang <= MAX_PAR_CLUB;
  }).slice(0, NB_NOMINES);
  return { nomines: nomines.length === NB_NOMINES ? nomines : [] };
}

/**
 * Saison déjà archivée sans Ballon d'Or (sauvegarde d'avant son ajout) : on le calcule si les matchs de la saison
 * sont encore là. Les saisons plus anciennes restent sans Ballon d'Or.
 */
export function completerBallonDor(etat: EtatJeu): void {
  const a = etat.archives?.at(-1);
  if (a && !a.ballonDor && a.saison === etat.saison) a.ballonDor = calculerBallonDor(etat, a);
}

/** Vainqueurs de chaque saison, de la plus récente à la plus ancienne. */
export function palmaresBallonDor(etat: EtatJeu): { saison: number; vainqueur: NomineBallonDor }[] {
  return (etat.archives ?? []).filter((a) => a.ballonDor?.nomines.length)
    .map((a) => ({ saison: a.saison, vainqueur: a.ballonDor!.nomines[0] }))
    .sort((a, b) => b.saison - a.saison);
}

/** Places d'un joueur au Ballon d'Or, de la saison la plus récente à la plus ancienne (rang 1 = vainqueur). */
export function placesBallonDor(etat: EtatJeu, joueur: JoueurId): { saison: number; rang: number }[] {
  return (etat.archives ?? []).flatMap((a) => {
    const i = a.ballonDor?.nomines.findIndex((n) => n.joueur === joueur) ?? -1;
    return i < 0 ? [] : [{ saison: a.saison, rang: i + 1 }];
  }).sort((a, b) => b.saison - a.saison);
}
