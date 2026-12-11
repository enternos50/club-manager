import { useState } from 'preact/hooks';
import { Ambulance, Banknote, Briefcase, CalendarDays, Circle, FilePen, Globe, Hand, Info, Landmark, LogOut, PenLine, Repeat, Sprout, Swords, TrendingDown, TrendingUp, Trophy } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { actualitesPour, formaterDate } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Onglets, Vide } from '../ui/commun';
import { lien } from '../ui/routeur';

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
        <div class="fil-actus">
          {grouper(liste).map(([jour, items]) => (
            <section key={jour}>
              <h3 class="fil-date">{formaterDate(jour)}</h3>
              <ul>
                {items.map((a, i) => {
                  const I = ICONES[a.type] ?? Circle;
                  return (
                    <li key={i}>
                      <span class="fil-ico"><I size={18} /></span>
                      <p>{a.texte}{a.entraineur && e.entraineurs?.[a.entraineur] ? <> <a href={lien(`entraineur/${a.entraineur}`)}>Fiche ›</a></> : null}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Carte>
  );
}

/** Regroupe les actualités (déjà triées) par jour, dans l'ordre. */
function grouper<T extends { jour: number }>(liste: T[]): [number, T[]][] {
  const groupes: [number, T[]][] = [];
  for (const a of liste) {
    const dernier = groupes[groupes.length - 1];
    if (dernier && dernier[0] === a.jour) dernier[1].push(a); else groupes.push([a.jour, [a]]);
  }
  return groupes;
}
