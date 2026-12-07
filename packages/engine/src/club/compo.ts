/**
 * Composition d'équipe : note effective, choix automatique des onze, force d'équipe.
 */
import { ENERGIE, FORMATIONS, MATCH, STYLES } from '../reglages';
import { disponible, joueursDuClub, moyenne } from '../util';
import type { Club, EtatJeu, Formation, Joueur, JoueurId, Ligne, Style } from '../types';

export const ORDRE_LIGNES: Ligne[] = ['G', 'D', 'M', 'A'];

export function besoinsFormation(f: Formation): Record<Ligne, number> {
  const x = FORMATIONS[f];
  return { G: 1, D: x.D, M: x.M, A: x.A };
}

/** Note effective d'un joueur à une ligne donnée (forme, moral, énergie, poste). */
export function noteEffective(j: Joueur, ligneJouee: Ligne = j.ligne): number {
  let n = j.note + j.forme + (j.moral - 50) / 25;
  n -= Math.max(0, ENERGIE.seuilPenalite - j.energie) * ENERGIE.penaliteParPoint;
  if (ligneJouee !== j.ligne) {
    if (ligneJouee === 'G' || j.ligne === 'G') n -= MATCH.horsPoste.gardien;
    else {
      const secondaire = j.postes.slice(1).some((p) => lignePoste(p) === ligneJouee);
      const ecart = Math.abs(ORDRE_LIGNES.indexOf(ligneJouee) - ORDRE_LIGNES.indexOf(j.ligne));
      n -= secondaire ? 2 : ecart === 1 ? MATCH.horsPoste.voisin : MATCH.horsPoste.autre;
    }
  }
  return n;
}

const LIGNE_POSTE: Record<string, Ligne> = {
  GK: 'G', CB: 'D', LB: 'D', RB: 'D', LWB: 'D', RWB: 'D',
  CDM: 'M', CM: 'M', CAM: 'M', LM: 'M', RM: 'M', ST: 'A', CF: 'A', LW: 'A', RW: 'A',
};
export function lignePoste(p: string): Ligne {
  return LIGNE_POSTE[p] ?? 'M';
}

/** Score de sélection : note effective, avec une préférence pour faire tourner les fatigués. */
function scoreSelection(j: Joueur, l: Ligne): number {
  const fatigue = j.energie < 62 ? (62 - j.energie) * 0.6 : 0;
  return noteEffective(j, l) - fatigue;
}

/** Ligne à laquelle chaque titulaire joue, déduite de sa position dans la liste et de la formation. */
export function lignesDesTitulaires(f: Formation): Ligne[] {
  const b = besoinsFormation(f);
  return [...Array(b.G).fill('G'), ...Array(b.D).fill('D'), ...Array(b.M).fill('M'), ...Array(b.A).fill('A')];
}

/** Choisit automatiquement les onze et les remplaçants (ordre : G, D, M, A). */
export function compoAuto(etat: EtatJeu, club: Club, formation = club.tactique.formation): { titulaires: JoueurId[]; remplacants: JoueurId[] } {
  const dispo = joueursDuClub(etat, club.id).filter((j) => disponible(j, etat.jour));
  const pris = new Set<JoueurId>();
  const titulaires: JoueurId[] = [];
  const besoins = besoinsFormation(formation);
  for (const l of ORDRE_LIGNES) {
    const candidats = dispo.filter((j) => !pris.has(j.id)).sort((a, b) => scoreSelection(b, l) - scoreSelection(a, l));
    for (let i = 0; i < besoins[l] && i < candidats.length; i++) { titulaires.push(candidats[i].id); pris.add(candidats[i].id); }
  }
  const reste = dispo.filter((j) => !pris.has(j.id)).sort((a, b) => noteEffective(b) - noteEffective(a));
  const remplacants: JoueurId[] = [];
  const g = reste.find((j) => j.ligne === 'G');
  if (g) remplacants.push(g.id);
  for (const j of reste) { if (remplacants.length >= 7) break; if (!remplacants.includes(j.id) && j.ligne !== 'G') remplacants.push(j.id); }
  return { titulaires, remplacants };
}

/**
 * Valide la composition d'un club humain : remplace les absents (blessés, partis)
 * par le meilleur disponible de la même ligne. Renvoie la liste des remplacements faits.
 */
export function validerCompo(etat: EtatJeu, club: Club): string[] {
  const t = club.tactique;
  if (t.auto || t.titulaires.length !== 11) {
    Object.assign(t, compoAuto(etat, club));
    return [];
  }
  const changes: string[] = [];
  const lignes = lignesDesTitulaires(t.formation);
  const utilises = new Set(t.titulaires);
  t.titulaires = t.titulaires.map((id, i) => {
    const j = etat.joueurs[id];
    if (j && j.clubId === club.id && disponible(j, etat.jour)) return id;
    const l = lignes[i];
    const remplacant = joueursDuClub(etat, club.id)
      .filter((x) => !utilises.has(x.id) && disponible(x, etat.jour))
      .sort((a, b) => noteEffective(b, l) - noteEffective(a, l))[0];
    if (!remplacant) return id;
    utilises.add(remplacant.id);
    changes.push(`${j?.nom ?? '?'} indisponible, remplacé par ${remplacant.nom}`);
    return remplacant.id;
  });
  t.remplacants = t.remplacants.filter((id) => {
    const j = etat.joueurs[id];
    return j && j.clubId === club.id && disponible(j, etat.jour) && !utilises.has(id);
  });
  if (t.remplacants.length < 7) {
    for (const j of joueursDuClub(etat, club.id).filter((x) => disponible(x, etat.jour) && !utilises.has(x.id) && !t.remplacants.includes(x.id))
      .sort((a, b) => b.note - a.note)) {
      if (t.remplacants.length >= 7) break;
      t.remplacants.push(j.id);
    }
  }
  return changes;
}

export interface Force { att: number; def: number; moyenne: number }

/** Force d'une équipe à partir de ses titulaires (dans l'ordre G, D, M, A de la formation). */
export function forceEquipe(etat: EtatJeu, titulaires: JoueurId[], formation: Formation, style: Style): Force {
  const lignes = lignesDesTitulaires(formation);
  const parLigne: Record<Ligne, number[]> = { G: [], D: [], M: [], A: [] };
  titulaires.forEach((id, i) => {
    const j = etat.joueurs[id];
    if (j) parLigne[lignes[i] ?? j.ligne].push(noteEffective(j, lignes[i] ?? j.ligne));
  });
  // Joueurs manquants : on compte une note très basse.
  const m = (l: Ligne) => {
    const manque = (l === 'G' ? 1 : FORMATIONS[formation][l]) - parLigne[l].length;
    const xs = [...parLigne[l], ...Array(Math.max(0, manque)).fill(35)];
    return moyenne(xs);
  };
  const A = m('A'), M = m('M'), D = m('D'), G = m('G');
  const f = FORMATIONS[formation], s = STYLES[style];
  return {
    att: 0.6 * A + 0.4 * M + f.att + s.att,
    def: 0.5 * D + 0.3 * G + 0.2 * M + f.def + s.def,
    moyenne: moyenne(titulaires.map((id) => etat.joueurs[id]?.note ?? 35)),
  };
}

/** Force « de référence » d'un club (meilleure compo, énergie pleine) : sert aux objectifs, chapeaux, IA. */
export function forceReference(etat: EtatJeu, club: Club): number {
  const joueurs = joueursDuClub(etat, club.id);
  const parLigne = (l: Ligne, n: number) => joueurs.filter((j) => j.ligne === l).map((j) => j.note).sort((a, b) => b - a).slice(0, n);
  const xs = [...parLigne('G', 1), ...parLigne('D', 4), ...parLigne('M', 4), ...parLigne('A', 2)];
  const top = moyenne(xs);
  const profondeur = moyenne(joueurs.map((j) => j.note).sort((a, b) => b - a).slice(11, 16));
  return 0.85 * top + 0.15 * (profondeur || top - 5);
}

/** Choisit la formation qui maximise la force pour l'effectif d'un club géré par l'ordinateur. */
export function meilleureFormation(etat: EtatJeu, club: Club): Formation {
  let meilleure: Formation = '4-4-2', score = -Infinity;
  for (const f of Object.keys(FORMATIONS) as Formation[]) {
    const { titulaires } = compoAuto(etat, club, f);
    const force = forceEquipe(etat, titulaires, f, 'equilibre');
    const s = force.att + force.def;
    if (s > score) { score = s; meilleure = f; }
  }
  return meilleure;
}
