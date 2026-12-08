import { dateDe, formaterDate, libelleSaison } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Ecusson, Vide, Division } from '../ui/commun';
import { matchsDe, resultat, scoreTexte } from '../ui/aides';
import { lien } from '../ui/routeur';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function Calendrier() {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const matchs = matchsDe(e, clubId);
  const parMois = new Map<string, typeof matchs>();
  for (const m of matchs) {
    const d = dateDe(m.jour);
    const cle = `${MOIS[d.mois - 1]} ${d.annee}`;
    if (!parMois.has(cle)) parMois.set(cle, []);
    parMois.get(cle)!.push(m);
  }
  const bilan = { V: 0, N: 0, D: 0 };
  for (const m of matchs) { const r = resultat(m, clubId); if (r) bilan[r]++; }

  return (
    <div class="pile">
      <div class="resume-chiffres">
        <div><strong>{matchs.length}</strong><small>matchs prévus en {libelleSaison(e.saison)}</small></div>
        <div><strong class="vert">{bilan.V}</strong><small>victoires</small></div>
        <div><strong>{bilan.N}</strong><small>nuls</small></div>
        <div><strong class="rouge">{bilan.D}</strong><small>défaites</small></div>
      </div>
      {[...parMois.entries()].map(([mois, ms]) => (
        <Carte key={mois} titre={mois[0].toUpperCase() + mois.slice(1)}>
          <ul class="liste-matchs">
            {ms.map((m) => {
              const adv = m.dom === clubId ? m.ext : m.dom;
              const r = resultat(m, clubId);
              return (
                <li key={m.id} class={m.joue ? '' : 'a-venir'}>
                  <a href={lien(`match/${m.id}`)} class="ligne-match">
                    <small class="muet date">{formaterDate(m.jour, true)}</small>
                    <small class="comp" title={m.tour}>{m.comp}</small>
                    <span class="adv">{m.dom === clubId ? 'vs ' : '@ '}<Ecusson club={e.clubs[adv]} taille={16} /> {e.clubs[adv]?.nom} <Division etat={e} comp={m.comp} club={adv} /></span>
                    <span class="score">{m.joue ? scoreTexte(m) : <small class="muet">{m.tour}</small>}</span>
                    {r && <span class={`pastille-res r-${r}`}>{r}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </Carte>
      ))}
      <p class="muet petit-texte">Les tours suivants des coupes apparaissent après chaque tirage.</p>
    </div>
  );
}
