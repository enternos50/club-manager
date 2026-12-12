/** Onglet « Entraîneurs » des statistiques : classement historique, Panthéon et records. */
import { Fragment, type ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Landmark } from 'lucide-preact';
import {
  classementHistorique, libelleSaison, LIBELLE_PALIER, nationaliteFr, pantheon, recordsEntraineurs,
  type EtatJeu, type LigneClassementEntraineur,
} from '@club-manager/engine';
import { MOI } from '../jeu/session';
import { Carte, NomClub, nomCompetition, Onglets, Vide } from '../ui/commun';
import { BadgePalier, NomEntraineur, pct } from './entraineur';
import './entraineur.css';

type SousVue = 'classement' | 'pantheon' | 'records';

export function Entraineurs({ etat }: { etat: EtatJeu }) {
  const [vue, setVue] = useState<SousVue>('classement');
  if (!etat.entraineurs) return <Vide>Pas d'entraîneurs dans cette partie.</Vide>;
  return (
    <>
      <Onglets valeur={vue} changer={setVue} choix={[['classement', 'Classement historique'], ['pantheon', 'Panthéon'], ['records', 'Records']]} />
      {vue === 'classement' ? <Classement etat={etat} /> : vue === 'pantheon' ? <Pantheon etat={etat} /> : <Records etat={etat} />}
    </>
  );
}

const STATUT = { poste: 'En poste', libre: 'Sans club', retraite: 'Retraité' } as const;

function Classement({ etat }: { etat: EtatJeu }) {
  const [actifs, setActifs] = useState(false);
  const moi = etat.managers[MOI]?.entraineur;
  const liste = classementHistorique(etat, { actifs, limite: 50 });
  // le manager humain figure toujours, même hors du top 50
  let ligneMoi: LigneClassementEntraineur | undefined;
  if (moi && !liste.some((l) => l.id === moi)) ligneMoi = classementHistorique(etat, { actifs, limite: 100_000 }).find((l) => l.id === moi);
  const lignes = ligneMoi ? [...liste, ligneMoi] : liste;
  return (
    <Carte>
      <div class="puces">
        <button class={`puce ${!actifs ? 'actif' : ''}`} onClick={() => setActifs(false)}>Tous</button>
        <button class={`puce ${actifs ? 'actif' : ''}`} onClick={() => setActifs(true)}>En activité</button>
      </div>
      {lignes.length === 0 ? <Vide>Aucun match dirigé pour le moment.</Vide> : (
        <div class="table-defile">
          <table class="table ce-table">
            <thead><tr><th class="num">#</th><th>Entraîneur</th><th class="cache-etroit">Palier</th><th class="num">M</th><th class="num">% V</th><th class="num">Titres</th><th class="num cache-etroit">Dist.</th><th class="num">Score</th></tr></thead>
            <tbody>
              {lignes.map((l) => (
                <Fragment key={l.id}>{l === ligneMoi && <tr><td colSpan={8} class="muet" style={{ textAlign: 'center' }}>…</td></tr>}<tr class={l.id === moi ? 'moi' : ''}>
                  <td class="num">{l.rang}</td>
                  <td>
                    <NomEntraineur id={l.id} nom={l.nomComplet} /> {l.pantheon && <Landmark size={13} class="ic c-or" />}
                    <small class="muet">{l.statut === 'poste' && l.club ? <NomClub etat={etat} id={l.club} court /> : STATUT[l.statut]}</small>
                  </td>
                  <td class="cache-etroit">{l.humain ? <span class="badge-palier p-humain">Humain</span> : <BadgePalier palier={l.palier} libelle={LIBELLE_PALIER[l.palier]} />}</td>
                  <td class="num">{l.matchs}</td>
                  <td class="num">{pct(l.pctV)}</td>
                  <td class="num">{l.titres || '–'}</td>
                  <td class="num cache-etroit">{l.distinctions || '–'}</td>
                  <td class="num"><strong>{Math.round(l.score)}</strong>{l.passe && <sup class="muet ce-passe" title="Inclut une part de la carrière d'avant 2025">*</sup>}</td>
                </tr></Fragment>
              ))}
            </tbody>
          </table>
          {lignes.some((l) => l.passe) && <p class="muet petit-texte">* Score qui inclut une part de la vraie carrière d'avant 2025 (titres comptés à 50 %).</p>}
        </div>
      )}
    </Carte>
  );
}

function Pantheon({ etat }: { etat: EtatJeu }) {
  const membres = pantheon(etat);
  return (
    <Carte titre={<><Landmark size={18} class="ic c-or" /> Panthéon</>}>
      {membres.length === 0 ? <Vide>Personne n'est encore entré au Panthéon. Il faut une longue carrière et de grands titres.</Vide> : (
        <ul class="ce-pantheon">
          {membres.map((m) => (
            <li key={m.id}>
              <a href={`#/entraineur/${m.id}`}>
                <small>Entré en {libelleSaison(m.saison)}{m.humain ? ' · humain' : ''}</small>
                <strong>{m.nomComplet}</strong>
                <small>{nationaliteFr(m.nationalite)} · {STATUT[m.statut]}{m.passe ? ' · avec sa carrière d\'avant 2025' : ''}</small>
                <span class="ce-chiffres"><span><b>{m.titres}</b> titres</span><span><b>{m.exploits}</b> exploits</span><span><b>{m.matchs}</b> M</span></span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Carte>
  );
}

function Records({ etat }: { etat: EtatJeu }) {
  const r = recordsEntraineurs(etat);
  const tuile = (titre: string, rec: { entraineur: string; nomComplet: string } | null, valeur: string, detail?: ComponentChildren) => (
    <div>
      <small>{titre}</small>
      {rec ? <><strong>{valeur}</strong><NomEntraineur id={rec.entraineur} nom={rec.nomComplet} />{detail && <small>{detail}</small>}</> : <strong>–</strong>}
    </div>
  );
  return (
    <Carte titre="Records">
      <div class="ce-records">
        {tuile('Plus de matchs', r.plusDeMatchs, String(r.plusDeMatchs?.valeur ?? ''))}
        {tuile('Plus de titres', r.plusDeTitres, String(r.plusDeTitres?.valeur ?? ''))}
        {tuile('Meilleur % de victoires (200 matchs min.)', r.meilleurPctV, `${r.meilleurPctV?.valeur ?? ''} %`)}
        {tuile('Plus longue série sans défaite', r.plusLongueSerie, `${r.plusLongueSerie?.valeur ?? ''} matchs`)}
        {tuile('Plus large victoire', r.plusLargeVictoire, r.plusLargeVictoire ? `${r.plusLargeVictoire.score[0]}-${r.plusLargeVictoire.score[1]}` : '',
          r.plusLargeVictoire ? <>contre <NomClub etat={etat} id={r.plusLargeVictoire.adversaire} court /> · {libelleSaison(r.plusLargeVictoire.saison)}</> : null)}
        {tuile('Plus jeune champion de D1', r.plusJeuneChampion, `${r.plusJeuneChampion?.valeur ?? ''} ans`,
          r.plusJeuneChampion ? <>{nomCompetition(etat, r.plusJeuneChampion.comp)} · {libelleSaison(r.plusJeuneChampion.saison)}</> : null)}
      </div>
    </Carte>
  );
}
