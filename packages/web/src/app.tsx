import { useState } from 'preact/hooks';
import { actionsEnAttente, formaterDate, libelleSaison, mercatoOuvert, nbActionsEnAttente } from '@club-manager/engine';
import { afficherMessage, continuer, fermer, MOI, sauvegarderMaintenant, useJeu } from './jeu/session';
import { exporter } from './jeu/sauvegarde';
import { Ecusson, montant } from './ui/commun';
import { aller, lien, useRoute } from './ui/routeur';
import { Accueil } from './ecrans/accueil';
import { NouvellePartie } from './ecrans/nouvelle-partie';
import { Tableau } from './ecrans/tableau';
import { Effectif } from './ecrans/effectif';
import { FicheJoueur } from './ecrans/joueur';
import { Tactique } from './ecrans/tactique';
import { Calendrier } from './ecrans/calendrier';
import { EcranMatch } from './ecrans/match';
import { Classements } from './ecrans/classements';
import { Mercato } from './ecrans/mercato';
import { EcranClub } from './ecrans/club';
import { Actualites } from './ecrans/actualites';

const NAV: [string, string, string][] = [
  ['tableau', 'Accueil', '🏠'],
  ['effectif', 'Effectif', '👥'],
  ['tactique', 'Tactique', '📋'],
  ['calendrier', 'Calendrier', '📅'],
  ['classements', 'Compétitions', '🏆'],
  ['mercato', 'Mercato', '💼'],
  ['monclub', 'Club', '🏟️'],
  ['actualites', 'Actualités', '📰'],
];
const NAV_MOBILE = ['tableau', 'effectif', 'tactique', 'mercato'];

export function App() {
  const { etat, messages } = useJeu();
  const route = useRoute();
  return (
    <>
      {!etat ? (route.ecran === 'nouvelle' ? <NouvellePartie /> : <Accueil />) : <Coque />}
      <div class="messages" aria-live="polite">
        {messages.map((m) => <div key={m.id} class={`message ${m.type}`}>{m.texte}</div>)}
      </div>
    </>
  );
}

function Coque() {
  const { etat, occupe } = useJeu();
  const route = useRoute();
  const [menu, setMenu] = useState(false);
  const e = etat!;
  const man = e.managers[MOI];
  const club = man.club ? e.clubs[man.club] : null;
  const attente = nbActionsEnAttente(actionsEnAttente(e, MOI));
  const mercato = mercatoOuvert(e.jour);

  async function onContinuer() {
    const res = await continuer();
    if (res.match) aller(`match/${res.match}?direct=1`);
    else {
      if (res.arret) afficherMessage(res.arret, 'info');
      if (route.ecran !== 'tableau') aller('tableau');
    }
  }

  async function quitter() {
    await sauvegarderMaintenant();
    fermer();
    aller('', true);
  }

  const ecran = route.ecran || 'tableau';
  let contenu;
  switch (ecran) {
    case 'effectif': contenu = <Effectif />; break;
    case 'joueur': contenu = <FicheJoueur id={route.params[0]} />; break;
    case 'tactique': contenu = <Tactique />; break;
    case 'calendrier': contenu = <Calendrier />; break;
    case 'match': contenu = <EcranMatch id={route.params[0]} direct={route.query.get('direct') === '1'} />; break;
    case 'classements': contenu = <Classements comp={route.params[0]} />; break;
    case 'mercato': contenu = <Mercato onglet={route.params[0]} />; break;
    case 'monclub': contenu = <EcranClub id={club?.id ?? null} moi />; break;
    case 'club': contenu = <EcranClub id={route.params[0]} moi={route.params[0] === club?.id} />; break;
    case 'actualites': contenu = <Actualites />; break;
    default: contenu = <Tableau />;
  }

  const lienNav = ([id, libelle, icone]: [string, string, string]) => (
    <a href={lien(id)} class={ecran === id || (id === 'monclub' && ecran === 'club' && route.params[0] === club?.id) ? 'actif' : ''} onClick={() => setMenu(false)}>
      <span class="ico">{icone}</span><span>{libelle}</span>
      {id === 'tableau' && attente > 0 && <span class="pastille">{attente}</span>}
    </a>
  );

  return (
    <div class="coque">
      <header class="barre-haut">
        <a class="identite" href={lien('tableau')}>
          <Ecusson club={club} taille={30} />
          <span>
            <strong>{club?.nom ?? 'Sans club'}</strong>
            <small>{formaterDate(e.jour, true)} · {libelleSaison(e.saison)}{mercato ? ' · mercato ouvert' : ''}</small>
          </span>
        </a>
        {club && <span class="solde" title="Trésorerie">{montant(club.finances.solde)}</span>}
        <button class="continuer" onClick={onContinuer} disabled={occupe}>
          {occupe ? <span class="roue" /> : null}{occupe ? 'Simulation…' : 'Continuer ▶'}
        </button>
      </header>

      <nav class="nav-laterale">
        {NAV.map(lienNav)}
        <hr />
        <button class="lien" onClick={() => { void sauvegarderMaintenant().then(() => afficherMessage('Partie sauvegardée.', 'ok')); }}>💾 Sauvegarder</button>
        <button class="lien" onClick={() => void exporter(e, `club-manager-${libelleSaison(e.saison)}.cmsave`)}>⬇️ Exporter</button>
        <button class="lien" onClick={quitter}>🚪 Quitter</button>
      </nav>

      <main class="principal">{contenu}</main>

      <nav class="nav-bas">
        {NAV.filter(([id]) => NAV_MOBILE.includes(id)).map(lienNav)}
        <button class={menu ? 'actif' : ''} onClick={() => setMenu(!menu)}><span class="ico">☰</span><span>Plus</span></button>
      </nav>
      {menu && (
        <div class="voile" onClick={() => setMenu(false)}>
          <div class="menu-plus" onClick={(ev) => ev.stopPropagation()}>
            {NAV.filter(([id]) => !NAV_MOBILE.includes(id)).map(lienNav)}
            <button class="lien" onClick={() => { setMenu(false); void sauvegarderMaintenant().then(() => afficherMessage('Partie sauvegardée.', 'ok')); }}>💾 Sauvegarder</button>
            <button class="lien" onClick={() => { setMenu(false); void exporter(e, `club-manager-${libelleSaison(e.saison)}.cmsave`); }}>⬇️ Exporter la partie</button>
            <button class="lien" onClick={quitter}>🚪 Quitter (menu principal)</button>
          </div>
        </div>
      )}
    </div>
  );
}
