/** Académie : les jeunes du centre de formation, leur potentiel estimé et les décisions à prendre. */
import { useState } from 'preact/hooks';
import { ArrowUpRight, CircleHelp, Clock, Eye, Search, Sprout, ThumbsDown, ThumbsUp, UserMinus, UserPlus } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import {
  academieDe, avisJeune, estimationJeune, formaterDate, nationaliteFr, niveauClub, TAILLE_MAX_ACADEMIE,
  type AvisJeune, type EtatJeu, type JeuneAcademie,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, montant, Note, Vide, poste } from '../ui/commun';
import './academie.css';

const AVIS: Record<AvisJeune, [string, string, LucideIcon]> = {
  garder: ['À garder', 'Peut jouer un jour dans ton équipe.', ThumbsUp],
  suivre: ['À suivre', 'Pas encore sûr : attends ou supervise.', Eye],
  limite: ['Limité', 'Sans doute trop juste pour ton équipe.', ThumbsDown],
};

const AIDE_VUE = 'cm-aide-academie';

/** Explication repliable : ouverte à la première visite, puis seulement à la demande. */
function Aide({ niveau }: { niveau: number }) {
  const [ouverte] = useState(() => { try { return !localStorage.getItem(AIDE_VUE); } catch { return false; } });
  const memoriser = () => { try { localStorage.setItem(AIDE_VUE, '1'); } catch { /* stockage indisponible */ } };
  return (
    <details class="carte aca-aide" open={ouverte} onToggle={memoriser}>
      <summary><CircleHelp size={18} class="ic" /> Comment fonctionnent les jeunes ?</summary>
      <dl>
        <dt>Arrivées</dt>
        <dd>Un groupe de jeunes arrive chaque 1er juillet, et parfois un de plus en janvier.</dd>
        <dt>Note</dt>
        <dd>Son niveau aujourd'hui. Il progresse chaque semaine. Ton équipe première tourne autour de {niveau}.</dd>
        <dt>Potentiel estimé</dt>
        <dd>Le niveau qu'il pourrait atteindre un jour. C'est une estimation, pas une certitude.</dd>
        <dt>Connaissance</dt>
        <dd>Plus elle est haute, plus l'estimation est précise. Elle monte avec le temps et la supervision.</dd>
        <dt>Promouvoir</dt>
        <dd>Il rejoint l'équipe première avec un contrat de 3 saisons.</dd>
        <dt>En réserve</dt>
        <dd>Il ne quitte pas le club : il joue des matchs avec la réserve et progresse 20 % plus vite. Il ne peut pas être promu tant qu'il y est. Il revient au centre le 1er juillet, ou quand tu le rappelles.</dd>
        <dt>Superviser</dt>
        <dd>Payant : on le connaît mieux tout de suite.</dd>
        <dt>Libérer</dt>
        <dd>Il quitte le club définitivement.</dd>
        <dt>À 19 ans</dt>
        <dd>Tu dois le promouvoir ou le libérer avant la date indiquée, sinon le club décide à ta place.</dd>
      </dl>
    </details>
  );
}

function Jeune({ etat, y, cout, niveau }: { etat: EtatJeu; y: JeuneAcademie; cout: number; niveau: number }) {
  const est = estimationJeune(etat, y);
  const avis = avisJeune({ note: Math.round(y.note), age: y.age, min: est.min, max: est.max }, niveau);
  const [libelle, raison, Icone] = AVIS[avis];
  const reste = y.echeance !== undefined ? y.echeance - etat.jour : null;
  return (
    <li class={`aca-jeune ${reste !== null ? 'urgent' : ''}`}>
      <div class="aca-tete">
        <Note n={y.note} />
        <div>
          <strong>{y.nom}</strong>
          <small class="muet">{poste(y)} · {y.age} ans · {nationaliteFr(y.nationalite)}{y.enPret ? ' · en réserve' : ''}</small>
        </div>
        <div class="aca-pot"><small class="muet">Potentiel estimé</small><strong>{est.min === est.max ? est.min : `${est.min} – ${est.max}`}</strong></div>
      </div>
      <p class={`aca-avis ${avis}`}><span><Icone size={14} class="ic" /> {libelle}</span> <small>{raison}</small></p>
      <div class="jauge"><span>Connaissance</span><Barre valeur={est.connaissance} classe="b-bleu" /><strong>{Math.round(est.connaissance)} %</strong></div>
      {reste !== null && <p class="aca-alerte"><Clock size={14} class="ic" /> Décision avant le {formaterDate(y.echeance!)} : sinon le club tranchera.</p>}
      <div class="aca-actions">
        <button class="petit" disabled={!!y.enPret} title={y.enPret ? 'Rappelle-le de la réserve pour pouvoir le promouvoir' : undefined} onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: 'promouvoir' })}><UserPlus size={15} class="ic" /> Promouvoir</button>
        <button class="petit secondaire" onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: y.enPret ? 'rappeler' : 'preter' })}><ArrowUpRight size={15} class="ic" /> {y.enPret ? 'Rappeler' : 'En réserve'}</button>
        <button class="petit secondaire" disabled={Math.round(y.connaissance) >= 100} onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: 'superviser' })} title="Resserre la fourchette de potentiel"><Search size={15} class="ic" /> {Math.round(y.connaissance) >= 100 ? 'Tout est connu' : `Superviser (${montant(cout)})`}</button>
        <button class="petit danger" onClick={() => { if (confirm(`Libérer ${y.nom} ?`)) commande({ type: 'jeuneAcademie', jeune: y.id, action: 'liberer' }); }}><UserMinus size={15} class="ic" /> Libérer</button>
      </div>
    </li>
  );
}

export function EcranAcademie() {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const club = e.clubs[clubId];
  const jeunes = [...academieDe(club)].sort((a, b) => b.age - a.age || b.note - a.note);
  const urgents = jeunes.filter((y) => y.echeance !== undefined).length;
  const cout = 20_000 + 10_000 * club.installations.recrutement;
  const niveau = Math.round(niveauClub(e, club));
  return (
    <div class="pile">
      <Aide niveau={niveau} />
      <div class="resume-chiffres">
        <div><strong>{jeunes.length}</strong><small>jeune{jeunes.length > 1 ? 's' : ''} (max {TAILLE_MAX_ACADEMIE})</small></div>
        <div><strong>{club.installations.formation}/5</strong><small>centre de formation</small></div>
        <div><strong>{urgents}</strong><small>décision{urgents > 1 ? 's' : ''} urgente{urgents > 1 ? 's' : ''}</small></div>
      </div>
      <Carte titre={<><Sprout size={18} class="ic" /> Centre de formation</>}>
        {jeunes.length === 0 ? <Vide>Aucun jeune pour le moment : les prochains arrivent le 1er juillet.</Vide> : (
          <ul class="aca-liste">{jeunes.map((y) => <Jeune key={y.id} etat={e} y={y} cout={cout} niveau={niveau} />)}</ul>
        )}
      </Carte>
    </div>
  );
}
