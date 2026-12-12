/**
 * Avant-match : s'affiche le jour de chaque match du club, juste avant le direct.
 * Affiche, chances, forme des deux équipes, joueurs clés adverses, notre onze et nos absents.
 */
import { Ambulance, Ban, BatteryLow, Building2, ChevronLeft, ClipboardList, Hourglass, MapPin, Play, Plane, TrendingDown, TriangleAlert } from 'lucide-preact';
import {
  classementsJoueurs, coachDuClub, LIBELLE_PALIER, palier, coteAvantMatch, disponible, feuilleDuMatch, formaterDate, joueursDuClub, lignesDesTitulaires, offreActive, placesDuOnze, prochainMatch,
  type Club, type EtatJeu, type Joueur, type Ligne, type Match,
} from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { cote, Division, Ecusson, Note, nomCompetition, poste, Vide } from '../ui/commun';
import { matchsDe, pourcent, resultat } from '../ui/aides';
import { aller, lien } from '../ui/routeur';
import { lancerContinuer } from '../ui/continuer';
import { coutPlace, horsPoste, raisonHorsPoste } from '../ui/postes';
import './avant-match.css';
import { NomEntraineur } from './entraineur';

/** Notre match du jour (pas encore joué), ou null. */
function matchDuJour(e: EtatJeu): Match | null {
  const club = e.managers[MOI].club;
  const m = club ? prochainMatch(e, club) : null;
  return m && m.jour <= e.jour ? m : null;
}

const FATIGUE = 60;
const MEFORME = -1.2;

export function EcranAvantMatch() {
  const { etat, occupe } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  const m = matchDuJour(e);
  if (!clubId || !m) {
    return (
      <div class="pile">
        <Vide>Pas de match aujourd'hui.</Vide>
        <button onClick={() => aller('tableau', true)}>Retour au bureau</button>
      </div>
    );
  }
  const dom = m.dom === clubId;
  const adv = e.clubs[dom ? m.ext : m.dom];
  const moi = e.clubs[clubId];
  const [v, n, d] = coteAvantMatch(e, m);

  return (
    <div class="am">
      <section class="carte am-affiche">
        <p class="am-comp">
          <strong>{nomCompetition(e, m.comp)}</strong> · {m.tour.replace(/ \((aller|retour)\)$/, ' · $1')}
        </p>
        <p class="am-lieu">
          {formaterDate(m.jour, true)} · {m.neutre ? <><MapPin size={14} class="ic" /> Terrain neutre</>
            : dom ? <><Building2 size={14} class="ic" /> À domicile</> : <><Plane size={14} class="ic" /> À l'extérieur</>}
          {!m.neutre && <> · {e.clubs[m.dom].stade.nom}</>}
        </p>
        <div class="am-equipes">
          <Equipe etat={e} m={m} club={e.clubs[m.dom]} />
          <span class="am-vs">VS</span>
          <Equipe etat={e} m={m} club={e.clubs[m.ext]} />
        </div>
        {e.entraineurs && <p class="am-coachs"><Coach etat={e} club={m.dom} /><Coach etat={e} club={m.ext} /></p>}
        <div class="tm-chances am-chances" title="Chances avant le match">
          <div class="barre-cotes">
            <i class={dom ? 'c-v' : 'c-d'} style={{ width: `${v * 100}%` }} />
            <i class="c-n" style={{ width: `${n * 100}%` }} />
            <i class={dom ? 'c-d' : 'c-v'} style={{ width: `${d * 100}%` }} />
          </div>
          <p><span class={dom ? 'c-v' : 'c-d'}>{dom ? 'Victoire' : 'Défaite'} {pourcent(v)}</span><span class="c-n">Nul {pourcent(n)}</span><span class={dom ? 'c-d' : 'c-v'}>{dom ? 'Défaite' : 'Victoire'} {pourcent(d)}</span></p>
        </div>
      </section>

      <div class="am-grille">
        <MonEquipe etat={e} club={moi} />
        <Adversaire etat={e} club={adv} />
      </div>

      <div class="am-actions">
        <button class="secondaire" onClick={() => aller('tactique?depuis=avant-match')}><ClipboardList size={18} class="ic" /> Modifier la tactique</button>
        <button class="jaune gros" disabled={occupe} onClick={() => lancerContinuer('avant-match', undefined, true)}>
          {occupe ? <><Hourglass size={18} class="ic" /> Simulation…</> : <><Play size={16} class="ic" fill="currentColor" /> Lancer le match</>}
        </button>
      </div>
    </div>
  );
}

/** Logo, nom, rang en championnat et 5 derniers résultats (toutes compétitions). */
function Equipe({ etat, m, club }: { etat: EtatJeu; m: Match; club: Club }) {
  const forme = matchsDe(etat, club.id).filter((x) => x.joue).slice(-5).map((x) => resultat(x, club.id));
  // rang seulement en championnat (en coupe, la division est déjà indiquée)
  const ligue = etat.competitions[m.comp]?.type === 'championnat' ? etat.competitions[m.comp] : null;
  const ligne = ligue?.classement.find((l) => l.club === club.id);
  const rang = ligue && ligne && ligne.j > 0 ? ligue.classement.indexOf(ligne) + 1 : null;
  return (
    <a class="am-equipe" href={lien(`club/${club.id}`)}>
      <span class="am-logo"><Ecusson club={club} taille={56} /></span>
      <strong>{club.nom}</strong>
      <Division etat={etat} comp={m.comp} club={club.id} />
      {rang && <small class="am-rang">{rang}{rang === 1 ? 'er' : 'e'} au classement</small>}
      <span class="forme-serie" title="5 derniers matchs">
        {forme.length ? forme.map((r, k) => <span key={k} class={`pastille-res r-${r}`}>{r}</span>) : <small class="muet">Premier match</small>}
      </span>
    </a>
  );
}

const ORDRE: Ligne[] = ['A', 'M', 'D', 'G'];

function MonEquipe({ etat, club }: { etat: EtatJeu; club: Club }) {
  const t = club.tactique;
  // le onze exact que le match utilisera : absents déjà remplacés
  const { titulaires: ids, changements } = feuilleDuMatch(etat, club);
  const lignes = lignesDesTitulaires(t.formation);
  const parLigne = (l: Ligne) => ids.map((id, i) => ({ j: etat.joueurs[id], l: lignes[i] })).filter((x) => x.j && x.l === l)
    .map((x) => x.j).sort((a, b) => cote(a) - cote(b));
  const tous = joueursDuClub(etat, club.id);
  const absents = tous.filter((j) => !disponible(j, etat.jour)).sort((a, b) => b.note - a.note);
  const horsPlace = placesDuOnze(etat, ids, t.formation).filter(horsPoste);
  const gene = new Set(horsPlace.map((p) => p.id));
  // une signature (arrivée ou départ) peut tomber ce matin, avant le coup d'envoi
  const enAttente = etat.offres.filter((o) => offreActive(o) && o.statut === 'attente_joueur' && o.decision <= etat.jour && (o.acheteur === club.id || o.vendeur === club.id));
  const fatigues = ids.map((id) => etat.joueurs[id]).filter((j) => j && disponible(j, etat.jour) && j.energie < FATIGUE);
  const meforme = ids.map((id) => etat.joueurs[id]).filter((j) => j && disponible(j, etat.jour) && j.energie >= FATIGUE && j.forme <= MEFORME);
  const style = t.style === 'offensif' ? 'Offensif' : t.style === 'defensif' ? 'Défensif' : 'Équilibré';
  return (
    <section class="carte am-bloc">
      <header class="am-titre"><h3>Mon équipe</h3><span class="am-formation">{t.formation} · {style}</span></header>
      <div class="am-terrain">
        {ORDRE.map((l) => (
          <div class="am-rang-terrain" key={l}>
            {parLigne(l).map((j) => {
              const etatJ = `${!disponible(j, etat.jour) ? 'absent' : j.energie < FATIGUE ? 'fatigue' : ''} ${gene.has(j.id) ? 'hors-poste' : ''}`;
              return (
                <a key={j.id} class={`am-pion ${etatJ}`} href={lien(`joueur/${j.id}`)} title={`${j.nom} · ${poste(j)}`}>
                  <span class="am-rond">{Math.round(j.note)}</span>
                  <span class="am-nom">{j.nom}</span>
                </a>
              );
            })}
          </div>
        ))}
      </div>
      {(absents.length > 0 || fatigues.length > 0 || meforme.length > 0 || horsPlace.length > 0 || changements.length > 0 || enAttente.length > 0) ? (
        <ul class="am-alertes">
          {enAttente.map((o) => (
            <li key={o.id} class="orange-l"><Hourglass size={16} class="ic" /><span>Réponse de <a href={lien(`joueur/${o.joueur}`)}>{etat.joueurs[o.joueur]?.nom}</a> attendue ce matin : un transfert conclu peut changer le onze.</span></li>
          ))}
          {changements.map((c) => (
            <li key={c} class="rouge-l"><TriangleAlert size={16} class="ic" /><span>{c}</span></li>
          ))}
          {horsPlace.map((p) => (
            <li key={`hp-${p.id}`} class="orange-l">
              <TriangleAlert size={16} class="ic" />
              <span><a href={lien(`joueur/${p.id}`)}>{etat.joueurs[p.id].nom}</a> ({poste(etat.joueurs[p.id])}) {p.aisance === 'secondaire' ? 'moins à l\'aise' : 'hors poste'} {coutPlace(p)}. <em>{raisonHorsPoste(etat, club.id, p, ids)}.</em></span>
            </li>
          ))}
          {absents.map((j) => (
            <li key={j.id} class="rouge-l">
              {j.blessure && j.blessure.jusqua > etat.jour ? <Ambulance size={16} class="ic" /> : <Ban size={16} class="ic" />}
              <a href={lien(`joueur/${j.id}`)}>{j.nom}</a>
              <small>{j.blessure && j.blessure.jusqua > etat.jour ? `blessé, ${j.blessure.jusqua - etat.jour} j` : j.suspension ? 'suspendu' : 'indisponible'}</small>
            </li>
          ))}
          {fatigues.map((j) => (
            <li key={j.id} class="orange-l"><BatteryLow size={16} class="ic" /><a href={lien(`joueur/${j.id}`)}>{j.nom}</a><small>fatigué ({Math.round(j.energie)} %)</small></li>
          ))}
          {meforme.map((j) => (
            <li key={j.id} class="orange-l"><TrendingDown size={16} class="ic" /><a href={lien(`joueur/${j.id}`)}>{j.nom}</a><small>en méforme</small></li>
          ))}
        </ul>
      ) : <p class="am-ok">Tout le monde est disponible.</p>}
    </section>
  );
}

function Adversaire({ etat, club }: { etat: EtatJeu; club: Club }) {
  // meilleures notes de la saison ; en début de saison, les meilleurs joueurs de l'effectif
  const stats = classementsJoueurs(etat, { club: club.id }, 20);
  const buts = new Map(stats.buteurs.map((s) => [s.joueur, s.buts]));
  const cles: { j: Joueur; moyenne: number | null }[] = stats.notes.filter((s) => etat.joueurs[s.joueur]?.clubId === club.id)
    .slice(0, 3).map((s) => ({ j: etat.joueurs[s.joueur], moyenne: s.note }));
  if (cles.length < 3) {
    const pris = new Set(cles.map((c) => c.j.id));
    for (const j of joueursDuClub(etat, club.id).sort((a, b) => b.note - a.note)) {
      if (cles.length >= 3) break;
      if (!pris.has(j.id)) cles.push({ j, moyenne: null });
    }
  }
  const absents = joueursDuClub(etat, club.id).filter((j) => !disponible(j, etat.jour)).length;
  return (
    <section class="carte am-bloc">
      <header class="am-titre"><h3><Ecusson club={club} taille={20} /> {club.nom}</h3><span class="am-formation">{club.tactique.formation}</span></header>
      <p class="am-sous">Joueurs à surveiller</p>
      <ul class="am-cles">
        {cles.map(({ j, moyenne }) => (
          <li key={j.id}>
            <Note n={j.note} petit />
            <a href={lien(`joueur/${j.id}`)}><strong>{j.nom}</strong><small>{poste(j)}</small></a>
            <span class="am-stat">
              {buts.get(j.id) ? <span>{buts.get(j.id)} but{buts.get(j.id)! > 1 ? 's' : ''}</span> : null}
              {moyenne !== null && <span>{moyenne.toFixed(1)} de moy.</span>}
            </span>
          </li>
        ))}
      </ul>
      {absents > 0 && <p class="am-sous"><TriangleAlert size={14} class="ic" /> {absents} absent{absents > 1 ? 's' : ''} chez eux</p>}
    </section>
  );
}

/** Sur la Tactique ouverte depuis l'avant-match : revenir ou lancer directement. */
export function RetourAvantMatch() {
  const { etat, occupe } = useJeu();
  if (!etat || !matchDuJour(etat)) return null;
  return (
    <div class="retour-barre am-retour">
      <button class="retour-haut" onClick={() => aller('avant-match')}><ChevronLeft size={22} class="ic" /> Avant-match</button>
      <button class="jaune" disabled={occupe} onClick={() => lancerContinuer('tactique', undefined, true)}><Play size={14} class="ic" fill="currentColor" /> Lancer le match</button>
    </div>
  );
}

/** Entraîneur d'une équipe (lien vers sa fiche), ou poste vacant. */
function Coach({ etat, club }: { etat: EtatJeu; club: string }) {
  const c = coachDuClub(etat, club);
  if (!c) return <small class="muet">Sans entraîneur</small>;
  return <small><NomEntraineur id={c.id} nom={c.nomComplet} />{c.manager ? '' : ` · ${LIBELLE_PALIER[palier(c)]}`}</small>;
}
