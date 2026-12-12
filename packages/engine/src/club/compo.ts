/**
 * Composition d'équipe : note effective, choix automatique des onze, force d'équipe.
 */
import { ENERGIE, FORMATIONS, MATCH, STYLES } from '../reglages';
import { bonusProfil } from '../joueurs/attributs';
import { bonusTactiqueDesTitulaires } from './entrainement';
import { disponible, joueursDuClub, moyenne } from '../util';
import { borner, rng } from '../rng';
import type { Club, CompoEnregistree, EtatJeu, Formation, Joueur, JoueurId, Ligne, Style } from '../types';

export const ORDRE_LIGNES: Ligne[] = ['G', 'D', 'M', 'A'];

export function besoinsFormation(f: Formation): Record<Ligne, number> {
  const x = FORMATIONS[f];
  return { G: 1, D: x.D, M: x.M, A: x.A };
}

/** Note effective d'un joueur à une ligne donnée (forme, moral, énergie, poste, profil d'attributs pour cette ligne). */
export function noteEffective(j: Joueur, ligneJouee: Ligne = j.ligne): number {
  let n = j.note + j.forme + (j.moral - 50) / 25 + bonusProfil(j, ligneJouee);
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
  return noteEffective(j, l) - fatigue + promessePret(j, l);
}

/**
 * Jeune de l'académie prêté : le club d'accueil tient sa promesse de temps de jeu, sans aligner un joueur bien
 * trop faible. Titulaire promis : +5 ; temps partagé : +5 seulement quand il a peu joué récemment (≈ un match sur deux).
 */
function promessePret(j: Joueur, l: Ligne): number {
  const role = j.pret?.academie?.role;
  if (!role || l !== j.ligne) return 0;
  return role === 'titulaire' || (role === 'rotation' && j.tempsJeu < 0.5) ? 5 : 0;
}

/** Ligne à laquelle chaque titulaire joue, déduite de sa position dans la liste et de la formation. */
export function lignesDesTitulaires(f: Formation): Ligne[] {
  const b = besoinsFormation(f);
  return [...Array(b.G).fill('G'), ...Array(b.D).fill('D'), ...Array(b.M).fill('M'), ...Array(b.A).fill('A')];
}

/**
 * Le choix ligne par ligne est glouton : les milieux sont choisis avant les attaquants et peuvent « prendre »
 * un attaquant jouable au milieu. On corrige en essayant des échanges (entre deux lignes, ou avec un non-titulaire)
 * tant que la somme des notes à leur poste augmente.
 */
function ameliorerCompo(etat: EtatJeu, titulaires: JoueurId[], lignes: Ligne[], dispo: Joueur[], pris: Set<JoueurId>): void {
  const j = (id: JoueurId) => etat.joueurs[id];
  for (let passe = 0; passe < 10; passe++) {
    let mieux = false;
    for (let a = 1; a < titulaires.length; a++) {
      for (let b = a + 1; b < titulaires.length; b++) {
        if (lignes[a] === lignes[b] || lignes[a] === 'G' || lignes[b] === 'G') continue;
        const ja = j(titulaires[a]), jb = j(titulaires[b]);
        const gain = scoreSelection(ja, lignes[b]) + scoreSelection(jb, lignes[a]) - scoreSelection(ja, lignes[a]) - scoreSelection(jb, lignes[b]);
        if (gain > 0.5) { [titulaires[a], titulaires[b]] = [titulaires[b], titulaires[a]]; mieux = true; }
      }
      for (const r of dispo) {
        if (pris.has(r.id) || (r.ligne === 'G') !== (lignes[a] === 'G')) continue;
        if (scoreSelection(r, lignes[a]) - scoreSelection(j(titulaires[a]), lignes[a]) > 0.5) {
          pris.delete(titulaires[a]); pris.add(r.id); titulaires[a] = r.id; mieux = true;
        }
      }
    }
    if (!mieux) break;
  }
}

// ───────────────────────── Postes précis d'une formation ─────────────────────────

/** Poste précis d'une place dans le onze (le moteur de match, lui, ne connaît que la ligne). */
export type PosteCompo = 'G' | 'DG' | 'DC' | 'DD' | 'MG' | 'MC' | 'MD' | 'AG' | 'AC' | 'AD';

export const LIBELLE_POSTE_COMPO: Record<PosteCompo, string> = {
  G: 'gardien', DG: 'latéral gauche', DC: 'défenseur central', DD: 'latéral droit',
  MG: 'milieu gauche', MC: 'milieu axial', MD: 'milieu droit', AG: 'ailier gauche', AC: 'avant-centre', AD: 'ailier droit',
};

const LIGNE_DU_POSTE: Record<PosteCompo, Ligne> = { G: 'G', DG: 'D', DC: 'D', DD: 'D', MG: 'M', MC: 'M', MD: 'M', AG: 'A', AC: 'A', AD: 'A' };

/** Postes du joueur qui correspondent à chaque place ; `proches` : même couloir, une ligne à côté (polyvalence admise). */
const FAMILLES: Record<PosteCompo, { postes: string[]; proches: string[] }> = {
  G: { postes: ['GK'], proches: [] },
  DG: { postes: ['LB', 'LWB'], proches: [] },
  DC: { postes: ['CB'], proches: [] },
  DD: { postes: ['RB', 'RWB'], proches: [] },
  MG: { postes: ['LM'], proches: ['LW', 'LWB'] },
  MC: { postes: ['CDM', 'CM', 'CAM'], proches: [] },
  MD: { postes: ['RM'], proches: ['RW', 'RWB'] },
  AG: { postes: ['LW'], proches: ['LM'] },
  AC: { postes: ['ST', 'CF'], proches: [] },
  AD: { postes: ['RW'], proches: ['RM'] },
};

const POSTES_LIGNE: Record<Exclude<Ligne, 'G'>, Record<number, PosteCompo[]>> = {
  D: { 3: ['DC', 'DC', 'DC'], 4: ['DG', 'DC', 'DC', 'DD'], 5: ['DG', 'DC', 'DC', 'DC', 'DD'] },
  M: { 3: ['MC', 'MC', 'MC'], 4: ['MG', 'MC', 'MC', 'MD'], 5: ['MG', 'MC', 'MC', 'MC', 'MD'] },
  A: { 1: ['AC'], 2: ['AC', 'AC'], 3: ['AG', 'AC', 'AD'] },
};

/** Les 11 places d'une formation, dans l'ordre des titulaires (G, D, M, A ; de gauche à droite dans chaque ligne). */
export function postesFormation(f: Formation): PosteCompo[] {
  const b = besoinsFormation(f);
  return ['G', ...POSTES_LIGNE.D[b.D], ...POSTES_LIGNE.M[b.M], ...POSTES_LIGNE.A[b.A]] as PosteCompo[];
}

/**
 * Aisance d'un joueur à une place : 'naturel' (son poste principal), 'secondaire' (un de ses autres postes, ou le même
 * couloir une ligne à côté), 'ligne' (bonne ligne, autre poste : pas de pénalité de note mais moins à l'aise),
 * 'hors' (autre ligne : pénalité de note).
 */
export type Aisance = 'naturel' | 'secondaire' | 'ligne' | 'hors';

export function aisance(j: Joueur, p: PosteCompo): Aisance {
  const fam = FAMILLES[p];
  if (fam.postes.includes(j.postes[0])) return 'naturel';
  if (j.postes.some((x) => fam.postes.includes(x)) || fam.proches.includes(j.postes[0])) return 'secondaire';
  return j.ligne === LIGNE_DU_POSTE[p] ? 'ligne' : 'hors';
}

/**
 * Valeur d'un joueur à une place pour la composition automatique : d'abord le poste (poste principal, puis poste
 * secondaire, puis hors poste), puis la note effective (forme, fatigue, promesse de prêt).
 */
function valeurPlace(j: Joueur, p: PosteCompo): number {
  const l = LIGNE_DU_POSTE[p];
  const a = aisance(j, p);
  // gardien dans le champ ou joueur de champ dans le but : en tout dernier recours
  const palier = a === 'naturel' ? 0 : a === 'secondaire' ? 1 : a === 'ligne' ? 2 : (l === 'G') !== (j.ligne === 'G') ? 4 : 3;
  return -1000 * palier + scoreSelection(j, l);
}

/**
 * Attribue des joueurs aux places : chaque place reçoit le meilleur joueur du poste ; un joueur hors poste
 * seulement quand aucun joueur du poste n'est libre. Puis échanges tant que la valeur totale augmente.
 */
function attribuer(joueurs: Joueur[], places: PosteCompo[]): (Joueur | undefined)[] {
  const res: (Joueur | undefined)[] = places.map(() => undefined);
  const libres = new Set(joueurs);
  const paires: { k: number; j: Joueur; v: number }[] = [];
  places.forEach((p, k) => { for (const j of joueurs) paires.push({ k, j, v: valeurPlace(j, p) }); });
  paires.sort((a, b) => b.v - a.v || a.k - b.k);
  for (const { k, j } of paires) {
    if (res[k] || !libres.has(j)) continue;
    res[k] = j;
    libres.delete(j);
  }
  // échanges entre deux places, ou avec un joueur resté libre
  for (let passe = 0; passe < 10; passe++) {
    let mieux = false;
    for (let a = 0; a < places.length; a++) {
      for (let b = a + 1; b < places.length; b++) {
        const ja = res[a], jb = res[b];
        if (!ja || !jb) continue;
        const gain = valeurPlace(ja, places[b]) + valeurPlace(jb, places[a]) - valeurPlace(ja, places[a]) - valeurPlace(jb, places[b]);
        if (gain > 0.5) { res[a] = jb; res[b] = ja; mieux = true; }
      }
      for (const r of libres) {
        const ja = res[a];
        if (ja && valeurPlace(r, places[a]) - valeurPlace(ja, places[a]) > 0.5) {
          libres.delete(r); libres.add(ja); res[a] = r; mieux = true;
        }
      }
    }
    if (!mieux) break;
  }
  return res;
}

/** Range onze joueurs choisis à la main sur les places d'une formation (chacun au poste où il est le plus à l'aise). */
export function rangerOnze(etat: EtatJeu, ids: JoueurId[], formation: Formation): JoueurId[] {
  const joueurs = ids.map((id) => etat.joueurs[id]).filter(Boolean);
  const res = attribuer(joueurs, postesFormation(formation)).map((j) => j?.id);
  const restes = ids.filter((id) => !res.includes(id));
  return res.map((id) => id ?? restes.shift()!).filter(Boolean);
}

export interface PlaceOnze {
  id: JoueurId;
  poste: PosteCompo;
  ligne: Ligne;
  aisance: Aisance;
  /** points de note effective perdus par rapport à son propre poste (pénalités réelles du match) */
  cout: number;
}

/**
 * Place de chaque titulaire (dans l'ordre des titulaires) : poste précis, aisance et coût sur la note.
 * Dans une ligne, les places sont attribuées au mieux (l'ordre des joueurs dans la liste n'y compte pas).
 */
export function placesDuOnze(etat: EtatJeu, titulaires: JoueurId[], formation: Formation): PlaceOnze[] {
  const lignes = lignesDesTitulaires(formation);
  const postes = postesFormation(formation);
  const res: PlaceOnze[] = [];
  for (const l of ORDRE_LIGNES) {
    const idx = titulaires.map((_, i) => i).filter((i) => lignes[i] === l);
    const places = idx.map((i) => postes[i]);
    const joueurs = idx.map((i) => etat.joueurs[titulaires[i]]).filter(Boolean);
    const attr = attribuer(joueurs, places);
    attr.forEach((j, k) => {
      if (!j) return;
      res[idx[k]] = {
        id: j.id, poste: places[k], ligne: l, aisance: aisance(j, places[k]),
        cout: Math.max(0, Math.round((noteEffective(j, j.ligne) - noteEffective(j, l)) * 10) / 10),
      };
    });
  }
  return titulaires.map((id, i) => res.find((p) => p?.id === id) ?? res[i]).filter(Boolean);
}

/**
 * Feuille de match exacte que le match utilisera s'il commence maintenant : la composition automatique,
 * ou la composition manuelle avec les absents remplacés. Ne modifie rien.
 */
export function feuilleDuMatch(etat: EtatJeu, club: Club): { titulaires: JoueurId[]; remplacants: JoueurId[]; changements: string[] } {
  const t = club.tactique;
  const copie: Club = { ...club, tactique: { ...t, titulaires: [...t.titulaires], remplacants: [...t.remplacants] } };
  if (!club.manager) {
    const c = compoAuto(etat, copie);
    return { ...c, changements: [] };
  }
  const changements = validerCompo(etat, copie);
  return { titulaires: copie.tactique.titulaires, remplacants: copie.tactique.remplacants, changements };
}

export function compoAuto(etat: EtatJeu, club: Club, formation = club.tactique.formation): { titulaires: JoueurId[]; remplacants: JoueurId[] } {
  const dispo = joueursDuClub(etat, club.id).filter((j) => disponible(j, etat.jour));
  const titulaires = attribuer(dispo, postesFormation(formation)).filter((j): j is Joueur => !!j).map((j) => j.id);
  const pris = new Set<JoueurId>(titulaires);
  const reste = dispo.filter((j) => !pris.has(j.id)).sort((a, b) => noteEffective(b) - noteEffective(a));
  const remplacants: JoueurId[] = [];
  const g = reste.find((j) => j.ligne === 'G');
  if (g) remplacants.push(g.id);
  for (const j of reste) { if (remplacants.length >= 7) break; if (!remplacants.includes(j.id) && j.ligne !== 'G') remplacants.push(j.id); }
  return { titulaires, remplacants };
}

/**
 * Range onze joueurs déjà choisis dans l'ordre des postes d'une formation (G, D, M, A),
 * chacun là où il joue le mieux. Sert aux changements de formation en cours de match.
 */
export function ordonnerOnze(etat: EtatJeu, ids: JoueurId[], formation: Formation): JoueurId[] {
  const besoins = besoinsFormation(formation);
  const restants = ids.map((id) => etat.joueurs[id]).filter(Boolean);
  const res: JoueurId[] = [];
  for (const l of ORDRE_LIGNES) {
    const choisis = restants.sort((a, b) => scoreSelection(b, l) - scoreSelection(a, l)).slice(0, besoins[l]);
    for (const j of choisis) { res.push(j.id); restants.splice(restants.indexOf(j), 1); }
  }
  for (const j of restants) res.push(j.id);
  const lignes = lignesDesTitulaires(formation);
  if (res.length === lignes.length) ameliorerCompo(etat, res, lignes, [], new Set(res));
  return res;
}

/**
 * Place un joueur dans le onze titulaire, à sa ligne, à la place du titulaire le moins bon de cette ligne
 * (ou là où il perd le moins s'il n'y en a pas). Le remplacé passe sur le banc. La compo devient manuelle.
 */
export function titulariser(etat: EtatJeu, club: Club, id: JoueurId): { ok: boolean; message: string } {
  const j = etat.joueurs[id];
  if (!j || j.clubId !== club.id) return { ok: false, message: "Ce joueur ne fait pas partie de l'effectif." };
  if (!disponible(j, etat.jour)) return { ok: false, message: `${j.nom} n'est pas disponible (blessé ou suspendu).` };
  const t = club.tactique;
  if (t.auto || t.titulaires.length !== 11) Object.assign(t, compoAuto(etat, club));
  t.auto = false;
  if (t.titulaires.includes(id)) return { ok: true, message: `${j.nom} est déjà dans le onze de départ.` };
  const lignes = lignesDesTitulaires(t.formation);
  let k = -1, meilleur = -Infinity;
  t.titulaires.forEach((occ, i) => {
    const o = etat.joueurs[occ];
    const l = lignes[i];
    if (j.ligne === 'G' ? l !== 'G' : l === 'G') return;
    // à sa ligne d'abord ; ailleurs seulement s'il n'y a pas de place à sa ligne
    const gain = (l === j.ligne ? 100 : 0) + noteEffective(j, l) - (o && o.clubId === club.id && disponible(o, etat.jour) ? noteEffective(o, l) : -50);
    if (gain > meilleur) { meilleur = gain; k = i; }
  });
  if (k < 0) return { ok: false, message: `Aucune place pour ${j.nom} dans cette formation.` };
  const sortant = t.titulaires[k];
  t.titulaires[k] = id;
  const b = t.remplacants.indexOf(id);
  if (b >= 0) t.remplacants[b] = sortant;
  else if (t.remplacants.length < 9) t.remplacants.push(sortant);
  else t.remplacants[t.remplacants.length - 1] = sortant;
  return { ok: true, message: `${j.nom} est titulaire au prochain match, à la place de ${etat.joueurs[sortant]?.nom ?? 'un coéquipier'}. La composition passe en mode manuel.` };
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
  const postes = postesFormation(t.formation);
  const places = placesDuOnze(etat, t.titulaires, t.formation);
  const utilises = new Set(t.titulaires);
  t.titulaires = t.titulaires.map((id, i) => {
    const j = etat.joueurs[id];
    if (j && j.clubId === club.id && disponible(j, etat.jour)) return id;
    // remplacé au même poste précis : un joueur du poste d'abord, hors poste seulement à défaut
    const p = places.find((x) => x.id === id)?.poste ?? postes[i];
    const remplacant = joueursDuClub(etat, club.id)
      .filter((x) => !utilises.has(x.id) && disponible(x, etat.jour))
      .sort((a, b) => valeurPlace(b, p) - valeurPlace(a, p))[0];
    if (!remplacant) return id;
    utilises.add(remplacant.id);
    const a = aisance(remplacant, p);
    changes.push(`${j?.nom ?? '?'} indisponible, remplacé par ${remplacant.nom}${a === 'ligne' || a === 'hors' ? ` (hors poste en ${LIBELLE_POSTE_COMPO[p]})` : ''}`);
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
export function forceEquipe(etat: EtatJeu, titulaires: JoueurId[], formation: Formation, style: Style, lignesReelles?: Ligne[], exclus = 0): Force {
  const lignes = lignesReelles ?? lignesDesTitulaires(formation);
  const parLigne: Record<Ligne, number[]> = { G: [], D: [], M: [], A: [] };
  titulaires.forEach((id, i) => {
    const j = etat.joueurs[id];
    if (j) parLigne[lignes[i] ?? j.ligne].push(noteEffective(j, lignes[i] ?? j.ligne));
  });
  // Joueurs manquants : on compte une note très basse.
  const m = (l: Ligne) => {
    const manque = (l === 'G' ? 1 : FORMATIONS[formation][l]) - parLigne[l].length;
    // joueurs exclus : on ne compte pas de « joueur fantôme », le malus d'infériorité numérique s'applique à la fin
    const xs = [...parLigne[l], ...Array(exclus > 0 ? 0 : Math.max(0, manque)).fill(35)];
    return xs.length ? moyenne(xs) : 35;
  };
  const A = m('A'), M = m('M'), D = m('D'), G = m('G');
  const f = FORMATIONS[formation], s = STYLES[style];
  const bt = bonusTactiqueDesTitulaires(etat, titulaires);
  return {
    att: 0.6 * A + 0.4 * M + f.att + s.att + bt - exclus * MATCH.malusExclu.att,
    def: 0.5 * D + 0.3 * G + 0.2 * M + f.def + s.def + bt - exclus * MATCH.malusExclu.def,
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

/**
 * Choisit la formation qui maximise la force pour l'effectif d'un club géré par l'ordinateur. Avec un entraîneur,
 * son style penche le choix (attaque ou défense) et un coach peu compétent prend parfois la 2e formation,
 * si elle n'est pas beaucoup moins bonne. Sans entraîneur : la formation la plus forte.
 */
export function meilleureFormation(etat: EtatJeu, club: Club): Formation {
  const coach = !club.manager && club.entraineur ? etat.entraineurs?.[club.entraineur] : undefined;
  const pref = coach?.style === 'offensif' ? 1 : coach?.style === 'defensif' ? -1 : 0;
  const scores: { f: Formation; s: number }[] = [];
  for (const f of Object.keys(FORMATIONS) as Formation[]) {
    const { titulaires } = compoAuto(etat, club, f);
    const force = forceEquipe(etat, titulaires, f, 'equilibre');
    scores.push({ f, s: force.att + force.def + 0.3 * pref * (force.att - force.def) });
  }
  // tri stable : à égalité, l'ordre des formations
  scores.sort((a, b) => b.s - a.s);
  if (coach && scores.length > 1 && scores[0].s - scores[1].s <= 3
    && rng(etat.graine, 'formation-coach', etat.jour, club.id).chance(borner((65 - coach.competence) / 100, 0, 0.3))) return scores[1].f;
  return scores[0]?.f ?? '4-4-2';
}

// ───────────────────────── Compositions enregistrées ─────────────────────────

export const MAX_COMPOS = 10;

type CommandeCompo =
  | { type: 'compoEnregistrer'; nom: string; id?: string }
  | { type: 'compoRenommer'; id: string; nom: string }
  | { type: 'compoSupprimer'; id: string }
  | { type: 'compoCharger'; id: string };

/** Enregistrer, renommer, supprimer ou charger une composition (formation, style, onze et banc). */
export function gererCompos(etat: EtatJeu, club: Club, cmd: CommandeCompo): { ok: boolean; message: string } {
  const t = club.tactique;
  const compos = (t.compos ??= []);
  const nomPropre = (n: string) => n.trim().replace(/\s+/g, ' ').slice(0, 30);
  const trouver = (id: string) => compos.find((c) => c.id === id);
  switch (cmd.type) {
    case 'compoEnregistrer': {
      const nom = nomPropre(cmd.nom);
      if (!nom) return { ok: false, message: 'Donne un nom à la composition.' };
      // en mode automatique, on enregistre le onze que l'ordinateur alignerait
      if (t.auto || t.titulaires.length !== 11) Object.assign(t, compoAuto(etat, club));
      const contenu = { nom, formation: t.formation, style: t.style, titulaires: [...t.titulaires], remplacants: [...t.remplacants] };
      if (cmd.id) {
        const c = trouver(cmd.id);
        if (!c) return { ok: false, message: 'Composition introuvable.' };
        Object.assign(c, contenu);
        return { ok: true, message: `« ${nom} » mise à jour.` };
      }
      if (compos.some((c) => c.nom.toLowerCase() === nom.toLowerCase())) return { ok: false, message: `Une composition s'appelle déjà « ${nom} ».` };
      if (compos.length >= MAX_COMPOS) return { ok: false, message: `${MAX_COMPOS} compositions au maximum : supprimes-en une avant.` };
      let n = compos.length + 1;
      while (compos.some((c) => c.id === `compo-${n}`)) n++;
      const c: CompoEnregistree = { id: `compo-${n}`, ...contenu };
      compos.push(c);
      return { ok: true, message: `Composition « ${nom} » enregistrée.` };
    }
    case 'compoRenommer': {
      const c = trouver(cmd.id);
      const nom = nomPropre(cmd.nom);
      if (!c) return { ok: false, message: 'Composition introuvable.' };
      if (!nom) return { ok: false, message: 'Donne un nom à la composition.' };
      if (compos.some((x) => x !== c && x.nom.toLowerCase() === nom.toLowerCase())) return { ok: false, message: `Une composition s'appelle déjà « ${nom} ».` };
      c.nom = nom;
      return { ok: true, message: 'Composition renommée.' };
    }
    case 'compoSupprimer': {
      const c = trouver(cmd.id);
      if (!c) return { ok: false, message: 'Composition introuvable.' };
      t.compos = compos.filter((x) => x !== c);
      return { ok: true, message: `« ${c.nom} » supprimée.` };
    }
    case 'compoCharger': {
      const c = trouver(cmd.id);
      if (!c) return { ok: false, message: 'Composition introuvable.' };
      t.formation = c.formation;
      t.style = c.style;
      t.titulaires = [...c.titulaires];
      t.remplacants = [...c.remplacants];
      t.auto = false;
      // joueurs partis, blessés ou suspendus : remplacés par le meilleur disponible au même poste
      const changes = validerCompo(etat, club);
      return { ok: true, message: changes.length ? `« ${c.nom} » chargée. ${changes.join(' ; ')}.` : `« ${c.nom} » chargée.` };
    }
  }
}
