import { useState } from 'preact/hooks';
import { Ambulance, Coins, FilePen, MessagesSquare, PenLine, Search, Send, Star, Undo2, X } from 'lucide-preact';
import {
  bilanPretJeune, estimation, etatScouting, LIBELLE_ROLE, libelleSaison, mercatoOuvert, nationaliteFr, offreActive, placesBallonDor, statsDeLaSaison,
  type Joueur,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, ChampMontant, Forme, LIGNES, Modale, montant, NomClub, postes, Vide } from '../ui/commun';
import { Negociation, Prolongation } from '../ui/negociation';
import { iconesStatut } from '../ui/table-joueurs';
import { CarteJoueur } from '../ui/carte-joueur';
import { libelleStatut } from './mercato';
import { lien } from '../ui/routeur';
import { Trophee } from '../ui/trophees';

export function FicheJoueur({ id }: { id: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const j = e.joueurs[id];
  const monClubId = e.managers[MOI].club;
  const [modale, setModale] = useState<null | 'prolonger' | 'offre' | 'vente'>(null);
  // Offre reprise dans la fenêtre de négociation (undefined : nouvelle offre).
  const [reprise, setReprise] = useState<string | undefined>(undefined);
  if (!j) return <Vide>Ce joueur n'existe plus (retraite ?).</Vide>;
  const monClub = monClubId ? e.clubs[monClubId] : null;
  const mien = !!monClubId && (j.clubId === monClubId || j.pret?.clubPreteur === monClubId);
  const est = monClubId ? estimation(e, monClubId, j) : null;
  const mesOffres = monClubId ? e.offres.filter((o) => o.joueur === j.id && o.acheteur === monClubId) : [];
  const offreEnCours = mesOffres.find(offreActive);
  // toute la saison, même s'il a changé de club en cours de route
  const ss = statsDeLaSaison(j, e.saison);
  const moy = ss.matchs ? ss.sommeNotes / ss.matchs : 0;
  const coutSupervision = monClub ? 20_000 + 10_000 * monClub.installations.recrutement : 0;
  const indemnite = j.contrat ? (j.contrat.fin - e.saison + 1) * j.contrat.salaire * 0.5 : 0;

  return (
    <div class="pile">
      <section class="carte entete-joueur">
        <CarteJoueur etat={e} j={j} monClub={monClubId} grande />
        <div class="identite-joueur">
          <h1>{j.nomComplet || j.nom}</h1>
          <p>{LIGNES[j.ligne]} ({postes(j)}) · {j.age} ans · {nationaliteFr(j.nationalite)}</p>
          <p><NomClub etat={e} id={j.clubId} /> {j.pret && <small class="muet"> (prêté par {e.clubs[j.pret.clubPreteur]?.nom})</small>} {iconesStatut(e, j, monClubId)}</p>
          {placesBallonDor(e, j.id).filter((p) => p.rang <= 3).map((p) => (
            <p key={p.saison}><a href={lien(`ballon-dor/${p.saison}`)}><Trophee comp="BDOR" taille={18} /> {p.rang === 1 ? "Ballon d'Or" : `${p.rang}e du Ballon d'Or`} {libelleSaison(p.saison)}</a></p>
          ))}
        </div>
        <div class="valeur"><small>Valeur</small><strong>{montant(j.valeur)}</strong></div>
      </section>

      <div class="grille-2">
        <Carte titre="Potentiel">
          {est ? (
            <>
              <p class="gros-texte">{est.type === 'potentiel' ? `${est.min}${est.max !== est.min ? ` – ${est.max}` : ''}` : `${est.min} – ${est.max} dans 2 ans`}</p>
              <p class="muet">{est.type === 'potentiel' ? 'Note maximale estimée par tes recruteurs. Mieux le connaître resserre la fourchette, sans changer son vrai potentiel.' : 'Projection : le joueur a passé son pic.'}</p>
              <div class="jauge"><span>Connaissance</span><Barre valeur={est.connaissance} classe="b-bleu" /><strong>{Math.round(est.connaissance)} %</strong></div>
              {!mien && <button class="secondaire" onClick={() => commande({ type: 'suivreJoueur', joueur: j.id, suivre: !etatScouting(e, MOI).suivis.includes(j.id) })}><Star size={16} class="ic" /> {etatScouting(e, MOI).suivis.includes(j.id) ? 'Ne plus suivre' : 'Suivre ce joueur'}</button>}
              {!mien && <button class="secondaire" disabled={Math.round(est.connaissance) >= 100} onClick={() => commande({ type: 'superviser', joueur: j.id })}><Search size={16} class="ic" /> {Math.round(est.connaissance) >= 100 ? 'Tout est connu' : `Superviser (${montant(coutSupervision)})`}</button>}
            </>
          ) : <p class="muet">—</p>}
        </Carte>

        <Carte titre="État">
          <div class="jauge"><span>Énergie</span><Barre valeur={j.energie} /><strong>{Math.round(j.energie)}</strong></div>
          <div class="jauge"><span>Moral</span><Barre valeur={j.moral} /><strong>{Math.round(j.moral)}</strong></div>
          <div class="jauge"><span>Temps de jeu</span><Barre valeur={j.tempsJeu * 100} classe="b-bleu" /><strong>{Math.round(j.tempsJeu * 100)} %</strong></div>
          <p>Forme : <Forme f={j.forme} /> {j.forme > 0.4 ? 'en forme' : j.forme < -0.4 ? 'en méforme' : 'normale'}</p>
          {j.blessure && j.blessure.jusqua > e.jour && <p class="rouge"><Ambulance size={16} class="ic" /> {j.blessure.libelle} — encore {j.blessure.jusqua - e.jour} jour(s)</p>}
          {j.suspension && j.suspension > 0 ? <p class="rouge"><i class="carton rouge" /> Suspendu pour {j.suspension} match{j.suspension > 1 ? 's' : ''}</p> : null}
          {(ss.jaunes ?? 0) + (ss.rouges ?? 0) > 0 && <p class="muet"><i class="carton jaune" /> {ss.jaunes ?? 0} · <i class="carton rouge" /> {ss.rouges ?? 0} cette saison{(j.cumulJaunes ?? 0) > 0 ? ` (${j.cumulJaunes}/5 avant suspension)` : ''}</p>}
          {j.historiqueBlessures.length > 0 && <p class="muet">{j.historiqueBlessures.length} blessure(s) dans sa carrière.</p>}
        </Carte>

        <Carte titre="Contrat">
          {j.contrat ? (
            <>
              <p>Jusqu'au 30 juin <strong>{j.contrat.fin + 1}</strong></p>
              {mien && <p>Salaire : <strong>{montant(j.contrat.salaire)}</strong> / an</p>}
              {j.contrat.clause && <p>Clause libératoire : <strong>{montant(j.contrat.clause)}</strong></p>}
            </>
          ) : <p>Libre de tout contrat{j.libreDepuis !== null ? (e.jour - j.libreDepuis < 1 ? " depuis aujourd'hui" : ` depuis ${e.jour - j.libreDepuis} jour${e.jour - j.libreDepuis > 1 ? 's' : ''}`) : ''}.</p>}
          {mien && j.refusNegociationJusqua > e.jour && (
            <p class="rouge"><strong>Il refuse de prolonger.</strong> {j.refusRaison} Tu pourras en reparler dans {j.refusNegociationJusqua - e.jour} jour(s).</p>
          )}
          {j.pret?.academie && j.pret.clubPreteur === monClubId && <PretJeune j={j} />}
          {j.pret && !(j.pret.academie && j.pret.clubPreteur === monClubId) && <p class="muet">Prêt jusqu'au 30 juin{j.pret.optionAchat ? ` · option d'achat ${montant(j.pret.optionAchat)}${j.pret.obligationAchat ? ' (obligatoire)' : ''}` : ''}</p>}
        </Carte>

        <Carte titre={`Saison ${e.saison}-${(e.saison + 1) % 100}`}>
          <div class="resume-chiffres compact">
            <div><strong>{ss.matchs}</strong><small>matchs</small></div>
            <div><strong>{ss.buts}</strong><small>buts</small></div>
            <div><strong>{ss.passes}</strong><small>passes déc.</small></div>
            <div><strong>{moy ? moy.toFixed(2) : '–'}</strong><small>note moy.</small></div>
          </div>
        </Carte>
      </div>

      {mien && monClub && (
        <Carte titre="Actions">
          <div class="boutons-actions">
            {!j.pret && j.contrat && <button disabled={j.refusNegociationJusqua > e.jour} onClick={() => setModale('prolonger')}><PenLine size={16} class="ic" /> Prolonger</button>}
            {!j.pret && <button class="secondaire" onClick={() => j.enVente ? commande({ type: 'mettreEnVente', joueur: j.id, enVente: false }) : setModale('vente')}>{j.enVente ? <><X size={16} class="ic" /> Retirer de la vente</> : <><Coins size={16} class="ic" /> Mettre en vente</>}</button>}
            {!j.pret && <button class="secondaire" onClick={() => commande({ type: 'mettreEnPret', joueur: j.id, enPret: !j.enPret })}>{j.enPret ? <><X size={16} class="ic" /> Ne plus proposer au prêt</> : <><Send size={16} class="ic" /> Proposer au prêt</>}</button>}
            {j.pret && j.clubId === monClub.id && j.pret.optionAchat !== null && !j.pret.obligationAchat && (
              <button onClick={() => commande({ type: 'leverOption', joueur: j.id, lever: !j.pret!.optionLevee })}>{j.pret.optionLevee ? "Annuler la levée d'option" : `Lever l'option (${montant(j.pret.optionAchat)})`}</button>
            )}
            {j.pret?.academie && j.pret.clubPreteur === monClub.id && (
              <button class="secondaire" disabled={!mercatoOuvert(e.jour)} title={mercatoOuvert(e.jour) ? undefined : 'Rappel possible pendant le mercato (janvier, juillet-août)'}
                onClick={() => { if (confirm(`Rappeler ${j.nom} dans ton effectif ? Son prêt s'arrête aussitôt.`)) commande({ type: 'rappelerPretJeune', joueur: j.id }); }}><Undo2 size={16} class="ic" /> Rappeler de prêt</button>
            )}
            {!j.pret && j.clubId === monClub.id && (
              <button class="danger" onClick={() => { if (confirm(`Libérer ${j.nom} ? Indemnité : ${montant(indemnite)}. Il partira immédiatement.`)) commande({ type: 'liberer', joueur: j.id }); }}>Libérer</button>
            )}
          </div>
        </Carte>
      )}

      {!mien && monClub && (
        <Carte titre="Recrutement">
          {offreEnCours ? (
            <>
              <p>Offre en cours : <strong>{libelleStatut(offreEnCours.statut, offreEnCours.reflexion)}</strong></p>
              <button onClick={() => { setReprise(offreEnCours.id); setModale('offre'); }}><MessagesSquare size={16} class="ic" /> Reprendre la discussion</button>
            </>
          ) : j.pret ? (
            <p class="muet">Joueur prêté : impossible de négocier avant la fin du prêt.</p>
          ) : (
            <>
              {!j.clubId ? <p>Joueur libre : aucune indemnité, seulement un salaire et une prime à la signature si tu veux. Recrutable à tout moment.</p> : !mercatoOuvert(e.jour) ? <p class="muet">Mercato fermé : tu pourras faire une offre en été (juillet-août) ou en janvier.</p> : !j.enVente && !j.enPret ? <p class="muet">Ce joueur n'est pas sur le marché : son club peut refuser ou réclamer bien plus que sa valeur.</p> : null}
              {(j.clubId === null || mercatoOuvert(e.jour)) && <button onClick={() => { setReprise(undefined); setModale('offre'); }}><FilePen size={16} class="ic" /> {j.clubId ? 'Faire une offre' : 'Lui proposer un contrat'}</button>}
            </>
          )}
          {mesOffres.filter((o) => !offreActive(o)).slice(-1).map((o) => <p class="muet" key={o.id}>Dernière offre : {libelleStatut(o.statut)}{o.raison ? ` (${o.raison})` : ''}.</p>)}
        </Carte>
      )}

      {j.carriere.length > 0 && (
        <Carte titre="Carrière">
          <div class="table-defile">
            <table class="table">
              <thead><tr><th>Saison</th><th>Club</th><th class="num">M</th><th class="num">B</th><th class="num">P</th><th class="num">Moy.</th><th class="num">Note</th></tr></thead>
              <tbody>
                {[...j.carriere].reverse().map((c, i) => (
                  <tr key={i}>
                    <td>{c.saison}-{(c.saison + 1) % 100}</td>
                    <td><NomClub etat={e} id={c.clubId} court /></td>
                    <td class="num">{c.matchs}</td><td class="num">{c.buts}</td><td class="num">{c.passes}</td>
                    <td class="num">{c.matchs ? (c.sommeNotes / c.matchs).toFixed(2) : '–'}</td>
                    <td class="num">{Math.round(c.note)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Carte>
      )}

      {modale === 'prolonger' && monClub && <Prolongation joueurId={j.id} fermer={() => setModale(null)} />}
      {modale === 'vente' && <ModaleVente j={j} fermer={() => setModale(null)} />}
      {modale === 'offre' && monClub && <Negociation joueurId={j.id} offreId={reprise} fermer={() => setModale(null)} />}
    </div>
  );
}

function ModaleVente({ j, fermer }: { j: Joueur; fermer: () => void }) {
  const [prix, setPrix] = useState(Math.round(j.valeur / 1e5) * 1e5);
  return (
    <Modale titre={`Mettre ${j.nom} en vente`} fermer={fermer}>
      <p>Valeur estimée : <strong>{montant(j.valeur)}</strong>. Les clubs intéressés feront des offres pendant le mercato.</p>
      <ChampMontant label="Prix demandé" valeur={prix} changer={setPrix} />
      <div class="boutons">
        <button onClick={() => { commande({ type: 'mettreEnVente', joueur: j.id, enVente: true, prix }); fermer(); }}>Mettre en vente</button>
        <button class="secondaire" onClick={fermer}>Annuler</button>
      </div>
    </Modale>
  );
}

/** Jeune de l'académie prêté par mon club : club d'accueil, rôle promis et bilan depuis le début du prêt. */
function PretJeune({ j }: { j: Joueur }) {
  const { etat } = useJeu();
  const e = etat!;
  const b = bilanPretJeune(e, j);
  const p = j.pret!;
  return (
    <div class="pret-jeune">
      <p><strong>En prêt à {e.clubs[j.clubId!]?.nom}</strong> jusqu'au 30 juin · {LIBELLE_ROLE[p.academie!.role]} promis · {Math.round(p.partSalaire * 100)} % du salaire payé par le club d'accueil</p>
      <p class="muet">Depuis le début du prêt : {b.matchs} match{b.matchs > 1 ? 's' : ''} sur {b.matchsClub}, {b.minutes} min, {b.buts} but{b.buts > 1 ? 's' : ''}, {b.passes} passe{b.passes > 1 ? 's' : ''} déc.{b.note !== null ? `, note moy. ${b.note.toFixed(1)}` : ''} · note {Math.round(p.noteDebut)} → {Math.round(j.note)}</p>
      {!mercatoOuvert(e.jour) && <p class="muet">Rappel possible pendant le mercato (janvier, ou juillet-août).</p>}
    </div>
  );
}
