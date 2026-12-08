/** Match regardé en direct et pas encore terminé (ni passé) : tant qu'il dure, le temps ne peut pas avancer. */
import { useEffect } from 'preact/hooks';
import type { MatchId } from '@club-manager/engine';
import { idPartie, rafraichir } from '../jeu/session';

const CLE = 'cm-direct';
// gardé le temps de l'onglet : un rechargement ne doit pas libérer le temps ni dévoiler le résultat
let direct: { partie: string | null; match: MatchId } | null = lire();

function lire(): typeof direct {
  try { return JSON.parse(sessionStorage.getItem(CLE) ?? 'null'); } catch { return null; }
}

export function matchEnDirect(): MatchId | null {
  return direct && direct.partie === idPartie() ? direct.match : null;
}

export function signalerDirect(match: MatchId, enCours: boolean): void {
  if (enCours === (matchEnDirect() === match)) return;
  direct = enCours ? { partie: idPartie(), match } : null;
  try { sessionStorage.setItem(CLE, JSON.stringify(direct)); } catch { /* navigation privée */ }
  rafraichir();
}

/** Pour la page du match : suit son direct (y compris repris après un rechargement). */
export function useSuiviDirect(match: MatchId, direct: boolean, enCours: boolean): void {
  useEffect(() => { if (direct) signalerDirect(match, enCours); }, [match, direct, enCours]);
}
