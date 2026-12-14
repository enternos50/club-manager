import { useEffect, useMemo, useState } from 'preact/hooks';
import { Ambulance, CircleCheck, CircleDot, CircleX, Clapperboard, Goal, RefreshCw, Star } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { coteAvantMatch, decrireBlessure, formaterDate, instantEvenement, libelleMinute, prochainMatch, type EtatJeu, type EvenementMatch, type Match } from '@club-manager/engine';
import { intervenir, matchModifiable, MOI, useJeu } from '../jeu/session';
import { lancerContinuer } from '../ui/continuer';
import { Carte, Ecusson, NoteMatch, nomCompetition, Vide, Division } from '../ui/commun';
import { pourcent } from '../ui/aides';
import { aller, lien } from '../ui/routeur';
import { Match2D } from '../match2d/Match2D';
import { Relecture } from '../match2d/Relecture';
import { scenarioDe, statsEquipes } from '../match2d/scenario';
import { ResultatFinale } from '../ui/finale';
import { matchEnDirect, useSuiviDirect } from '../ui/direct-en-cours';
import { declarerActivite } from '../jeu/enligne';

export function EcranMatch({ id, direct }: { id: string; direct: boolean }) {
  const { etat } = useJeu();
  const e = etat!;
  const m = e.matchs[id];
  // le direct dure jusqu'au coup de sifflet final (temps additionnel compris) : le 2D envoie alors 999
  const finale = 998;
  const [minute, setMinute] = useState(direct ? 0 : 999);

  useEffect(() => { setMinute(direct ? 0 : 999); }, [id, direct]);
  useSuiviDirect(id, direct, !!m?.joue && minute <= finale);
  // en ligne : les autres voient où on en est
  useEffect(() => {
    declarerActivite(!direct ? 'revoit un match' : minute <= finale ? `match · ${Math.min(minute, 120)}′` : 'match fini');
  }, [direct, minute]);

  if (!m) return <Vide>Match introuvable (les matchs des saisons passées ne sont pas conservés).</Vide>;
  const dom = e.clubs[m.dom], ext = e.clubs[m.ext];
  const enCours = m.joue && minute <= finale;
  const visibles = m.evenements.filter((ev) => instantEvenement(ev) <= minute);
  const buts = (club: string) => visibles.filter((ev) => ev.type === 'but' && ev.club === club).length;
  const score = m.joue ? (enCours ? [buts(m.dom), buts(m.ext)] : m.score!) : null;
  const monClub = e.managers[MOI].club;

  // En direct : le match en 2D occupe l'écran ; le récapitulatif vient après.
  if (enCours) {
    return (
      <Match2D etat={e} m={m} monClub={monClub} modifiable={matchModifiable() === m.id}
        titre={`${nomCompetition(e, m.comp)} · ${m.tour} · ${m.neutre ? 'Terrain neutre' : dom.stade.nom}`}
        onMinute={setMinute} onPasser={() => setMinute(999)}
        onIntervenir={(iv) => { if (monClub) intervenir({ ...iv, club: monClub }); }} />
    );
  }

  return (
    <div class="pile">
      <section class="carte tableau-score">
        <p class="muet">{nomCompetition(e, m.comp)} · {m.tour} · {formaterDate(m.jour, true)}</p>
        <div class="affiche">
          <a class="equipe" href={lien(`club/${dom.id}`)}><Ecusson club={dom} taille={56} /><strong>{dom.nom}</strong><Division etat={e} comp={m.comp} club={dom.id} /></a>
          <div class="score-central">
            {score ? <span class="score-gros">{score[0]} - {score[1]}</span> : <span class="score-gros muet">vs</span>}
            {enCours && <span class="minute">{Math.min(minute, finale > 90 ? 120 : 90)}'</span>}
            {!enCours && m.prolongation && !m.tab && <small>après prolongation</small>}
            {!enCours && m.tab && <small>{m.tab[0]} - {m.tab[1]} aux tirs au but</small>}
          </div>
          <a class="equipe" href={lien(`club/${ext.id}`)}><Ecusson club={ext} taille={56} /><strong>{ext.nom}</strong><Division etat={e} comp={m.comp} club={ext.id} /></a>
        </div>
        <p class="muet">{m.neutre ? 'Terrain neutre' : dom.stade.nom}</p>
        {!m.joue && <Pronostic etat={e} m={m} />}
      </section>

      {!m.joue && <ActionMatchAVenir etat={e} m={m} monClub={monClub} />}

      {m.joue && (
        <div class="grille-2">
          <Carte titre="Faits du match">
            <Chronologie etat={e} m={m} evts={visibles} />
          </Carte>
          {!enCours && (
            <Carte titre="Statistiques">
              <Stats etat={e} m={m} />
            </Carte>
          )}
        </div>
      )}

      {m.joue && !enCours && (m.consignes?.length ?? 0) > 0 && (
        <Carte titre="Choix des entraîneurs">
          <Consignes etat={e} m={m} />
        </Carte>
      )}

      {m.joue && !enCours && m.compos && (
        <div class="grille-2">
          {(['dom', 'ext'] as const).map((cote) => (
            <Carte key={cote} titre={<><Ecusson club={e.clubs[m[cote]]} taille={18} /> {e.clubs[m[cote]].nom}</>}>
              <Compo etat={e} m={m} cote={cote} />
            </Carte>
          ))}
        </div>
      )}

      {direct && !enCours && <ResultatFinale etat={e} m={m} />}

      {direct && !enCours && (
        <div class="barre-action">
          <span />
          <button onClick={() => aller('tableau')}>{m.dom === monClub || m.ext === monClub ? 'Retour au bureau' : 'Continuer'}</button>
        </div>
      )}
    </div>
  );
}

function Pronostic({ etat, m }: { etat: EtatJeu; m: Match }) {
  const [v, n, d] = coteAvantMatch(etat, m);
  return (
    <div class="cotes">
      <span>1 <strong>{pourcent(v)}</strong></span><span>N <strong>{pourcent(n)}</strong></span><span>2 <strong>{pourcent(d)}</strong></span>
    </div>
  );
}

const ICONES: Partial<Record<EvenementMatch['type'], LucideIcon>> = { but: CircleDot, blessure: Ambulance, remplacement: RefreshCw, poteau: Goal };

function Chronologie({ etat, m, evts }: { etat: EtatJeu; m: Match; evts: EvenementMatch[] }) {
  const [revoir, setRevoir] = useState<EvenementMatch | null>(null);
  const nom = (id?: string) => (id ? etat.joueurs[id]?.nom ?? '?' : '');
  const affiches = evts.filter((ev) => ev.type in ICONES || ev.type === 'jaune' || ev.type === 'rouge' || (ev.type === 'penalty' && !ev.reussi)).sort((a, b) => instantEvenement(a) - instantEvenement(b));
  const tab = evts.filter((ev) => ev.type === 'tab');
  if (!affiches.length && !tab.length) return <p class="muet">Rien à signaler pour l'instant.</p>;
  return (
    <>
      <ul class="chronologie">
        {affiches.map((ev, i) => (
          <li key={i} class={ev.club === m.dom ? 'gauche' : 'droite'}>
            <span class="min">{libelleMinute(ev)}</span>
            <span>{ev.type === 'jaune' || ev.type === 'rouge' ? <i class={`carton ${ev.type}`} /> : ev.type === 'penalty' ? <CircleX size={16} class="ic rouge" /> : (() => { const I = ICONES[ev.type]!; return <I size={16} class="ic" />; })()} {ev.type === 'remplacement'
              ? <>{nom(ev.joueur)} <small class="muet">remplace {nom(ev.remplace)}</small></>
              : ev.type === 'but' ? <><strong>{nom(ev.joueur)}</strong>{ev.penalty ? <small class="muet"> (penalty)</small> : ev.passeur && <small class="muet"> (passe de {nom(ev.passeur)})</small>}</>
                : ev.type === 'poteau' ? <>Poteau pour {nom(ev.joueur)}</>
                  : ev.type === 'jaune' ? <>Carton jaune pour {nom(ev.joueur)}</>
                    : ev.type === 'rouge' ? <>{nom(ev.joueur)} est expulsé{ev.secondeJaune ? <small class="muet"> (deuxième jaune)</small> : ''}</>
                      : ev.type === 'penalty' ? <>Penalty raté par {nom(ev.joueur)}</>
                        : <>{nom(ev.joueur)} se blesse{ev.libelle && <small class="muet"> ({decrireBlessure(ev.libelle)})</small>}</>}</span>
            {ev.type === 'but' && m.joue && <button class="petit secondaire btn-revoir" onClick={() => setRevoir(ev)} aria-label={`Revoir le but de ${nom(ev.joueur)}`}><Clapperboard size={14} /> Revoir</button>}
          </li>
        ))}
      </ul>
      {revoir && <Relecture etat={etat} m={m} ev={revoir} fermer={() => setRevoir(null)} />}
      {tab.length > 0 && (
        <>
          <h4>Tirs au but</h4>
          <ul class="chronologie">
            {tab.map((ev, i) => <li key={i} class={ev.club === m.dom ? 'gauche' : 'droite'}><span>{ev.reussi ? <CircleCheck size={16} class="ic vert" /> : <CircleX size={16} class="ic rouge" />} {nom(ev.joueur)}</span></li>)}
          </ul>
        </>
      )}
    </>
  );
}

/**
 * Statistiques du match : comptées sur les actions jouées dans le match en 2D (le même que celui qu'on regarde),
 * qui met en scène les buts, occasions, cartons et penalties du moteur. Sans compositions (vieux matchs) : moteur seul.
 */
function Stats({ etat, m }: { etat: EtatJeu; m: Match }) {
  const compte = (club: string, types: EvenementMatch['type'][]) => m.evenements.filter((ev) => ev.club === club && types.includes(ev.type)).length;
  const lignes: [string, number | string, number | string][] = [];
  const st = useMemo(() => (m.compos?.dom.length && m.compos.ext.length ? statsEquipes(scenarioDe(etat, m)) : null), [m.id, m.evenements]);
  if (st) {
    lignes.push(['Possession', `${st.possession[0]} %`, `${st.possession[1]} %`]);
    lignes.push(['Tirs', ...st.tirs], ['Tirs cadrés', ...st.cadres]);
    if (st.poteaux[0] + st.poteaux[1]) lignes.push(['Poteaux', ...st.poteaux]);
    lignes.push(['Corners', ...st.corners], ['Fautes', ...st.fautes], ['Hors-jeu', ...st.horsJeu]);
    lignes.push(['Cartons jaunes', ...st.jaunes], ['Cartons rouges', ...st.rouges]);
    if (st.penalties[0] + st.penalties[1]) lignes.push(['Penalties obtenus', ...st.penalties]);
  } else {
    lignes.push(['Occasions', compte(m.dom, ['but', 'occasion', 'arret', 'poteau']), compte(m.ext, ['but', 'occasion', 'arret', 'poteau'])]);
    lignes.push(['Occasions cadrées', compte(m.dom, ['but', 'arret']), compte(m.ext, ['but', 'arret'])]);
    lignes.push(['Poteaux', compte(m.dom, ['poteau']), compte(m.ext, ['poteau'])]);
    if (m.evenements.some((ev) => ev.type === 'jaune' || ev.type === 'rouge' || ev.type === 'penalty')) {
      lignes.push(['Cartons jaunes', compte(m.dom, ['jaune']), compte(m.ext, ['jaune'])]);
      lignes.push(['Cartons rouges', compte(m.dom, ['rouge']), compte(m.ext, ['rouge'])]);
      lignes.push(['Penalties obtenus', compte(m.dom, ['penalty']), compte(m.ext, ['penalty'])]);
    }
  }
  if (m.cotes) lignes.push(['Chances avant match (%)', Math.round(m.cotes[0] * 100), Math.round(m.cotes[2] * 100)]);
  return (
    <table class="table stats">
      <tbody>
        {lignes.map(([l, a, b]) => (
          <tr key={l}><td class="num">{a}</td><td class="centre muet">{l}</td><td>{b}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

function Compo({ etat, m, cote }: { etat: EtatJeu; m: Match; cote: 'dom' | 'ext' }) {
  const club = m[cote];
  const entres = m.evenements.filter((ev) => ev.type === 'remplacement' && ev.club === club).map((ev) => ev.joueur!);
  // La compo enregistrée peut déjà contenir les entrants : on ne garde ici que les titulaires.
  const ids = m.compos![cote].filter((id) => !entres.includes(id)).slice(0, 11);
  const butsDe = (id: string) => m.evenements.filter((ev) => ev.type === 'but' && ev.joueur === id).length;
  const notes = m.notes ?? {};
  const meilleur = Object.entries(notes).sort((a, b) => b[1] - a[1])[0]?.[0];
  return (
    <ul class="compo-match">
      {[...ids, ...entres].map((id, i) => {
        const j = etat.joueurs[id];
        return (
          <li key={id} class={i >= ids.length ? 'entre' : ''}>
            <a href={lien(`joueur/${id}`)}>{j?.nom ?? '?'}</a>
            {i >= ids.length && <small class="muet"> (entré)</small>}
            {' '}{Array.from({ length: butsDe(id) }, (_, k) => <CircleDot key={k} size={14} class="ic" />)}{id === meilleur ? <> <Star size={14} class="ic" fill="currentColor" /></> : null}
            {notes[id] !== undefined && <NoteMatch n={notes[id]} />}
          </li>
        );
      })}
    </ul>
  );
}

/** Plan d'avant-match et décisions des entraîneurs (clubs IA), dans l'ordre du match. */
function Consignes({ etat, m }: { etat: EtatJeu; m: Match }) {
  return (
    <ul class="chronologie consignes">
      {m.consignes!.map((c, i) => {
        const club = etat.clubs[c.club];
        return (
          <li key={i}>
            <span class="min">{c.minute === 0 ? 'Avant' : `${c.minute}'`}</span>
            <span>{club && <Ecusson club={club} taille={16} />} <strong>{club?.court ?? c.club}</strong> <span class="muet">·</span> {c.texte}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Match à venir de notre club : un bouton qui dit exactement ce qu'il fait.
 * Le jour J il lance le match ; avant, il avance jusqu'au matin du match (écran d'avant-match).
 */
function ActionMatchAVenir({ etat: e, m, monClub }: { etat: EtatJeu; m: Match; monClub: string | null }) {
  const { occupe } = useJeu();
  if (!monClub || (m.dom !== monClub && m.ext !== monClub) || matchEnDirect()) return null;
  const prochain = prochainMatch(e, monClub);
  if (prochain?.id !== m.id) {
    return <p class="muet action-a-venir">Ce match se jouera après {prochain ? <a href={lien(`match/${prochain.id}`)}>ton prochain match</a> : 'les matchs précédents'}.</p>;
  }
  const dans = m.jour - e.jour;
  return (
    <div class="barre-action action-a-venir">
      {dans <= 0 ? (
        <>
          <a href={lien('avant-match')}>Voir l'avant-match</a>
          <button class="jaune" disabled={occupe} onClick={() => lancerContinuer('avant-match', undefined, true)}>Lancer le match</button>
        </>
      ) : (
        <>
          <small class="muet">Le jeu s'arrête plus tôt si une décision t'attend.</small>
          <button class="jaune" disabled={occupe} onClick={() => lancerContinuer('match', dans)}>
            {occupe ? 'Simulation…' : `Avancer jusqu'au jour du match · ${dans} j`}
          </button>
        </>
      )}
    </div>
  );
}
