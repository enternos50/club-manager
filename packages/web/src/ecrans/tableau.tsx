import { Briefcase, Building2, ArrowLeftRight, BatteryLow, ClipboardList, Coins, Hourglass, Luggage, Mail, Plane, Play, Scale, Shield, Swords, Target, Trophy, TriangleAlert, Users, Ambulance, CircleCheck, CircleX, ChevronRight } from 'lucide-preact';
import {
  actionsEnAttente, actualitesPour, coteAvantMatch, dateDe, finMercato, formaterDate, libelleSaison, mercatoOuvert, prochainMatch,
  type EtatJeu, type Match,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { lancerContinuer } from '../ui/continuer';
import { Carte, Ecusson, montant, NomClub, nomCompetition, Vide } from '../ui/commun';
import { matchsDe, pourcent, resultat, scoreTexte } from '../ui/aides';
import { lien, useRoute } from '../ui/routeur';
import { MiniClassement } from './classements';

/** Ordre d'affichage des vainqueurs dans le bilan : coupes d'Europe puis grands championnats. */
const ORDRE_BILAN = ['LDC', 'LE', 'LC', 'L1', 'PL', 'LIGA', 'SA', 'BL'];
function cleBilan(p: { comp: string; vainqueur: string }, club: { id: string; ligue: string | null } | null): number {
  if (p.vainqueur === club?.id) return -2;
  if (p.comp === club?.ligue) return -1;
  return ORDRE_BILAN.indexOf(p.comp);
}

export function Tableau() {
  const { etat, occupe } = useJeu();
  const e = etat!;
  const man = e.managers[MOI];
  const club = man.club ? e.clubs[man.club] : null;
  const attente = actionsEnAttente(e, MOI);
  const prochain = club ? prochainMatch(e, club.id) : null;
  const derniers = club ? matchsDe(e, club.id).filter((m) => m.joue).slice(-5) : [];
  const bilan = man.historique.find((h) => h.saison === e.saison - 1);
  const mois = dateDe(e.jour).mois;
  const debutSaison = mois === 7 || mois === 8;
  const mercato = mercatoOuvert(e.jour);
  const fin = finMercato(e.jour);
  const news = actualitesPour(e, MOI, 200).filter((a) => a.prive === MOI || (club && a.clubs.includes(club.id))).slice(0, 5);
  const route = useRoute();

  // chiffres des tuiles
  const joueurs = club ? club.effectif.map((id) => e.joueurs[id]).filter(Boolean) : [];
  const blesses = joueurs.filter((j) => j.blessure && j.blessure.jusqua > e.jour).length;
  const fatigues = joueurs.filter((j) => j.energie < 60).length;
  const ligne = club?.ligue ? e.competitions[club.ligue]?.classement.find((l) => l.club === club.id) : null;
  const rang = club?.ligue && ligne && ligne.j > 0 ? e.competitions[club.ligue].classement.indexOf(ligne) + 1 : null;
  const decisions = attente.offresRecues.length + attente.contrePropositions.length;

  return (
    <div class="hub">
      {!club && (
        <div class="bandeau info-b"><span class="b-icone"><Luggage size={24} /></span><div><strong>Sans club</strong><p>Réputation d'entraîneur : {Math.round(man.reputation)}/100. Avance le temps : des clubs te feront des propositions.</p></div></div>
      )}

      {attente.offresEmploi.map((o) => (
        <div class="bandeau alerte-b" key={o.id}>
          <span class="b-icone"><Briefcase size={24} /></span>
          <div><strong>Offre d'emploi : <NomClub etat={e} id={o.club} /></strong><p>{o.texte}</p></div>
          <span class="boutons">
            <button class="jaune" onClick={() => commande({ type: 'emploi', offre: o.id, accepter: true })}>Accepter</button>
            <button class="secondaire" onClick={() => commande({ type: 'emploi', offre: o.id, accepter: false })}>Refuser</button>
          </span>
        </div>
      ))}

      {decisions > 0 && (
        <a class="bandeau alerte-b" href={lien(attente.offresRecues.length ? 'mercato/recues' : 'mercato/offres')}>
          <span class="b-icone"><Mail size={24} /></span>
          <div><strong>{decisions} décision{decisions > 1 ? 's' : ''} à prendre</strong><p>{attente.offresRecues.length ? `${attente.offresRecues.length} offre(s) pour tes joueurs` : ''}{attente.offresRecues.length && attente.contrePropositions.length ? ' · ' : ''}{attente.contrePropositions.length ? `${attente.contrePropositions.length} réponse(s) à tes offres` : ''}</p></div>
          <span class="b-fleche">›</span>
        </a>
      )}

      {club && (
        <section class="tuile-match">
          {prochain ? <ProchainMatch etat={e} m={prochain} club={club.id} /> : <p class="muet">Pas de match prévu pour le moment.</p>}
          <button class="jaune gros" disabled={occupe} onClick={() => lancerContinuer(route.ecran || 'tableau')}>
            {occupe ? <><Hourglass size={18} class="ic" /> Simulation…</> : <><Play size={16} class="ic" fill="currentColor" /> {!prochain ? 'Continuer' : prochain.jour <= e.jour ? 'Jouer le match' : `Continuer · match dans ${prochain.jour - e.jour} j`}</>}
          </button>
        </section>
      )}

      {club && (
        <div class="tuiles">
          <a class="tuile t-violet" href={lien('effectif')}>
            <span class="t-icone"><Users size={26} /></span><span class="t-titre">Effectif</span>
            <strong class="t-chiffre">{joueurs.length}</strong>
            <span class="t-sous">{blesses ? <><Ambulance size={14} class="ic" /> {blesses} blessé{blesses > 1 ? 's' : ''}</> : 'Aucun blessé'}{fatigues ? <> · <BatteryLow size={14} class="ic" /> {fatigues} fatigué{fatigues > 1 ? 's' : ''}</> : null}</span>
          </a>
          <a class="tuile t-rose" href={lien('tactique')}>
            <span class="t-icone"><ClipboardList size={26} /></span><span class="t-titre">Tactique</span>
            <strong class="t-chiffre">{club.tactique.formation}</strong>
            <span class="t-sous">{club.tactique.style === 'offensif' ? <><Swords size={14} class="ic" /> Offensif</> : club.tactique.style === 'defensif' ? <><Shield size={14} class="ic" /> Défensif</> : <><Scale size={14} class="ic" /> Équilibré</>}</span>
          </a>
          <a class="tuile t-orange" href={lien('mercato')}>
            <span class="t-icone"><ArrowLeftRight size={26} /></span><span class="t-titre">Mercato</span>
            <strong class="t-chiffre">{mercato ? 'Ouvert' : 'Fermé'}</strong>
            <span class="t-sous">{mercato && fin !== null ? `jusqu'au ${formaterDate(fin)}` : 'Joueurs libres toujours dispo'}</span>
            {decisions > 0 && <span class="t-badge">{decisions}</span>}
          </a>
          <a class="tuile t-bleu" href={lien(club.ligue ? `classements/${club.ligue}` : 'classements')}>
            <span class="t-icone"><Trophy size={26} /></span><span class="t-titre">Classement</span>
            <strong class="t-chiffre">{rang ? `${rang}${rang === 1 ? 'er' : 'e'}` : '—'}</strong>
            <span class="t-sous">{ligne && ligne.j > 0 ? `${ligne.pts} pts · ${ligne.j} matchs` : club.ligue ? nomCompetition(e, club.ligue) : ''}</span>
          </a>
          <a class="tuile t-vert" href={lien('club')}>
            <span class="t-icone"><Coins size={26} /></span><span class="t-titre">Finances</span>
            <strong class="t-chiffre">{montant(club.finances.solde)}</strong>
            <span class="t-sous">en caisse</span>
          </a>
          {man.objectif && (
            <a class="tuile t-gris" href={lien('club')}>
              <span class="t-icone"><Target size={26} /></span><span class="t-titre">Direction</span>
              <strong class="t-chiffre t-moyen">{man.objectif.libelle}</strong>
              <span class="t-jauge"><i style={{ width: `${Math.round(man.confiance)}%`, background: man.confiance >= 60 ? '#3ddc84' : man.confiance >= 30 ? '#ffb84d' : '#ff6b6b' }} /></span>
              <span class="t-sous">Confiance {Math.round(man.confiance)}/100{e.config.licenciement && man.confiance < 30 ? <> · <TriangleAlert size={14} class="ic" /> place menacée</> : null}</span>
            </a>
          )}
        </div>
      )}

      {club && derniers.length > 0 && (
        <section class="carte">
          <div class="entete-carte"><h3>Derniers résultats</h3><a href={lien('calendrier')}>Calendrier ›</a></div>
          <div class="series">
            {derniers.map((m) => {
              const r = resultat(m, club.id);
              const adv = m.dom === club.id ? m.ext : m.dom;
              return (
                <a key={m.id} href={lien(`match/${m.id}`)} class={`serie r-${r}`}>
                  <Ecusson club={e.clubs[adv]} taille={30} />
                  <strong>{scoreTexte(m)}</strong>
                  <span>{r === 'V' ? 'Victoire' : r === 'N' ? 'Nul' : 'Défaite'}</span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {bilan && debutSaison && (
        <Carte titre={`Bilan ${libelleSaison(bilan.saison)}`}>
          <p>{bilan.rang ? `${bilan.rang}e de ${nomCompetition(e, bilan.comp ?? '')}` : 'Saison terminée'} — objectif « {bilan.objectif} » {bilan.atteint ? <strong class="vert">atteint <CircleCheck size={16} class="ic" /></strong> : <strong class="rouge">manqué <CircleX size={16} class="ic" /></strong>}</p>
          <ul class="palmares-saison">
            {e.palmares.filter((p) => p.saison === bilan.saison && (p.vainqueur === club?.id || ORDRE_BILAN.includes(p.comp)))
              .sort((a, b) => cleBilan(a, club) - cleBilan(b, club)).map((p) => (
              <li key={p.comp}><span>{p.nom}</span> <NomClub etat={e} id={p.vainqueur} /></li>
            ))}
          </ul>
        </Carte>
      )}

      <div class="grille-2">
        {club?.ligue && (
          <Carte titre={nomCompetition(e, club.ligue)} action={<a href={lien(`classements/${club.ligue}`)}>Tout voir ›</a>}>
            <MiniClassement etat={e} comp={club.ligue} club={club.id} />
          </Carte>
        )}
        <Carte titre="Actualités" action={<a href={lien('actualites')}>Tout voir ›</a>}>
          {news.length === 0 ? <Vide>Rien de neuf.</Vide> : (
            <ul class="liste-actus">
              {news.map((a, i) => <li key={i}><small class="muet">{formaterDate(a.jour)}</small> {a.texte}</li>)}
            </ul>
          )}
        </Carte>
      </div>
    </div>
  );
}

/** Texte sombre sur une couleur claire, blanc sinon. */
function texteSur(hex: string): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 160 ? '#111' : '#fff';
}

function ProchainMatch({ etat, m, club }: { etat: EtatJeu; m: Match; club: string }) {
  const [v, n, d] = coteAvantMatch(etat, m);
  const dom = m.dom === club;
  const comp = etat.competitions[m.comp];
  const forme = (id: string) => comp?.classement.find((l) => l.club === id)?.forme.slice(-5) ?? [];
  return (
    <div class="prochain">
      <p class="tm-titre">Prochain match · {m.tour}</p>
      <p class="tm-date">{nomCompetition(etat, m.comp)} · {formaterDate(m.jour, true)}{m.neutre ? ' · terrain neutre' : dom ? <> · <Building2 size={14} class="ic" /> à domicile</> : <> · <Plane size={14} class="ic" /> à l'extérieur</>}</p>
      <div class="affiche">
        {[m.dom, m.ext].map((id, i) => (
          <>
            {i === 1 && <span class="tm-vs">VS</span>}
            <a class="equipe" href={lien(`club/${id}`)} key={id}>
              <Ecusson club={etat.clubs[id]} taille={64} />
              <strong>{etat.clubs[id].nom}</strong>
              <span class="forme-serie">{forme(id).map((r, k) => <span key={k} class={`pastille-res r-${r}`}>{r}</span>)}</span>
            </a>
          </>
        ))}
      </div>
      <div class="barre-cotes" title="Chances avant le match">
        <i style={{ width: `${v * 100}%`, background: etat.clubs[m.dom].couleurs[0], color: texteSur(etat.clubs[m.dom].couleurs[0]) }}><span>{pourcent(v)}</span></i>
        <i style={{ width: `${n * 100}%`, background: '#555b75' }}><span>{pourcent(n)}</span></i>
        <i style={{ width: `${d * 100}%`, background: etat.clubs[m.ext].couleurs[0], color: texteSur(etat.clubs[m.ext].couleurs[0]) }}><span>{pourcent(d)}</span></i>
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
