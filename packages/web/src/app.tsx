import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeftRight, Building2, CalendarDays, ClipboardList, Download, House, ChevronLeft, CircleHelp, LogOut, Mail, Menu, Newspaper, Play, Save, Trophy, Users } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { actionsEnAttente, formaterDate, messagesPour, nbNonLus, libelleSaison, mercatoOuvert, nbActionsEnAttente, prochainMatch } from '@club-manager/engine';
import { afficherMessage, fermer, MOI, sauvegarderMaintenant, useJeu } from './jeu/session';
import { exporter } from './jeu/sauvegarde';
import { Ecusson, montant, nomCompetition } from './ui/commun';
import { aller, lien, retour, useRoute } from './ui/routeur';
import { dejaConnus, lancerContinuer, nouveautesVues } from './ui/continuer';
import { AvancerBarre } from './ui/avancer';
import { BoutonPret } from './ui/pret';
import { declarerActivite, enLigne } from './jeu/enligne';
import { EcranEnLigne } from './ecrans/en-ligne';
import { Tutoriel, tutorielVu } from './ui/tutoriel';
import { Accueil } from './ecrans/accueil';
import { NouvellePartie } from './ecrans/nouvelle-partie';
import { ouvrirEtLire, presenter, Tableau } from './ecrans/tableau';
import { Effectif } from './ecrans/effectif';
import { FicheJoueur } from './ecrans/joueur';
import { FicheEntraineurEcran } from './ecrans/entraineur';
import { Tactique } from './ecrans/tactique';
import { Calendrier } from './ecrans/calendrier';
import { EcranMatch } from './ecrans/match';
import { Classements } from './ecrans/classements';
import { Mercato } from './ecrans/mercato';
import { EcranClub } from './ecrans/club';
import { Actualites } from './ecrans/actualites';
import { EcranBoite } from './ecrans/boite';
import { EcranEntrainement } from './ecrans/entrainement';
import { EcranAcademie } from './ecrans/academie';
import { EcranStatistiques } from './ecrans/statistiques';
import { EcranFinSaison } from './ecrans/fin-saison';
import { EcranBallonDor } from './ecrans/ballon-dor';
import { EcranAvantMatch, RetourAvantMatch } from './ecrans/avant-match';
import { finaleAMontrer, ResultatFinaleEnAttente } from './ui/finale';
import { matchEnDirect } from './ui/direct-en-cours';
import { BoutonClub } from './ui/fiche-club';
import './bureau.css';
import './nav.css';

type NavItem = [string, string, LucideIcon];
const NAV: NavItem[] = [
  ['tableau', 'Accueil', House],
  ['boite', 'Messages', Mail],
  ['effectif', 'Effectif', Users],
  ['tactique', 'Tactique', ClipboardList],
  ['calendrier', 'Calendrier', CalendarDays],
  ['classements', 'Compétitions', Trophy],
  ['mercato', 'Mercato', ArrowLeftRight],
  ['monclub', 'Club', Building2],
  ['actualites', 'Actualités', Newspaper],
];
const NAV_MOBILE = ['tableau', 'boite', 'effectif', 'mercato'];

export function App() {
  const { etat, messages } = useJeu();
  const route = useRoute();
  return (
    <>
      {!etat ? (route.ecran === 'nouvelle' ? <NouvellePartie /> : route.ecran === 'enligne' ? <EcranEnLigne /> : <Accueil />) : <Coque />}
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
  const [tuto, setTuto] = useState(() => !tutorielVu());
  const e = etat!;
  const man = e.managers[MOI];
  const club = man.club ? e.clubs[man.club] : null;
  const attente = nbActionsEnAttente(actionsEnAttente(e, MOI));
  const mercato = mercatoOuvert(e.jour);
  const nonLus = nbNonLus(e, MOI);
  const live = matchEnDirect();
  // jour de notre match : le bouton ouvre l'avant-match (où « Lancer le match » joue)
  const jourDeMatch = !!club && (prochainMatch(e, club.id)?.jour ?? Infinity) <= e.jour;

  // hauteur réelle de la barre du haut (une ou deux rangées) : le bouton Retour se colle dessous
  const entete = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = entete.current!;
    const mesurer = () => document.documentElement.style.setProperty('--entete', `${el.offsetHeight}px`);
    mesurer();
    const obs = new ResizeObserver(mesurer);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // en ligne : les autres voient sur quelle page on est (le match se signale lui-même, avec la minute)
  useEffect(() => {
    const page = route.ecran || 'tableau';
    if (page === 'match') return;
    const libelles: Record<string, string> = {
      tableau: 'au bureau', 'avant-match': 'avant-match', tactique: 'tactique', entrainement: 'entraînement', mercato: 'mercato',
      boite: 'messages', effectif: 'effectif', joueur: 'effectif', classements: 'classements', calendrier: 'calendrier', monclub: 'club',
      'fin-saison': 'bilan de saison', 'ballon-dor': "Ballon d'Or",
    };
    declarerActivite(live ? 'match en pause' : libelles[page] ?? 'consulte le jeu');
  }, [route.ecran, live]);

  const onContinuer = () => lancerContinuer(route.ecran || 'tableau');

  async function quitter() {
    await sauvegarderMaintenant();
    fermer();
    aller('', true);
  }

  const ecran = route.ecran || 'tableau';
  let contenu;
  switch (ecran) {
    case 'effectif': contenu = <Effectif key={route.params[0] ?? ''} onglet={route.params[0]} />; break;
    case 'joueur': contenu = <FicheJoueur id={route.params[0]} />; break;
    case 'entraineur': contenu = <FicheEntraineurEcran key={route.params[0]} id={route.params[0]} />; break;
    case 'tactique': contenu = <Tactique />; break;
    case 'calendrier': contenu = <Calendrier />; break;
    case 'match': contenu = <EcranMatch id={route.params[0]} direct={route.query.get('direct') === '1'} />; break;
    case 'classements': contenu = <Classements comp={route.params[0]} />; break;
    case 'mercato': contenu = <Mercato onglet={route.params[0]} />; break;
    case 'monclub': contenu = <EcranClub id={club?.id ?? null} moi />; break;
    case 'club': contenu = <EcranClub id={route.params[0]} moi={route.params[0] === club?.id} />; break;
    case 'actualites': contenu = <Actualites />; break;
    case 'boite': contenu = <EcranBoite id={route.params[0]} />; break;
    case 'entrainement': contenu = <EcranEntrainement />; break;
    case 'formation': contenu = <EcranAcademie />; break;
    case 'fin-saison': contenu = <EcranFinSaison />; break;
    case 'ballon-dor': contenu = <EcranBallonDor saison={route.params[0]} />; break;
    case 'avant-match': contenu = <EcranAvantMatch />; break;
    case 'stats':contenu = <EcranStatistiques key={route.params[0] ?? ''} vue={route.params[0]} />; break;
    default: contenu = <Tableau />;
  }

  // pages de détail : un bouton « Retour » (page précédente, sinon page parente)
  const PARENTS: Record<string, string> = { entrainement: 'tactique', formation: 'monclub', stats: 'classements', joueur: 'effectif', entraineur: 'stats/entraineurs', club: 'classements', match: 'calendrier', boite: 'boite', classements: 'classements', mercato: 'mercato' };
  const enDirect = ecran === 'match' && route.query.get('direct') === '1';
  const detail = ecran === 'joueur' || ecran === 'entraineur' || ecran === 'club' || ecran === 'entrainement' || ecran === 'formation' || ecran === 'stats' || (ecran === 'match' && !enDirect);
  const parent = detail ? PARENTS[ecran] : null;
  // finale passée ou simulée : l'écran de résultat apparaît ici (pendant le direct, c'est la page du match qui s'en charge)
  const finale = occupe || tuto || live ? null : finaleAMontrer(e);
  const finaleHorsDirect = finale && !(enDirect && route.params[0] === finale.id) ? finale : null;

  const lienNav = ([id, libelle, Icone]: NavItem) => (
    <a href={lien(id)} class={ecran === id || (id === 'monclub' && ecran === 'club' && route.params[0] === club?.id) ? 'actif' : ''} onClick={() => setMenu(false)}>
      <span class="ico"><Icone size={18} strokeWidth={2} /></span><span>{libelle}</span>
      {id === 'tableau' && attente > 0 && <span class="pastille">{attente}</span>}
      {id === 'boite' && nonLus > 0 && <span class="pastille">{nonLus > 99 ? '99+' : nonLus}</span>}
    </a>
  );

  return (
    <div class={`coque ${ecran === 'tableau' ? 'bureau' : ''}`}>
      <header class="barre-haut" ref={entete}>
        <a class="identite" href={lien('tableau')}>
          <i class="blason"><Ecusson club={club} taille={26} /></i>
          <span>
            <strong>{club?.nom ?? 'Sans club'}</strong>
            <small>{formaterDate((live && e.matchs[live]?.jour) || e.jour, true)}{club?.ligue ? ` · ${nomCompetition(e, club.ligue)}` : ''}<em class="cache-mobile"> · {libelleSaison(e.saison)}{mercato ? ' · mercato ouvert' : ''}</em></small>
          </span>
        </a>
        <nav class="nav-haut">
          {NAV.map(lienNav)}
        </nav>
        <span class="outils-haut">
          <button class="icone" title="Revoir le tutoriel" onClick={() => setTuto(true)}><CircleHelp size={18} /></button>
          <button class="icone" title="Sauvegarder" onClick={() => { void sauvegarderMaintenant().then(() => afficherMessage('Partie sauvegardée.', 'ok')); }}><Save size={18} /></button>
          <button class="icone" title="Exporter la partie" onClick={() => void exporter(e, `club-manager-${libelleSaison(e.saison)}.cmsave`)}><Download size={18} /></button>
          <button class="icone" title="Quitter (menu principal)" onClick={quitter}><LogOut size={18} /></button>
        </span>
        {club && (
          <a class="budget" href={lien('monclub')} title="Argent en caisse">
            <small>Budget</small><strong class={club.finances.solde < 0 ? 'rouge' : ''}>{montant(club.finances.solde)}</strong>
          </a>
        )}
        {/* match en direct pas fini : on ne peut pas avancer le temps, seulement y revenir */}
        {live ? (enDirect && route.params[0] === live ? null : (
          <button class="continuer" onClick={onContinuer}>Reprendre le match <Play size={14} class="ic" fill="currentColor" /></button>
        )) : enLigne() ? <BoutonPret /> : mercato ? <AvancerBarre ecran={ecran} /> : (
          <button class="continuer" onClick={onContinuer} disabled={occupe}>
            {occupe ? <span class="roue" /> : null}{occupe ? 'Simulation…' : <>{jourDeMatch ? (ecran === 'avant-match' ? 'Lancer le match' : 'Préparer le match') : 'Continuer'} <Play size={14} class="ic" fill="currentColor" /></>}
          </button>
        )}
      </header>

      <main class="principal">
        {parent !== null && (
          <div class="retour-barre">
            <button class="retour-haut" onClick={() => retour(parent)}><ChevronLeft size={22} class="ic" /> Retour</button>
          </div>
        )}
        {ecran === 'tactique' && route.query.get('depuis') === 'avant-match' && <RetourAvantMatch />}
        {contenu}
      </main>

      {/* aussi sur le résultat du match, sinon les nouveautés de plusieurs matchs s’empilent */}
      {!live && !occupe && !tuto && ecran !== 'fin-saison' && ecran !== 'ballon-dor' && <Nouveautes />}
      {tuto && <Tutoriel onFin={() => setTuto(false)} />}
      {finaleHorsDirect && <ResultatFinaleEnAttente key={finaleHorsDirect.id} etat={e} m={finaleHorsDirect} />}

      <nav class="nav-bas">
        {NAV.filter(([id]) => NAV_MOBILE.includes(id)).map(lienNav)}
        <button class={menu ? 'actif' : ''} onClick={() => setMenu(!menu)}><span class="ico"><Menu size={20} /></span><span>Plus</span></button>
      </nav>
      {menu && (
        <div class="voile" onClick={() => setMenu(false)}>
          <div class="menu-plus" onClick={(ev) => ev.stopPropagation()}>
            {NAV.filter(([id]) => !NAV_MOBILE.includes(id)).map(lienNav)}
            <button class="lien" onClick={() => { setMenu(false); setTuto(true); }}><CircleHelp size={16} class="ic" /> Revoir le tutoriel</button>
            <button class="lien" onClick={() => { setMenu(false); void sauvegarderMaintenant().then(() => afficherMessage('Partie sauvegardée.', 'ok')); }}><Save size={16} class="ic" /> Sauvegarder</button>
            <button class="lien" onClick={() => { setMenu(false); void exporter(e, `club-manager-${libelleSaison(e.saison)}.cmsave`); }}><Download size={16} class="ic" /> Exporter la partie</button>
            <button class="lien" onClick={quitter}><LogOut size={16} class="ic" /> Quitter (menu principal)</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Fenêtre au centre après un « Continuer » qui apporte du nouveau important. */
function Nouveautes() {
  const { etat } = useJeu();
  const avant = dejaConnus();
  if (!avant) return null;
  const neufs = messagesPour(etat!, MOI).filter((m) => !m.lu && !avant.has(m.id) && presenter(m));
  if (!neufs.length) return null;
  const voir = () => {
    nouveautesVues();
    if (neufs.length === 1) ouvrirEtLire(presenter(neufs[0])!.chemin, neufs);
    else aller('tableau');
  };
  return (
    <div class="voile voile-nouveau">
      <div class="modale" role="dialog" aria-modal="true" aria-label="Nouveau">
        <header><h2>Nouveau</h2></header>
        <div class="contenu apm-grille une">
          {neufs.map((m) => {
            const { Icone, ton, chemin } = presenter(m)!;
            const carte = (
              <button class={`apm-carte ton-${ton}`} key={m.id} onClick={() => { nouveautesVues(); ouvrirEtLire(chemin, [m]); }}>
                <span class="apm-icone"><Icone size={24} /></span>
                <span class="apm-texte"><strong>{m.sujet}</strong><span>{m.expediteur}</span></span>
              </button>
            );
            return m.club ? <div class="apm-avec-club" key={m.id}>{carte}<BoutonClub id={m.club} libelle="Club" /></div> : carte;
          })}
        </div>
        <footer>
          <button class="secondaire" onClick={nouveautesVues}>OK</button>
          <button onClick={voir}>Voir</button>
        </footer>
      </div>
    </div>
  );
}
