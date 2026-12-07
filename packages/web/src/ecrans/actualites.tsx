import { useState } from 'preact/hooks';
import { actualitesPour, formaterDate } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Onglets, Vide } from '../ui/commun';

const ICONES: Record<string, string> = {
  transfert: '💸', pret: '🔁', offre: '📝', contrat: '✍️', blessure: '🚑', board: '🏛️', emploi: '💼', licenciement: '🚪',
  trophee: '🏆', europe: '🌍', promotion: '⬆️', relegation: '⬇️', barrage: '⚔️', retraite: '👋', jeunes: '🌱', saison: '📅', info: 'ℹ️',
};

export function Actualites() {
  const { etat } = useJeu();
  const e = etat!;
  const [filtre, setFiltre] = useState<'miennes' | 'toutes'>('miennes');
  const club = e.managers[MOI].club;
  const liste = actualitesPour(e, MOI, 400).filter((a) => filtre === 'toutes' || a.prive === MOI || (club && a.clubs.includes(club)));
  return (
    <Carte>
      <Onglets valeur={filtre} changer={setFiltre} choix={[['miennes', 'Mon club'], ['toutes', 'Tout le football']]} />
      {liste.length === 0 ? <Vide>Aucune actualité.</Vide> : (
        <ul class="liste-actus">
          {liste.map((a, i) => (
            <li key={i}><span class="ico">{ICONES[a.type] ?? '•'}</span><small class="muet">{formaterDate(a.jour)}</small> {a.texte}</li>
          ))}
        </ul>
      )}
    </Carte>
  );
}
