/** Statistiques de la saison en cours (buteurs, passeurs, notes), entraîneurs (classement historique, Panthéon, records) et historique des saisons du manager. */
import { useState } from 'preact/hooks';
import { CircleCheck, CircleX, UserRound } from 'lucide-preact';
import { classementsJoueurs, libelleSaison, saisonsDuManager, type EtatJeu, type SaisonManager, type StatJoueur } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Ecusson, NomClub, nomCompetition, NoteMatch, Onglets, Vide } from '../ui/commun';
import { Trophee } from '../ui/trophees';
import { Entraineurs } from './stats-entraineurs';
import { lien } from '../ui/routeur';
import './statistiques.css';

type Vue = 'joueurs' | 'entraineurs' | 'saisons';

export function EcranStatistiques({ vue: vueParam }: { vue?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const [vue, setVue] = useState<Vue>(vueParam === 'saisons' || vueParam === 'entraineurs' ? vueParam : 'joueurs');
  return (
    <div class="pile">
      <div>
        <h1>Statistiques</h1>
        <Onglets valeur={vue} changer={setVue} choix={[['joueurs', 'Joueurs'], ['entraineurs', 'Entraîneurs'], ['saisons', 'Mes saisons']]} />
      </div>
      {vue === 'joueurs' ? <Joueurs etat={e} /> : vue === 'entraineurs' ? <Entraineurs etat={e} /> : <Saisons etat={e} />}
    </div>
  );
}

type Mesure = 'buteurs' | 'passeurs' | 'notes';

function Joueurs({ etat }: { etat: EtatJeu }) {
  const monClub = etat.managers[MOI].club;
  const [portee, setPortee] = useState<'club' | 'comp'>(monClub ? 'club' : 'comp');
  const [mesure, setMesure] = useState<Mesure>('buteurs');
  const [compClub, setCompClub] = useState('');
  const [compChoisie, setComp] = useState((monClub && etat.clubs[monClub].ligue) || 'L1');
  // compétitions où mon club a déjà joué
  const miennes = monClub
    ? [...new Set(Object.values(etat.matchs).filter((m) => m.joue && (m.dom === monClub || m.ext === monClub)).map((m) => m.comp))]
    : [];
  const club = portee === 'club' ? monClub ?? undefined : undefined;
  const comp = portee === 'comp' ? compChoisie : miennes.includes(compClub) ? compClub : undefined;
  const c = classementsJoueurs(etat, { club, comp });
  const liste = c[mesure];
  return (
    <Carte titre={`Saison ${libelleSaison(etat.saison)}`}>
      {monClub && (
        <div class="puces">
          <button class={`puce ${portee === 'club' ? 'actif' : ''}`} onClick={() => setPortee('club')}>Mon club</button>
          <button class={`puce ${portee === 'comp' ? 'actif' : ''}`} onClick={() => setPortee('comp')}>Toute une compétition</button>
        </div>
      )}
      <label class="champ st-choix">
        <span>Compétition</span>
        {portee === 'club' ? (
          <select value={comp ?? ''} onChange={(ev) => setCompClub((ev.target as HTMLSelectElement).value)}>
            <option value="">Toutes</option>
            {miennes.map((id) => <option key={id} value={id}>{nomCompetition(etat, id)}</option>)}
          </select>
        ) : (
          <select value={compChoisie} onChange={(ev) => setComp((ev.target as HTMLSelectElement).value)}>
            {Object.values(etat.competitions).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
          </select>
        )}
      </label>
      <Onglets valeur={mesure} changer={setMesure} choix={[['buteurs', 'Buteurs'], ['passeurs', 'Passeurs'], ['notes', 'Notes']]} />
      {liste.length === 0 ? <Vide>Rien à classer pour le moment.</Vide> : <Table etat={etat} liste={liste} mesure={mesure} avecClub={!club} />}
      {mesure === 'notes' && liste.length > 0 && <p class="muet petit-texte">Note moyenne, à partir de {c.matchsMin} match{c.matchsMin > 1 ? 's' : ''} joué{c.matchsMin > 1 ? 's' : ''}.</p>}
    </Carte>
  );
}

const COLONNE: Record<Mesure, string> = { buteurs: 'Buts', passeurs: 'Passes', notes: 'Note' };

function Table({ etat, liste, mesure, avecClub }: { etat: EtatJeu; liste: StatJoueur[]; mesure: Mesure; avecClub: boolean }) {
  const monClub = etat.managers[MOI].club;
  return (
    <table class="table st-table">
      <thead><tr><th class="num">#</th><th>Joueur</th><th class="num">Matchs</th><th class="num">{COLONNE[mesure]}</th></tr></thead>
      <tbody>
        {liste.map((s, i) => {
          const club = etat.clubs[s.club];
          return (
            <tr key={s.joueur} class={avecClub && s.club === monClub ? 'moi' : ''}>
              <td class="num">{i + 1}</td>
              <td>
                <a href={lien(`joueur/${s.joueur}`)}>{etat.joueurs[s.joueur].nom}</a>
                {avecClub && <small class="muet"><Ecusson club={club} taille={13} /> {club?.nom}</small>}
              </td>
              <td class="num">{s.matchs}</td>
              <td class="num">{mesure === 'notes' ? <NoteMatch n={s.note} /> : <strong>{mesure === 'buteurs' ? s.buts : s.passes}</strong>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Saisons({ etat }: { etat: EtatJeu }) {
  const saisons = saisonsDuManager(etat, MOI);
  const fiche = etat.managers[MOI].entraineur;
  const lienFiche = fiche && etat.entraineurs?.[fiche] ? <a class="bouton secondaire st-lien" href={lien(`entraineur/${fiche}`)}><UserRound size={18} class="ic" /> Ma fiche d'entraîneur ›</a> : null;
  if (!saisons.length) return <>{lienFiche}<Vide>Aucune saison à afficher.</Vide></>;
  return <>{lienFiche}{saisons.map((s) => <Saison key={s.saison} etat={etat} s={s} />)}</>;
}

function Saison({ etat, s }: { etat: EtatJeu; s: SaisonManager }) {
  return (
    <Carte titre={`${libelleSaison(s.saison)}${s.enCours ? ' · en cours' : ''}`} action={<NomClub etat={etat} id={s.club} court />}>
      <div class="st-saison">
        <div class="st-rang">
          <strong>{s.rang ? `${s.rang}${s.rang === 1 ? 'er' : 'e'}` : '–'}</strong>
          <small class="muet">{s.comp ? nomCompetition(etat, s.comp) : 'Sans championnat'}</small>
        </div>
        {s.objectif && (
          <p>
            {s.atteint === null ? null : s.atteint ? <CircleCheck size={16} class="ic vert" /> : <CircleX size={16} class="ic rouge" />}
            {' '}Objectif : {s.objectif}
          </p>
        )}
      </div>
      {s.trophees.length > 0 && (
        <ul class="st-trophees">
          {s.trophees.map((p) => <li key={p.comp}><Trophee comp={p.comp} taille={44} /><strong>{p.nom}</strong></li>)}
        </ul>
      )}
      {s.finales.map((p) => <p key={p.comp} class="muet">Finale perdue : {p.nom}</p>)}
      {!s.enCours && s.trophees.length === 0 && <p class="muet">Pas de trophée cette saison.</p>}
    </Carte>
  );
}
