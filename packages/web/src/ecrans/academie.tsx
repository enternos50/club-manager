/** Académie : les jeunes du centre de formation, leur potentiel estimé et les décisions à prendre. */
import { ArrowUpRight, Clock, Search, Sprout, UserMinus, UserPlus } from 'lucide-preact';
import { academieDe, estimationJeune, formaterDate, nationaliteFr, TAILLE_MAX_ACADEMIE, type EtatJeu, type JeuneAcademie } from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, montant, Note, Vide } from '../ui/commun';

function Jeune({ etat, y, cout }: { etat: EtatJeu; y: JeuneAcademie; cout: number }) {
  const est = estimationJeune(etat, y);
  const reste = y.echeance !== undefined ? y.echeance - etat.jour : null;
  return (
    <li class={`aca-jeune ${reste !== null ? 'urgent' : ''}`}>
      <div class="aca-tete">
        <Note n={y.note} />
        <div>
          <strong>{y.nom}</strong>
          <small class="muet">{y.postes[0] ?? y.ligne} · {y.age} ans · {nationaliteFr(y.nationalite)}{y.enPret ? ' · prêté' : ''}</small>
        </div>
        <div class="aca-pot"><small class="muet">Potentiel estimé</small><strong>{est.min === est.max ? est.min : `${est.min} – ${est.max}`}</strong></div>
      </div>
      <div class="jauge"><span>Connaissance</span><Barre valeur={est.connaissance} classe="b-bleu" /><strong>{Math.round(est.connaissance)} %</strong></div>
      <div class="jauge"><span>Progression</span><Barre valeur={y.note} max={Math.max(1, (est.min + est.max) / 2)} /><strong>{Math.round(y.note)} / ~{Math.round((est.min + est.max) / 2)}</strong></div>
      {reste !== null && <p class="aca-alerte"><Clock size={14} class="ic" /> Décision avant le {formaterDate(y.echeance!)} : sinon le club tranchera.</p>}
      <div class="aca-actions">
        <button class="petit" disabled={!!y.enPret} onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: 'promouvoir' })}><UserPlus size={15} class="ic" /> Promouvoir</button>
        <button class="petit secondaire" onClick={() => commande({ type: 'jeuneAcademie', jeune: y.id, action: y.enPret ? 'rappeler' : 'preter' })}><ArrowUpRight size={15} class="ic" /> {y.enPret ? 'Rappeler' : 'Prêter'}</button>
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
  const cout = 20_000 + 10_000 * club.installations.recrutement;
  return (
    <div class="pile">
      <div class="resume-chiffres">
        <div><strong>{jeunes.length}</strong><small>jeune{jeunes.length > 1 ? 's' : ''} (max {TAILLE_MAX_ACADEMIE})</small></div>
        <div><strong>{club.installations.formation}/5</strong><small>centre de formation</small></div>
        <div><strong>{jeunes.filter((y) => y.echeance !== undefined).length}</strong><small>décision{jeunes.filter((y) => y.echeance !== undefined).length > 1 ? 's' : ''} urgente(s)</small></div>
      </div>
      <Carte titre={<><Sprout size={18} class="ic" /> Centre de formation</>}>
        <p class="muet">Une fournée arrive chaque été (et parfois un jeune en janvier). La plupart n'atteindront jamais le niveau de l'équipe première : le potentiel n'est connu que par une fourchette, qui se resserre avec le temps et la supervision. À 19 ans, il faut promouvoir ou libérer.</p>
        {jeunes.length === 0 ? <Vide>Aucun jeune pour le moment : la prochaine fournée arrive le 1er juillet.</Vide> : (
          <ul class="aca-liste">{jeunes.map((y) => <Jeune key={y.id} etat={e} y={y} cout={cout} />)}</ul>
        )}
      </Carte>
    </div>
  );
}
