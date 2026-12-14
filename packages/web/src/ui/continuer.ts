/** Bouton « Continuer » / « Jouer le match » : avance le temps et ouvre le match en direct s'il y en a un. */
import { messagesPour } from '@club-manager/engine';
import { afficherMessage, continuer, idPartie, MOI, partie, rafraichir } from '../jeu/session';
import { aller } from './routeur';
import { matchEnDirect, signalerDirect } from './direct-en-cours';
import { declarerPret, enLigne } from '../jeu/enligne';
import { prochainMatch, type ResumeAvance } from '@club-manager/engine';

/** Messages déjà là avant le premier « Continuer » dont on n'a pas encore montré les nouveautés. */
let repere: { partie: string | null; avant: Set<string> } | null = null;

/** Identifiants connus avant d'avancer, ou null s'il n'y a rien à annoncer. */
export function dejaConnus(): Set<string> | null {
  return repere && repere.partie === idPartie() ? repere.avant : null;
}

export function nouveautesVues(): void {
  repere = null;
  rafraichir();
}

/**
 * `jouer` : lance notre match du jour (« Lancer le match ») au lieu de s'arrêter sur l'avant-match.
 * Depuis l'écran d'avant-match, continuer lance toujours le match.
 */
export async function lancerContinuer(ecranActuel: string, dureeMax?: number, jouer = false): Promise<void> {
  // un match en direct n'est pas fini : on y retourne au lieu d'avancer la saison
  const live = matchEnDirect();
  if (live) { aller(`match/${live}?direct=1`); return; }
  // à plusieurs, le temps avance quand tout le monde est prêt
  if (enLigne()) { declarerPret(true); return; }
  const avant = dejaConnus() ?? new Set(messagesPour(partie(), MOI).map((m) => m.id));
  const res = await continuer(dureeMax, jouer || ecranActuel === 'avant-match');
  // match en direct : on change de page d'abord, la fenêtre attendra qu'on en sorte
  if (res.match) { signalerDirect(res.match, true); aller(`match/${res.match}?direct=1`); }
  repere = { partie: idPartie(), avant };
  // jour de notre match : l'avant-match s'affiche avant le direct
  if (res.avantMatch) { aller('avant-match'); rafraichir(); return; }
  // fin du championnat : le bilan de la saison s'ouvre (après le match en direct s'il y en avait un)
  if (res.finSaison && !res.match) { aller('fin-saison'); rafraichir(); return; }
  if (!res.match) {
    if (res.arret) afficherMessage(res.arret, 'info');
    if (ecranActuel !== 'tableau') aller('tableau');
    rafraichir();
  }
}

/** En ligne : le serveur a avancé la partie. `connus` : nos messages d'avant l'avancée. */
export function apresAvance(resume: ResumeAvance, connus: Set<string>): void {
  const e = partie();
  const club = e.managers[MOI].club;
  const match = resume.matchs.find((id) => e.matchs[id]?.dom === club || e.matchs[id]?.ext === club);
  repere = { partie: idPartie(), avant: dejaConnus() ?? connus };
  if (match) { signalerDirect(match, true); aller(`match/${match}?direct=1`); }
  else if (resume.finSaison) aller('fin-saison');
  else {
    afficherMessage(resume.raison, 'info');
    if (club && (prochainMatch(e, club)?.jour ?? Infinity) <= e.jour) aller('avant-match');
    else if (location.hash.startsWith('#/avant-match')) aller('tableau');
  }
  rafraichir();
}
