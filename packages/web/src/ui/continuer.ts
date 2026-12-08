/** Bouton « Continuer » / « Jouer le match » : avance le temps et ouvre le match en direct s'il y en a un. */
import { messagesPour } from '@club-manager/engine';
import { afficherMessage, continuer, idPartie, MOI, partie, rafraichir } from '../jeu/session';
import { aller } from './routeur';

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

export async function lancerContinuer(ecranActuel: string, dureeMax?: number): Promise<void> {
  const avant = dejaConnus() ?? new Set(messagesPour(partie(), MOI).map((m) => m.id));
  const res = await continuer(dureeMax);
  // match en direct : on change de page d'abord, la fenêtre attendra qu'on en sorte
  if (res.match) aller(`match/${res.match}?direct=1`);
  repere = { partie: idPartie(), avant };
  if (!res.match) {
    if (res.arret) afficherMessage(res.arret, 'info');
    if (ecranActuel !== 'tableau') aller('tableau');
    rafraichir();
  }
}
