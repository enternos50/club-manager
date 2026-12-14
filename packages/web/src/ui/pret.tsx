/** Partie en ligne : « Prêt » (le temps avance quand tout le monde l'est) ; l'hôte peut forcer. */
import { Check, FastForward, Hourglass, WifiOff } from 'lucide-preact';
import { declarerPret, forcerAvance, useEnLigne } from '../jeu/enligne';

export function BoutonPret() {
  const { salon, moi, connecte } = useEnLigne();
  if (!salon) return null;
  if (!connecte) return <button class="continuer" disabled><span class="roue" /> Reconnexion…</button>;
  const pret = !!salon.joueurs.find((j) => j.id === moi)?.pret;
  const attendus = salon.joueurs.filter((j) => !j.pret).map((j) => `${j.nom}${j.connecte ? '' : ' (absent)'}`);
  return (
    <div class="avancer">
      <ul class="liste-prets" title={`Partie ${salon.code}`}>
        {salon.joueurs.map((j) => (
          <li key={j.id} class={j.pret ? 'pret' : j.connecte ? '' : 'absent'} aria-label={`${j.nom} : ${j.pret ? 'prêt' : j.connecte ? 'pas encore prêt' : 'absent'}`}>
            {j.pret ? <Check size={12} class="ic" /> : j.connecte ? <Hourglass size={12} class="ic" /> : <WifiOff size={12} class="ic" />}
            {j.id === moi ? 'Moi' : j.nom}{j.id !== moi && j.connecte && j.activite ? ` · ${j.activite}` : ''}
          </li>
        ))}
        <li class="code">code {salon.code}</li>
      </ul>
      <button class={`continuer ${pret ? 'secondaire' : ''}`} onClick={() => declarerPret(!pret)}>
        {pret ? 'Annuler' : 'Prêt'} <Check size={14} class="ic" />
      </button>
      {pret && moi === salon.hote && (
        <button class="continuer secondaire" title={`Avancer sans attendre ${attendus.join(', ')}`} onClick={forcerAvance}>Forcer <FastForward size={14} class="ic" /></button>
      )}
    </div>
  );
}
