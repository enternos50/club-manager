/** Pendant le mercato : on choisit d'avancer d'un jour ou d'une semaine (barre du haut et Bureau). */
import { FastForward, Hourglass, Play } from 'lucide-preact';
import { finMercato, prochainMatch } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { lancerContinuer } from './continuer';
import { enLigne } from '../jeu/enligne';
import { BoutonPret } from './pret';

function restant(jour: number): string {
  const n = (finMercato(jour) ?? jour) - jour;
  return n <= 0 ? 'Dernier jour du mercato' : `Mercato : encore ${n} jour${n > 1 ? 's' : ''}`;
}

export function AvancerBarre({ ecran }: { ecran: string }) {
  const { etat, occupe } = useJeu();
  const e = etat!;
  const club = e.managers[MOI].club;
  const jourDeMatch = !!club && (prochainMatch(e, club)?.jour ?? Infinity) <= e.jour;
  return (
    <div class="avancer">
      <small>{restant(e.jour)}</small>
      {occupe ? <button class="continuer" disabled><span class="roue" /> Simulation…</button>
        : jourDeMatch ? <button class="continuer" onClick={() => lancerContinuer(ecran, 1)}>{ecran === 'avant-match' ? 'Lancer le match' : 'Préparer le match'} <Play size={14} class="ic" fill="currentColor" /></button>
          : (
            <>
              <button class="continuer secondaire" onClick={() => lancerContinuer(ecran, 1)}>1 jour <Play size={14} class="ic" fill="currentColor" /></button>
              <button class="continuer" onClick={() => lancerContinuer(ecran, 7)}>1 semaine <FastForward size={14} class="ic" fill="currentColor" /></button>
            </>
          )}
    </div>
  );
}

/** Version large du Bureau ; `match` est le jour du prochain match du club. */
export function AvancerBureau({ ecran, match }: { ecran: string; match?: number }) {
  const { etat, occupe } = useJeu();
  const e = etat!;
  const dans = match === undefined ? null : match - e.jour;
  if (enLigne()) return <div class="avancer-bureau"><BoutonPret /><p>{restant(e.jour)}</p></div>;
  return (
    <div class="avancer-bureau">
      {occupe ? <button class="jaune gros" disabled><Hourglass size={18} class="ic" /> Simulation…</button>
        : dans !== null && dans <= 0 ? <button class="jaune gros" onClick={() => lancerContinuer(ecran, 1)}><Play size={16} class="ic" fill="currentColor" /> Préparer le match</button>
          : (
            <div>
              <button class="secondaire gros" onClick={() => lancerContinuer(ecran, 1)}><Play size={16} class="ic" fill="currentColor" /> 1 jour</button>
              <button class="jaune gros" onClick={() => lancerContinuer(ecran, 7)}><FastForward size={18} class="ic" fill="currentColor" /> 1 semaine</button>
            </div>
          )}
      <p>{restant(e.jour)}{dans !== null && dans > 0 ? ` · match dans ${dans} j, joué en direct` : ''}</p>
    </div>
  );
}
