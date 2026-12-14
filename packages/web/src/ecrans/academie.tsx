/** Académie : les jeunes du centre de formation, leur potentiel estimé et les décisions à prendre. */
import { useState } from 'preact/hooks';
import { ArrowUpRight, Check, CircleHelp, Clock, Eye, Handshake, Plane, Search, Sprout, ThumbsDown, ThumbsUp, Undo2, UserMinus, UserPlus, X } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import {
  academieDe, avisJeune, bilanPretJeune, estimationJeune, formaterDate, LIBELLE_ROLE, mercatoOuvert, nationaliteFr, niveauClub, pretJeunePossible,
  TAILLE_MAX_ACADEMIE, type AvisJeune, type EtatJeu, type JeuneAcademie, type Joueur,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, montant, Note, Vide, poste } from '../ui/commun';
import { aller } from '../ui/routeur';
import { BoutonClub } from '../ui/fiche-club';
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
        <dt>Chercher un prêt</dt>
        <dd>À partir de 17 ans et d'une note de 50, pendant le mercato. Des clubs de deuxième division ou du bas de première division répondent par mail en quelques jours. S'il accepte, il signe son premier contrat (3 saisons) et part jouer là-bas jusqu'au 30 juin. Beaucoup de temps de jeu : il progresse plus vite qu'en réserve. Peu de temps de jeu : moins vite qu'au centre. Rappel possible pendant le mercato.</dd>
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
      <RecherchePret etat={etat} y={y} />
      {reste !== null && <p class="aca-alerte"><Clock size={14} class="ic" /> Décision avant le {formaterDate(y.echeance!)} : sinon le club tranchera.</p>}
      <div class="aca-actions">
        <button class="petit" disabled={!!y.enPret} title={y.enPret ? 'Rappelle-le de la réserve pour pouvoir le promouvoir' : undefined} onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: 'promouvoir' })}><UserPlus size={15} class="ic" /> Promouvoir</button>
        <button class="petit secondaire" onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: y.enPret ? 'rappeler' : 'preter' })}><ArrowUpRight size={15} class="ic" /> {y.enPret ? 'Rappeler' : 'En réserve'}</button>
        {!pretJeunePossible(y) && !y.recherchePret && <button class="petit secondaire" onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: 'chercherPret' })} title="Des clubs répondent par mail en quelques jours (pendant le mercato)"><Plane size={15} class="ic" /> Chercher un prêt</button>}
        <button class="petit secondaire" disabled={Math.round(y.connaissance) >= 100} onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: 'superviser' })} title="Resserre la fourchette de potentiel"><Search size={15} class="ic" /> {Math.round(y.connaissance) >= 100 ? 'Tout est connu' : `Superviser (${montant(cout)})`}</button>
        <button class="petit danger" onClick={() => { if (confirm(`Libérer ${y.nom} ?`)) commande({ type: 'jeuneAcademie', jeune: y.id, action: 'liberer' }); }}><UserMinus size={15} class="ic" /> Libérer</button>
      </div>
    </li>
  );
}

/** Recherche de prêt en cours : attente des réponses, ou propositions à choisir. */
function RecherchePret({ etat, y }: { etat: EtatJeu; y: JeuneAcademie }) {
  const rp = y.recherchePret;
  if (!rp) return null;
  if (!rp.propositions) return <p class="aca-pret-attente muet"><Clock size={14} class="ic" /> Prêt : les clubs répondent vers le {formaterDate(rp.reponse)}.</p>;
  return (
    <div class="aca-propositions">
      <small class="muet"><Handshake size={14} class="ic" /> Propositions de prêt jusqu'au 30 juin (valables jusqu'au {formaterDate(rp.expire!)})</small>
      <ul>
        {rp.propositions.map((p) => {
          const c = etat.clubs[p.club];
          return (
            <li key={p.club}>
              <div><strong>{c.nom}</strong><small class="muet">{c.ligue ? etat.competitions[c.ligue]?.nom : ''} · {LIBELLE_ROLE[p.role]} promis · {Math.round(p.partSalaire * 100)} % du salaire payé</small></div>
              <BoutonClub id={p.club} />
              <button class="petit" onClick={() => { if (confirm(`Prêter ${y.nom} à ${c.nom} jusqu'au 30 juin ? Il signe son premier contrat professionnel.`)) commande({ type: 'jeuneAcademie', jeune: y.id, action: 'accepterPret', club: p.club }); }}><Check size={15} class="ic" /> Choisir</button>
            </li>
          );
        })}
      </ul>
      <button class="petit secondaire" onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: 'refuserPret' })}><X size={15} class="ic" /> Tout refuser</button>
    </div>
  );
}

/** Ancien jeune du centre actuellement prêté : club, rôle promis, statistiques et rappel. */
function JeunePrete({ etat, j }: { etat: EtatJeu; j: Joueur }) {
  const b = bilanPretJeune(etat, j);
  const p = j.pret!;
  const ouvert = !!mercatoOuvert(etat.jour);
  return (
    <li class="aca-jeune">
      <div class="aca-tete">
        <Note n={j.note} />
        <div>
          <strong>{j.nom}</strong>
          <small class="muet">{poste(j)} · {j.age} ans · en prêt à {etat.clubs[j.clubId!]?.nom} ({LIBELLE_ROLE[p.academie!.role]} promis)</small>
        </div>
        <div class="aca-pot"><small class="muet">Depuis le prêt</small><strong>{Math.round(j.note) - Math.round(p.noteDebut) >= 0 ? '+' : ''}{Math.round(j.note) - Math.round(p.noteDebut)}</strong></div>
      </div>
      <p class="muet aca-stats">{b.matchs} match{b.matchs > 1 ? 's' : ''} sur {b.matchsClub} · {b.minutes} min · {b.buts} but{b.buts > 1 ? 's' : ''} · {b.passes} passe{b.passes > 1 ? 's' : ''} déc.{b.note !== null ? ` · note moy. ${b.note.toFixed(1)}` : ''}</p>
      <div class="aca-actions">
        <button class="petit secondaire" onClick={() => aller(`joueur/${j.id}`)}><Eye size={15} class="ic" /> Fiche</button>
        <button class="petit secondaire" disabled={!ouvert} title={ouvert ? undefined : 'Rappel possible pendant le mercato (janvier, juillet-août)'} onClick={() => { if (confirm(`Rappeler ${j.nom} dans ton effectif ? Son prêt s'arrête aussitôt.`)) commande({ type: 'rappelerPretJeune', joueur: j.id }); }}><Undo2 size={15} class="ic" /> Rappeler</button>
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
  const pretes = Object.values(e.joueurs).filter((j) => j.pret?.academie && j.pret.clubPreteur === clubId).sort((a, b) => b.note - a.note);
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
      {pretes.length > 0 && (
        <Carte titre={<><Plane size={18} class="ic" /> Jeunes en prêt</>}>
          <ul class="aca-liste">{pretes.map((j) => <JeunePrete key={j.id} etat={e} j={j} />)}</ul>
          {!mercatoOuvert(e.jour) && <p class="muet">Retour automatique le 1er juillet. Rappel possible pendant le mercato (janvier, juillet-août).</p>}
        </Carte>
      )}
    </div>
  );
}
