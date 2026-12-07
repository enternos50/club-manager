import { useState } from 'preact/hooks';
import { Ambulance, Banknote, Briefcase, CalendarDays, Circle, FilePen, Globe, Hand, Info, Landmark, LogOut, PenLine, Repeat, Sprout, Swords, TrendingDown, TrendingUp, Trophy } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { actualitesPour, formaterDate } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Onglets, Vide } from '../ui/commun';

const ICONES: Record<string, LucideIcon> = {
  transfert: Banknote, pret: Repeat, offre: FilePen, contrat: PenLine, blessure: Ambulance, board: Landmark, emploi: Briefcase, licenciement: LogOut,
  trophee: Trophy, europe: Globe, promotion: TrendingUp, relegation: TrendingDown, barrage: Swords, retraite: Hand, jeunes: Sprout, saison: CalendarDays, info: Info,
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
            <li key={i}><span class="ico">{(() => { const I = ICONES[a.type] ?? Circle; return <I size={16} />; })()}</span><small class="muet">{formaterDate(a.jour)}</small> {a.texte}</li>
          ))}
        </ul>
      )}
    </Carte>
  );
}
