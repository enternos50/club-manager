/** Bouton « Continuer » / « Jouer le match » : avance le temps et ouvre le match en direct s'il y en a un. */
import { afficherMessage, continuer } from '../jeu/session';
import { aller } from './routeur';

export async function lancerContinuer(ecranActuel: string): Promise<void> {
  const res = await continuer();
  if (res.match) aller(`match/${res.match}?direct=1`);
  else {
    if (res.arret) afficherMessage(res.arret, 'info');
    if (ecranActuel !== 'tableau') aller('tableau');
  }
}
