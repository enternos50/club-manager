/**
 * Simulation d'un match : buts (loi de Poisson), buteurs, passeurs, remplacements,
 * blessures, prolongation et tirs au but, notes des joueurs, fatigue, forme, moral.
 */
import { compoAuto, forceEquipe, lignesDesTitulaires, noteEffective, validerCompo, type Force } from '../club/compo';
import { blesser, probaBlessureMatch } from '../joueurs/blessures';
import { ENERGIE, MATCH, STYLES } from '../reglages';
import { borner, rng, type Rng } from '../rng';
import { moyenne } from '../util';
import type { Club, EtatJeu, EvenementMatch, Joueur, JoueurId, Ligne, Match } from '../types';

export function lambdas(fd: Force, fe: Force, neutre: boolean): [number, number] {
  const bd = neutre ? MATCH.baseNeutre : MATCH.baseDomicile;
  const be = neutre ? MATCH.baseNeutre : MATCH.baseExterieur;
  const ld = bd * Math.exp((fd.att - fe.def) / MATCH.diviseur);
  const le = be * Math.exp((fe.att - fd.def) / MATCH.diviseur);
  return [borner(ld, MATCH.lambdaMin, MATCH.lambdaMax), borner(le, MATCH.lambdaMin, MATCH.lambdaMax)];
}

function poissonPmf(l: number, k: number): number {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
}

/** Probabilités exactes victoire / nul / défaite du club à domicile. */
export function cotes(ld: number, le: number): [number, number, number] {
  let v = 0, n = 0, d = 0;
  for (let a = 0; a <= 12; a++) {
    const pa = poissonPmf(ld, a);
    for (let b = 0; b <= 12; b++) {
      const p = pa * poissonPmf(le, b);
      if (a > b) v += p; else if (a === b) n += p; else d += p;
    }
  }
  const t = v + n + d;
  return [v / t, n / t, d / t];
}

interface Equipe {
  club: Club;
  force: Force;
  titulaires: JoueurId[];
  lignes: Record<JoueurId, Ligne>;
  remplacants: JoueurId[];
  entree: Record<JoueurId, number>;
  sortie: Record<JoueurId, number>;
  changements: number;
}

/** Prépare la composition d'un club pour le match (automatique pour l'ordinateur). */
export function preparerEquipe(etat: EtatJeu, club: Club): Equipe {
  if (!club.manager) Object.assign(club.tactique, compoAuto(etat, club));
  else validerCompo(etat, club);
  const t = club.tactique;
  const lignesF = lignesDesTitulaires(t.formation);
  const lignes: Record<JoueurId, Ligne> = {};
  t.titulaires.forEach((id, i) => { lignes[id] = lignesF[i] ?? etat.joueurs[id].ligne; });
  const entree: Record<JoueurId, number> = {};
  for (const id of t.titulaires) entree[id] = 0;
  return {
    club, force: forceEquipe(etat, t.titulaires, t.formation, t.style), titulaires: [...t.titulaires], lignes,
    remplacants: [...t.remplacants], entree, sortie: {}, changements: 0,
  };
}

function surLeTerrain(e: Equipe, minute: number): JoueurId[] {
  return Object.keys(e.entree).filter((id) => e.entree[id] <= minute && (e.sortie[id] ?? 999) > minute);
}

function remplacer(etat: EtatJeu, e: Equipe, sortant: JoueurId, minute: number, evts: EvenementMatch[]): void {
  e.sortie[sortant] = minute;
  if (e.changements >= 5) return;
  const l = e.lignes[sortant];
  const candidats = e.remplacants.filter((id) => !(id in e.entree));
  if (!candidats.length) return;
  const entrant = candidats.sort((a, b) => noteEffective(etat.joueurs[b], l) - noteEffective(etat.joueurs[a], l))[0];
  e.entree[entrant] = minute;
  e.lignes[entrant] = l;
  e.changements++;
  evts.push({ minute, type: 'remplacement', club: e.club.id, joueur: entrant, remplace: sortant });
}

function choisirJoueur(etat: EtatJeu, r: Rng, e: Equipe, minute: number, poids: Record<Ligne, number>, exclure?: JoueurId): JoueurId | undefined {
  const ids = surLeTerrain(e, minute).filter((id) => id !== exclure);
  if (!ids.length) return undefined;
  return r.choisirPondere(ids, (id) => poids[e.lignes[id]] * Math.pow(Math.max(30, etat.joueurs[id].note) / 70, 4));
}

function ajouterButs(etat: EtatJeu, r: Rng, e: Equipe, n: number, min: number, max: number, evts: EvenementMatch[]): void {
  for (let i = 0; i < n; i++) {
    const minute = r.entier(min, max);
    const buteur = choisirJoueur(etat, r, e, minute, MATCH.poidsButeur);
    if (!buteur) continue;
    const passeur = r.chance(MATCH.partPasse) ? choisirJoueur(etat, r, e, minute, MATCH.poidsPasseur, buteur) : undefined;
    evts.push({ minute, type: 'but', club: e.club.id, joueur: buteur, passeur });
  }
}

function tirsAuBut(etat: EtatJeu, r: Rng, a: Equipe, b: Equipe, evts: EvenementMatch[]): [number, number] {
  const tireurs = (e: Equipe) => surLeTerrain(e, 119).filter((id) => e.lignes[id] !== 'G').sort((x, y) => etat.joueurs[y].note - etat.joueurs[x].note);
  const gardien = (e: Equipe) => surLeTerrain(e, 119).find((id) => e.lignes[id] === 'G');
  const ta = tireurs(a), tb = tireurs(b);
  const ga = etat.joueurs[gardien(a) ?? ta[0]], gb = etat.joueurs[gardien(b) ?? tb[0]];
  let sa = 0, sb = 0;
  const tir = (e: Equipe, liste: JoueurId[], i: number, gardienAdverse: Joueur) => {
    const id = liste[i % liste.length];
    const p = borner(MATCH.reussiteTab + (etat.joueurs[id].note - gardienAdverse.note) / 200, 0.5, 0.92);
    const ok = r.chance(p);
    evts.push({ minute: 121, type: 'tab', club: e.club.id, joueur: id, reussi: ok });
    return ok ? 1 : 0;
  };
  for (let i = 0; i < 5; i++) {
    sa += tir(a, ta, i, gb);
    if (sa > sb + (5 - i)) break;
    sb += tir(b, tb, i, ga);
    if (sb > sa + (4 - i) || sa > sb + (4 - i)) break;
  }
  let i = 5;
  while (sa === sb && i < 40) { sa += tir(a, ta, i, gb); sb += tir(b, tb, i, ga); i++; }
  if (sa === sb) sa++;
  return [sa, sb];
}

/** Score cumulé d'une double confrontation (du point de vue du club à domicile du match retour). */
function cumulAller(etat: EtatJeu, m: Match): [number, number] {
  if (!m.aller) return [0, 0];
  const a = etat.matchs[m.aller];
  if (!a?.score) return [0, 0];
  // au retour, l'équipe « dom » était « ext » à l'aller
  return [a.score[1], a.score[0]];
}

export function simulerMatch(etat: EtatJeu, m: Match): void {
  const r = rng(etat.graine, 'match', m.id);
  const dom = preparerEquipe(etat, etat.clubs[m.dom]);
  const ext = preparerEquipe(etat, etat.clubs[m.ext]);
  const [ld, le] = lambdas(dom.force, ext.force, m.neutre);
  m.cotes = cotes(ld, le);
  const evts: EvenementMatch[] = [];

  // Blessures en cours de match puis remplacements tactiques.
  const blesses: Joueur[] = [];
  for (const e of [dom, ext]) {
    for (const id of e.titulaires) {
      const j = etat.joueurs[id];
      if (r.chance(probaBlessureMatch(etat, j, 90))) {
        const minute = r.entier(1, 89);
        evts.push({ minute, type: 'blessure', club: e.club.id, joueur: id });
        blesses.push(j);
        remplacer(etat, e, id, minute, evts);
      }
    }
    const nbChangements = r.entier(2, 4);
    // minutes dans l'ordre, et jamais un joueur déjà sorti (blessé ou remplacé plus tard dans le match)
    const minutes = Array.from({ length: nbChangements }, () => r.entier(55, 85)).sort((a, b) => a - b);
    for (const minute of minutes) {
      if (e.changements >= 5) break;
      const fatigues = surLeTerrain(e, minute).filter((id) => e.lignes[id] !== 'G' && e.entree[id] === 0 && !(id in e.sortie))
        .sort((a, b) => etat.joueurs[a].energie - etat.joueurs[b].energie);
      if (fatigues.length) remplacer(etat, e, fatigues[0], minute, evts);
    }
  }

  let bd = r.poisson(ld), be = r.poisson(le);
  ajouterButs(etat, r, dom, bd, 1, 90, evts);
  ajouterButs(etat, r, ext, be, 1, 90, evts);
  for (const [e, l] of [[dom, ld], [ext, le]] as [Equipe, number][]) {
    const n = r.poisson(l * 1.6);
    for (let k = 0; k < n; k++) {
      const minute = r.entier(1, 90);
      const joueur = choisirJoueur(etat, r, e, minute, MATCH.poidsButeur);
      if (joueur) evts.push({ minute, type: r.choisir(['occasion', 'arret', 'arret', 'poteau'] as const), club: e.club.id, joueur });
    }
  }

  let dureeMatch = 90;
  m.prolongation = false; m.tab = null;
  if (m.elimination) {
    const [ca, cb] = cumulAller(etat, m);
    if (bd + ca === be + cb) {
      m.prolongation = true; dureeMatch = 120;
      const pd = r.poisson(ld / 3), pe = r.poisson(le / 3);
      ajouterButs(etat, r, dom, pd, 91, 120, evts);
      ajouterButs(etat, r, ext, pe, 91, 120, evts);
      bd += pd; be += pe;
      if (bd + ca === be + cb) m.tab = tirsAuBut(etat, r, dom, ext, evts);
    }
  }
  m.score = [bd, be];
  m.evenements = evts.sort((a, b) => a.minute - b.minute);
  m.joue = true;

  // Notes, statistiques et état des joueurs.
  m.notes = {};
  m.compos = { dom: Object.keys(dom.entree), ext: Object.keys(ext.entree) };
  for (const [e, bp, bc] of [[dom, bd, be], [ext, be, bd]] as [Equipe, number, number][]) {
    appliquerApresMatch(etat, r, m, e, bp, bc, dureeMatch);
  }
  for (const j of blesses) blesser(etat, j, rng(etat.graine, 'blessure', m.id, j.id), 'match');
}

function appliquerApresMatch(etat: EtatJeu, r: Rng, m: Match, e: Equipe, bp: number, bc: number, duree: number): void {
  const resultat = bp > bc ? 1 : bp < bc ? -1 : 0;
  const ids = Object.keys(e.entree);
  const moyenneEquipe = moyenne(ids.map((id) => etat.joueurs[id].note));
  const buts: Record<string, number> = {}, passes: Record<string, number> = {};
  for (const ev of m.evenements) {
    if (ev.type !== 'but' || ev.club !== e.club.id) continue;
    if (ev.joueur) buts[ev.joueur] = (buts[ev.joueur] ?? 0) + 1;
    if (ev.passeur) passes[ev.passeur] = (passes[ev.passeur] ?? 0) + 1;
  }
  const fatigueStyle = STYLES[e.club.tactique.style].fatigue;
  for (const id of ids) {
    const j = etat.joueurs[id];
    const minutes = Math.max(1, (e.sortie[id] ?? duree) - e.entree[id]);
    const l = e.lignes[id];
    let note = 6.3 + 0.4 * resultat + 0.9 * (buts[id] ?? 0) + 0.5 * (passes[id] ?? 0) + (j.note - moyenneEquipe) / 20 + r.normal(0, 0.4);
    if ((l === 'G' || l === 'D') && bc === 0) note += 0.5;
    if (l === 'G' || l === 'D') note += 0.2 - 0.25 * bc;
    note = borner(Math.round(note * 10) / 10, 3, 10);
    m.notes![id] = note;
    const s = j.stats;
    s.matchs++; s.minutes += minutes; s.buts += buts[id] ?? 0; s.passes += passes[id] ?? 0; s.sommeNotes += note;
    if (e.entree[id] === 0) s.titularisations++;
    const perte = (ENERGIE.perteMatch + fatigueStyle + (j.age > 30 ? 2 : 0)) * (minutes / 90) / j.traits.physique;
    j.energie = Math.max(0, j.energie - perte);
    j.forme = borner(j.forme * 0.7 + (note - 6.45) * 0.6, -3, 3);
    j.perf = j.perf * 0.85 + 0.15 * (note - 6.5);
  }
  // Temps de jeu et moral de tout l'effectif.
  const joues = new Set(ids);
  const seuilTitulaire = [...e.club.effectif].map((id) => etat.joueurs[id]?.note ?? 0).sort((a, b) => b - a)[10] ?? 0;
  for (const id of e.club.effectif) {
    const j = etat.joueurs[id];
    if (!j) continue;
    const minutes = joues.has(id) ? Math.max(1, (e.sortie[id] ?? duree) - e.entree[id]) : 0;
    const blesse = j.blessure && j.blessure.jusqua > etat.jour;
    if (!blesse) j.tempsJeu = j.tempsJeu * 0.88 + 0.12 * Math.min(1, minutes / 90);
    j.moral = borner(j.moral + 2 * resultat + (joues.has(id) ? 0.5 : 0) - (!joues.has(id) && !blesse && j.note >= seuilTitulaire ? 1.5 : 0), 5, 100);
    if (!joues.has(id)) j.forme *= 0.92;
  }
}
