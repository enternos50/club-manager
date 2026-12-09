/**
 * Bilan de fin de saison d'un manager (affiché du 3 juin, fin du championnat, au 1er juillet).
 * Lecture seule : tout vient de ce que la partie conserve déjà (matchs de la saison, historique, palmarès, académie).
 */
import { decisionAuto } from './club/academie';
import { jourFinSaison } from './competitions/calendrier';
import { CHAMPIONNATS } from './competitions/creation';
import { debutSaison } from './dates';
import { classementsJoueurs } from './stats';
import type { ClubId, CompId, EtatJeu, LigneClassement, ManagerId } from './types';

export type DevenirJeune = 'reste' | 'signe-pro' | 'quitte';

export interface BilanFinSaison {
  saison: number;
  club: ClubId;
  /** championnat joué cette saison, rang final et nombre de clubs */
  comp: CompId | null;
  nomComp: string;
  rang: number | null;
  nbClubs: number;
  classement: LigneClassement[];
  /** montée ou descente décidée à la fin de saison, et le championnat de la saison prochaine */
  mouvement: 'montee' | 'descente' | null;
  prochaineLigue: string | null;
  objectif: string | null;
  atteint: boolean | null;
  /** tous les matchs officiels de la saison */
  matchs: { joues: number; v: number; n: number; d: number; bp: number; bc: number };
  buteur: { joueur: string; nom: string; buts: number } | null;
  meilleureNote: { joueur: string; nom: string; note: number } | null;
  trophees: { comp: CompId; nom: string }[];
  finalesPerdues: { comp: CompId; nom: string }[];
  /** coupe d'Europe de la saison prochaine */
  europe: 'LDC' | 'LE' | 'LC' | null;
  /** devenir des jeunes du centre : ceux qui finissent leur formation sont fixés fin août (ici, ce qui arrivera sans décision) */
  jeunes: { id: string; nom: string; age: number; ligne: string; devenir: DevenirJeune; finFormation: boolean }[];
}

/** La saison du club est terminée (championnat fini) mais la suivante n'a pas commencé. */
export function enIntersaison(etat: EtatJeu): boolean {
  return etat.jour > jourFinSaison(etat.saison) && etat.jour < debutSaison(etat.saison + 1);
}

export function bilanFinSaison(etat: EtatJeu, managerId: ManagerId): BilanFinSaison | null {
  const man = etat.managers[managerId];
  const clubId = man?.club;
  if (!clubId) return null;
  const club = etat.clubs[clubId];
  const h = man.historique.find((x) => x.saison === etat.saison && x.club === clubId) ?? null;
  const ligneSaison = club.historique.filter((x) => x.saison === etat.saison && CHAMPIONNATS[x.comp]).at(-1);
  const comp = (h?.comp ?? ligneSaison?.comp ?? null) as CompId | null;
  const c = comp ? etat.competitions[comp] : null;
  const rang = h?.rang ?? ligneSaison?.rang ?? null;
  let mouvement: BilanFinSaison['mouvement'] = null;
  if (comp && club.ligue && club.ligue !== comp) mouvement = CHAMPIONNATS[comp]?.d1 === club.ligue ? 'montee' : CHAMPIONNATS[comp]?.d2 === club.ligue ? 'descente' : null;

  const res = { joues: 0, v: 0, n: 0, d: 0, bp: 0, bc: 0 };
  for (const m of Object.values(etat.matchs)) {
    if (!m.joue || !m.score || (m.dom !== clubId && m.ext !== clubId)) continue;
    const [a, b] = m.dom === clubId ? m.score : [m.score[1], m.score[0]];
    res.joues++; res.bp += a; res.bc += b;
    let r = a > b ? 1 : a < b ? -1 : 0;
    if (r === 0 && m.tab) r = (m.dom === clubId ? m.tab[0] > m.tab[1] : m.tab[1] > m.tab[0]) ? 1 : -1;
    if (r > 0) res.v++; else if (r < 0) res.d++; else res.n++;
  }
  const cl = classementsJoueurs(etat, { club: clubId }, 1);
  const b0 = cl.buteurs[0], n0 = cl.notes[0];
  const palm = etat.palmares.filter((p) => p.saison === etat.saison);
  const europe = (['LDC', 'LE', 'LC'] as const).find((k) => etat.qualifiesEurope[k]?.includes(clubId)) ?? null;

  const jeunes = (club.academie ?? []).map((y) => {
    // au 1er juillet, ceux qui auront 19 ans finissent leur formation : sans décision, le club tranche fin août
    const finFormation = y.age + 1 >= 19;
    const devenir: DevenirJeune = !finFormation ? 'reste' : decisionAuto(etat, club, y) === 'promouvoir' ? 'signe-pro' : 'quitte';
    return { id: y.id, nom: y.nom, age: y.age, ligne: y.ligne, devenir, finFormation };
  }).sort((a, b) => Number(b.finFormation) - Number(a.finFormation) || b.age - a.age);

  return {
    saison: etat.saison, club: clubId, comp, nomComp: c?.nom ?? (comp ? CHAMPIONNATS[comp]?.nom ?? comp : ''),
    rang, nbClubs: c?.classement.length ?? 0, classement: c?.classement ?? [],
    mouvement, prochaineLigue: mouvement && club.ligue ? CHAMPIONNATS[club.ligue]?.nom ?? club.ligue : null,
    objectif: h?.objectif ?? null, atteint: h ? h.atteint : null,
    matchs: res,
    buteur: b0 && b0.buts > 0 ? { joueur: b0.joueur, nom: etat.joueurs[b0.joueur]?.nom ?? '?', buts: b0.buts } : null,
    meilleureNote: n0 ? { joueur: n0.joueur, nom: etat.joueurs[n0.joueur]?.nom ?? '?', note: n0.note } : null,
    trophees: palm.filter((p) => p.vainqueur === clubId).map((p) => ({ comp: p.comp, nom: p.nom })),
    finalesPerdues: palm.filter((p) => p.finaliste === clubId && !CHAMPIONNATS[p.comp]).map((p) => ({ comp: p.comp, nom: p.nom })),
    europe, jeunes,
  };
}
