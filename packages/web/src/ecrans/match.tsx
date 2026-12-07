import { useEffect, useState } from 'preact/hooks';
import { coteAvantMatch, formaterDate, type EtatJeu, type EvenementMatch, type Match } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Ecusson, NoteMatch, nomCompetition, Vide } from '../ui/commun';
import { pourcent } from '../ui/aides';
import { aller, lien } from '../ui/routeur';

const DUREE_DIRECT = 14_000; // ms pour un match de 90 minutes

export function EcranMatch({ id, direct }: { id: string; direct: boolean }) {
  const { etat } = useJeu();
  const e = etat!;
  const m = e.matchs[id];
  const finale = m ? (m.tab ? 125 : m.prolongation ? 120 : 90) : 90;
  const [minute, setMinute] = useState(direct ? 0 : 999);

  useEffect(() => {
    if (!direct || !m?.joue) return;
    setMinute(0);
    const debut = performance.now();
    let anim = 0;
    const pas = () => {
      const mn = Math.floor(((performance.now() - debut) / DUREE_DIRECT) * 90);
      setMinute(mn);
      if (mn <= finale) anim = requestAnimationFrame(pas);
    };
    anim = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(anim);
  }, [id, direct]);

  if (!m) return <Vide>Match introuvable (les matchs des saisons passées ne sont pas conservés).</Vide>;
  const dom = e.clubs[m.dom], ext = e.clubs[m.ext];
  const enCours = m.joue && minute <= finale;
  const visibles = m.evenements.filter((ev) => ev.minute <= minute);
  const buts = (club: string) => visibles.filter((ev) => ev.type === 'but' && ev.club === club).length;
  const score = m.joue ? (enCours ? [buts(m.dom), buts(m.ext)] : m.score!) : null;
  const monClub = e.managers[MOI].club;

  return (
    <div class="pile">
      <section class="carte tableau-score">
        <p class="muet">{nomCompetition(e, m.comp)} · {m.tour} · {formaterDate(m.jour, true)}</p>
        <div class="affiche">
          <a class="equipe" href={lien(`club/${dom.id}`)}><Ecusson club={dom} taille={56} /><strong>{dom.nom}</strong></a>
          <div class="score-central">
            {score ? <span class="score-gros">{score[0]} - {score[1]}</span> : <span class="score-gros muet">vs</span>}
            {enCours && <span class="minute">{Math.min(minute, finale > 90 ? 120 : 90)}'</span>}
            {!enCours && m.prolongation && !m.tab && <small>après prolongation</small>}
            {!enCours && m.tab && <small>{m.tab[0]} - {m.tab[1]} aux tirs au but</small>}
          </div>
          <a class="equipe" href={lien(`club/${ext.id}`)}><Ecusson club={ext} taille={56} /><strong>{ext.nom}</strong></a>
        </div>
        <p class="muet">{m.neutre ? 'Terrain neutre' : dom.stade.nom}</p>
        {enCours && <button class="secondaire" onClick={() => setMinute(999)}>Passer ⏩</button>}
        {!m.joue && <Pronostic etat={e} m={m} />}
      </section>

      {m.joue && (
        <div class="grille-2">
          <Carte titre="Faits du match">
            <Chronologie etat={e} m={m} evts={visibles} />
          </Carte>
          {!enCours && (
            <Carte titre="Statistiques">
              <Stats m={m} />
            </Carte>
          )}
        </div>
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

const ICONES: Partial<Record<EvenementMatch['type'], string>> = { but: '⚽', blessure: '🚑', remplacement: '🔄', poteau: '🥅' };

function Chronologie({ etat, m, evts }: { etat: EtatJeu; m: Match; evts: EvenementMatch[] }) {
  const nom = (id?: string) => (id ? etat.joueurs[id]?.nom ?? '?' : '');
  const affiches = evts.filter((ev) => ev.type in ICONES).sort((a, b) => a.minute - b.minute);
  const tab = evts.filter((ev) => ev.type === 'tab');
  if (!affiches.length && !tab.length) return <p class="muet">Rien à signaler pour l'instant.</p>;
  return (
    <>
      <ul class="chronologie">
        {affiches.map((ev, i) => (
          <li key={i} class={ev.club === m.dom ? 'gauche' : 'droite'}>
            <span class="min">{ev.minute}'</span>
            <span>{ICONES[ev.type]} {ev.type === 'remplacement'
              ? <>{nom(ev.joueur)} <small class="muet">remplace {nom(ev.remplace)}</small></>
              : ev.type === 'but' ? <><strong>{nom(ev.joueur)}</strong>{ev.passeur && <small class="muet"> (passe de {nom(ev.passeur)})</small>}</>
                : ev.type === 'poteau' ? <>Poteau pour {nom(ev.joueur)}</>
                  : <>{nom(ev.joueur)} se blesse</>}</span>
          </li>
        ))}
      </ul>
      {tab.length > 0 && (
        <>
          <h4>Tirs au but</h4>
          <ul class="chronologie">
            {tab.map((ev, i) => <li key={i} class={ev.club === m.dom ? 'gauche' : 'droite'}><span>{ev.reussi ? '✅' : '❌'} {nom(ev.joueur)}</span></li>)}
          </ul>
        </>
      )}
    </>
  );
}

function Stats({ m }: { m: Match }) {
  const compte = (club: string, types: EvenementMatch['type'][]) => m.evenements.filter((ev) => ev.club === club && types.includes(ev.type)).length;
  const lignes: [string, number, number][] = [
    ['Tirs', compte(m.dom, ['but', 'occasion', 'arret', 'poteau']), compte(m.ext, ['but', 'occasion', 'arret', 'poteau'])],
    ['Tirs cadrés', compte(m.dom, ['but', 'arret']), compte(m.ext, ['but', 'arret'])],
    ['Poteaux', compte(m.dom, ['poteau']), compte(m.ext, ['poteau'])],
  ];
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
  const ids = m.compos![cote];
  const club = m[cote];
  const entres = m.evenements.filter((ev) => ev.type === 'remplacement' && ev.club === club).map((ev) => ev.joueur!);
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
            {' '}{'⚽'.repeat(butsDe(id))}{id === meilleur ? ' ⭐' : ''}
            {notes[id] !== undefined && <NoteMatch n={notes[id]} />}
          </li>
        );
      })}
    </ul>
  );
}
