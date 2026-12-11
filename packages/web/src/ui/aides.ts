import { compoAuto } from '@club-manager/engine';
import type { Club, ClubId, EtatJeu, Match } from '@club-manager/engine';
import { matchEnDirect } from './direct-en-cours';

/** Match regardé en direct et pas fini : son score (déjà calculé) ne doit pas apparaître ailleurs. */
function cache(m: Match): boolean {
  return matchEnDirect() === m.id;
}

export function matchsDe(etat: EtatJeu, club: ClubId): Match[] {
  return Object.values(etat.matchs).filter((m) => m.dom === club || m.ext === club).sort((a, b) => a.jour - b.jour);
}

/** Résultat vu par un club (tirs au but compris). */
export function resultat(m: Match, club: ClubId): 'V' | 'N' | 'D' | null {
  if (!m.score || cache(m)) return null;
  const dom = m.dom === club;
  const [a, b] = dom ? m.score : [m.score[1], m.score[0]];
  if (a !== b) return a > b ? 'V' : 'D';
  if (m.tab) {
    const [ta, tb] = dom ? m.tab : [m.tab[1], m.tab[0]];
    return ta > tb ? 'V' : 'D';
  }
  return 'N';
}

export function scoreTexte(m: Match): string {
  if (cache(m)) return 'En direct';
  if (!m.score) return '–';
  let s = `${m.score[0]} - ${m.score[1]}`;
  if (m.tab) s += ` (${m.tab[0]}-${m.tab[1]} tab)`;
  else if (m.prolongation) s += ' a.p.';
  return s;
}

export function pourcent(x: number): string {
  return `${Math.round(x * 100)} %`;
}

/** Place du joueur dans la feuille de match, composition automatique comprise. */
export function roleDans(etat: EtatJeu, club: Club, id: string): [string, string] {
  const t = club.tactique;
  const feuille = t.auto || t.titulaires.length !== 11 ? compoAuto(etat, club) : t;
  return feuille.titulaires.includes(id) ? ['Titulaire', 'vert'] : feuille.remplacants.includes(id) ? ['Remplaçant', 'orange'] : ['Hors groupe', 'gris'];
}
