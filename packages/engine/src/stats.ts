/**
 * Statistiques et historique, calculés à partir de ce que la partie conserve (rien de plus dans la sauvegarde) :
 * - la saison en cours : les feuilles de match (`etat.matchs`, vidées au 1er juillet) ;
 * - les saisons passées : l'historique du manager et le palmarès.
 */
import { CHAMPIONNATS } from './competitions/creation';
import type { ClubId, CompId, EtatJeu, JoueurId, ManagerId, Palmares } from './types';

export interface StatJoueur {
  joueur: JoueurId;
  /** club sous les couleurs duquel il a joué en dernier (dans le périmètre demandé) */
  club: ClubId;
  matchs: number;
  buts: number;
  passes: number;
  /** note moyenne */
  note: number;
}

export interface ClassementsJoueurs {
  buteurs: StatJoueur[];
  passeurs: StatJoueur[];
  notes: StatJoueur[];
  /** nombre de matchs requis pour figurer au classement des notes */
  matchsMin: number;
}

/** Meilleurs buteurs, passeurs et notes de la saison en cours, pour une compétition et/ou un club. */
export function classementsJoueurs(etat: EtatJeu, filtre: { comp?: CompId; club?: ClubId } = {}, limite = 15): ClassementsJoueurs {
  const cumul = new Map<JoueurId, StatJoueur & { somme: number; jour: number }>();
  const matchs = Object.values(etat.matchs)
    .filter((m) => m.joue && (!filtre.comp || m.comp === filtre.comp) && (!filtre.club || m.dom === filtre.club || m.ext === filtre.club))
    .sort((a, b) => a.jour - b.jour);
  for (const m of matchs) {
    for (const cote of ['dom', 'ext'] as const) {
      const club = m[cote];
      if (filtre.club && club !== filtre.club) continue;
      for (const id of m.compos?.[cote] ?? []) {
        let s = cumul.get(id);
        if (!s) cumul.set(id, (s = { joueur: id, club, matchs: 0, buts: 0, passes: 0, note: 0, somme: 0, jour: m.jour }));
        s.club = club;
        s.matchs += 1;
        s.somme += m.notes?.[id] ?? 0;
      }
    }
    for (const ev of m.evenements) {
      if (ev.type !== 'but' || (filtre.club && ev.club !== filtre.club)) continue;
      const buteur = ev.joueur ? cumul.get(ev.joueur) : undefined;
      const passeur = ev.passeur ? cumul.get(ev.passeur) : undefined;
      if (buteur) buteur.buts += 1;
      if (passeur) passeur.passes += 1;
    }
  }
  // les joueurs partis à la retraite ne sont plus dans la partie
  const tous: StatJoueur[] = [...cumul.values()]
    .filter((s) => etat.joueurs[s.joueur])
    .map((s) => ({ joueur: s.joueur, club: s.club, matchs: s.matchs, buts: s.buts, passes: s.passes, note: s.somme / s.matchs }));
  // il faut avoir joué la moitié des matchs du joueur le plus utilisé (plafonné à 10)
  const matchsMin = Math.max(1, Math.min(10, Math.ceil(tous.reduce((max, s) => Math.max(max, s.matchs), 0) / 2)));
  const classer = (liste: StatJoueur[], valeur: (s: StatJoueur) => number) =>
    liste.sort((a, b) => valeur(b) - valeur(a) || a.matchs - b.matchs || b.note - a.note || a.joueur.localeCompare(b.joueur)).slice(0, limite);
  return {
    buteurs: classer(tous.filter((s) => s.buts > 0), (s) => s.buts),
    passeurs: classer(tous.filter((s) => s.passes > 0), (s) => s.passes),
    notes: classer(tous.filter((s) => s.matchs >= matchsMin), (s) => s.note),
    matchsMin,
  };
}

export interface SaisonManager {
  saison: number;
  club: ClubId;
  /** championnat disputé cette saison-là */
  comp: CompId | null;
  rang: number | null;
  objectif: string | null;
  atteint: boolean | null;
  trophees: Palmares[];
  /** finales de coupe perdues */
  finales: Palmares[];
  enCours: boolean;
}

/** Les saisons du manager, de la plus récente à la plus ancienne. */
export function saisonsDuManager(etat: EtatJeu, manager: ManagerId): SaisonManager[] {
  const man = etat.managers[manager];
  if (!man) return [];
  const titres = (saison: number, club: ClubId) => ({
    trophees: etat.palmares.filter((p) => p.saison === saison && p.vainqueur === club),
    // en championnat, le « finaliste » est seulement le deuxième
    finales: etat.palmares.filter((p) => p.saison === saison && p.finaliste === club && !CHAMPIONNATS[p.comp]),
  });
  const saisons: SaisonManager[] = man.historique.map((h) => ({ ...h, ...titres(h.saison, h.club), enCours: false }));
  if (man.club && !saisons.some((s) => s.saison === etat.saison)) {
    const comp = etat.clubs[man.club].ligue;
    const classement = comp ? etat.competitions[comp]?.classement : undefined;
    const rang = classement?.some((l) => l.j > 0) ? classement.findIndex((l) => l.club === man.club) + 1 : 0;
    saisons.push({
      saison: etat.saison, club: man.club, comp, rang: rang || null, objectif: man.objectif?.libelle ?? null, atteint: null,
      ...titres(etat.saison, man.club), enCours: true,
    });
  }
  return saisons.sort((a, b) => b.saison - a.saison);
}
