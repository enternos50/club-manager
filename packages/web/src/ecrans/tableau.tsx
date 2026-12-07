import {
  actionsEnAttente, actualitesPour, coteAvantMatch, dateDe, finMercato, formaterDate, libelleSaison, mercatoOuvert, prochainMatch,
  type EtatJeu, type Match,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, Ecusson, NomClub, nomCompetition, Vide } from '../ui/commun';
import { matchsDe, pourcent, resultat, scoreTexte } from '../ui/aides';
import { lien } from '../ui/routeur';
import { MiniClassement } from './classements';

/** Ordre d'affichage des vainqueurs dans le bilan : coupes d'Europe puis grands championnats. */
const ORDRE_BILAN = ['LDC', 'LE', 'LC', 'L1', 'PL', 'LIGA', 'SA', 'BL'];
function cleBilan(p: { comp: string; vainqueur: string }, club: { id: string; ligue: string | null } | null): number {
  if (p.vainqueur === club?.id) return -2;
  if (p.comp === club?.ligue) return -1;
  return ORDRE_BILAN.indexOf(p.comp);
}

export function Tableau() {
  const { etat } = useJeu();
  const e = etat!;
  const man = e.managers[MOI];
  const club = man.club ? e.clubs[man.club] : null;
  const attente = actionsEnAttente(e, MOI);
  const prochain = club ? prochainMatch(e, club.id) : null;
  const derniers = club ? matchsDe(e, club.id).filter((m) => m.joue).slice(-5).reverse() : [];
  const bilan = man.historique.find((h) => h.saison === e.saison - 1);
  const mois = dateDe(e.jour).mois;
  const debutSaison = mois === 7 || mois === 8;
  const mercato = mercatoOuvert(e.jour);
  const fin = finMercato(e.jour);
  const news = actualitesPour(e, MOI, 200).filter((a) => a.prive === MOI || (club && a.clubs.includes(club.id))).slice(0, 8);

  return (
    <div class="grille-tableau">
      {!club && (
        <Carte titre="Sans club" classe="large">
          <p>Tu n'as pas de club pour le moment. Réputation d'entraîneur : <strong>{Math.round(man.reputation)}</strong>/100.</p>
          <p class="muet">Clique sur « Continuer » pour laisser passer le temps : des clubs te feront des propositions.</p>
        </Carte>
      )}

      {attente.offresEmploi.length > 0 && (
        <Carte titre="💼 Offres d'emploi" classe="large alerte">
          {attente.offresEmploi.map((o) => (
            <div class="ligne-action" key={o.id}>
              <span><NomClub etat={e} id={o.club} /> <small class="muet">{o.texte}</small></span>
              <span class="boutons">
                <button onClick={() => commande({ type: 'emploi', offre: o.id, accepter: true })}>Accepter</button>
                <button class="secondaire" onClick={() => commande({ type: 'emploi', offre: o.id, accepter: false })}>Refuser</button>
              </span>
            </div>
          ))}
        </Carte>
      )}

      {(attente.offresRecues.length > 0 || attente.contrePropositions.length > 0) && (
        <Carte titre="⏳ Des décisions t'attendent" classe="large alerte">
          {attente.offresRecues.length > 0 && <p><a href={lien('mercato/recues')}>{attente.offresRecues.length} offre(s) reçue(s) pour tes joueurs →</a></p>}
          {attente.contrePropositions.length > 0 && <p><a href={lien('mercato/offres')}>{attente.contrePropositions.length} contre-proposition(s) sur tes offres →</a></p>}
        </Carte>
      )}

      {club && (
        <Carte titre="Prochain match" action={<a href={lien('tactique')}>Tactique →</a>}>
          {prochain ? <ProchainMatch etat={e} m={prochain} club={club.id} /> : <Vide>Pas de match prévu pour le moment.</Vide>}
        </Carte>
      )}

      {club && man.objectif && (
        <Carte titre="Direction du club">
          <p>Objectif : <strong>{man.objectif.libelle}</strong></p>
          <div class="jauge">
            <span>Confiance</span><Barre valeur={man.confiance} /><strong>{Math.round(man.confiance)}</strong>
          </div>
          {e.config.licenciement && man.confiance < 30 && <p class="rouge">⚠️ Ta place est menacée.</p>}
        </Carte>
      )}

      {bilan && debutSaison && (
        <Carte titre={`Bilan ${libelleSaison(bilan.saison)}`}>
          <p>{bilan.rang ? `${bilan.rang}e de ${nomCompetition(e, bilan.comp ?? '')}` : 'Saison terminée'} — objectif « {bilan.objectif} » {bilan.atteint ? <strong class="vert">atteint ✅</strong> : <strong class="rouge">manqué ❌</strong>}</p>
          <ul class="palmares-saison">
            {e.palmares.filter((p) => p.saison === bilan.saison && (p.vainqueur === club?.id || ORDRE_BILAN.includes(p.comp)))
              .sort((a, b) => cleBilan(a, club) - cleBilan(b, club)).map((p) => (
              <li key={p.comp}><span>{p.nom}</span> <NomClub etat={e} id={p.vainqueur} /></li>
            ))}
          </ul>
        </Carte>
      )}

      {club?.ligue && (
        <Carte titre={nomCompetition(e, club.ligue)} action={<a href={lien(`classements/${club.ligue}`)}>Classement →</a>}>
          <MiniClassement etat={e} comp={club.ligue} club={club.id} />
        </Carte>
      )}

      {club && (
        <Carte titre="Derniers résultats" action={<a href={lien('calendrier')}>Calendrier →</a>}>
          {derniers.length === 0 ? <Vide>Aucun match joué.</Vide> : (
            <ul class="liste-matchs">
              {derniers.map((m) => <LigneMatch key={m.id} etat={e} m={m} club={club.id} />)}
            </ul>
          )}
        </Carte>
      )}

      <Carte titre="Mercato">
        {mercato ? <p>🟢 Ouvert jusqu'au <strong>{fin !== null ? formaterDate(fin) : '…'}</strong>.</p> : <p>🔴 Fermé. Prochaine ouverture : {mois >= 9 ? '1er janvier' : '1er juillet'}. Les joueurs libres peuvent signer à tout moment.</p>}
        <p><a href={lien('mercato')}>Chercher des joueurs →</a></p>
      </Carte>

      <Carte titre="Actualités" action={<a href={lien('actualites')}>Tout voir →</a>} classe="large">
        {news.length === 0 ? <Vide>Rien de neuf.</Vide> : (
          <ul class="liste-actus">
            {news.map((a, i) => <li key={i}><small class="muet">{formaterDate(a.jour)}</small> {a.texte}</li>)}
          </ul>
        )}
      </Carte>
    </div>
  );
}

function ProchainMatch({ etat, m, club }: { etat: EtatJeu; m: Match; club: string }) {
  const [v, n, d] = coteAvantMatch(etat, m);
  const dom = m.dom === club;
  const comp = etat.competitions[m.comp];
  const forme = (id: string) => comp?.classement.find((l) => l.club === id)?.forme.slice(-5) ?? [];
  return (
    <div class="prochain">
      <p class="muet">{nomCompetition(etat, m.comp)} · {m.tour} · {formaterDate(m.jour, true)}{m.neutre ? ' · terrain neutre' : dom ? ' · à domicile' : ' · à l\'extérieur'}</p>
      <div class="affiche">
        {[m.dom, m.ext].map((id) => (
          <a class="equipe" href={lien(`club/${id}`)} key={id}>
            <Ecusson club={etat.clubs[id]} taille={48} />
            <strong>{etat.clubs[id].nom}</strong>
            <span class="forme-serie">{forme(id).map((r, i) => <span key={i} class={`pastille-res r-${r}`}>{r}</span>)}</span>
          </a>
        ))}
      </div>
      <div class="cotes">
        <span>Victoire {etat.clubs[m.dom].court} <strong>{pourcent(v)}</strong></span>
        <span>Nul <strong>{pourcent(n)}</strong></span>
        <span>Victoire {etat.clubs[m.ext].court} <strong>{pourcent(d)}</strong></span>
      </div>
    </div>
  );
}

export function LigneMatch({ etat, m, club }: { etat: EtatJeu; m: Match; club: string }) {
  const adv = m.dom === club ? m.ext : m.dom;
  const r = resultat(m, club);
  return (
    <li>
      <a href={lien(`match/${m.id}`)} class="ligne-match">
        <small class="muet date">{formaterDate(m.jour)}</small>
        <small class="comp">{m.comp}</small>
        <span class="adv">{m.dom === club ? '' : '@ '}<Ecusson club={etat.clubs[adv]} taille={16} /> {etat.clubs[adv]?.nom}</span>
        <span class="score">{scoreTexte(m)}</span>
        {r && <span class={`pastille-res r-${r}`}>{r}</span>}
      </a>
    </li>
  );
}
