/** Fin de saison : cérémonie en plusieurs pages (ceremonie.tsx), ou à défaut séquence plein écran (classement, résumé, trophées, académie) avant de passer à la saison suivante. */
import { ArrowDown, ArrowUp, CircleCheck, CircleX, Globe, GraduationCap, Medal, Play, Trophy } from 'lucide-preact';
import { archiveDe, bilanFinSaison, enIntersaison, libelleSaison, type BilanFinSaison, type EtatJeu } from '@club-manager/engine';
import { Ceremonie } from './ceremonie';
import { useJeu, MOI } from '../jeu/session';
import { lancerContinuer } from '../ui/continuer';
import { aller, lien } from '../ui/routeur';
import { Carte, Ecusson, Vide } from '../ui/commun';
import { Trophee } from '../ui/trophees';
import './fin-saison.css';

const EUROPE = { LDC: 'Ligue des champions', LE: 'Ligue Europa', LC: 'Ligue Conférence' } as const;

function rangOrdinal(n: number): string {
  return n === 1 ? '1er' : `${n}e`;
}

export function EcranFinSaison() {
  const { etat, occupe } = useJeu();
  const e = etat!;
  // cérémonie en plusieurs pages, d'après l'archive de la saison (anciennes parties : bilan sur une page)
  const archive = enIntersaison(e) ? archiveDe(e, e.saison) : null;
  const h = archive ? Object.values(archive.humains).find((x) => x.manager === MOI) : undefined;
  if (archive && h) return <Ceremonie key={archive.saison} archive={archive} h={h} />;
  const bilan = enIntersaison(e) ? bilanFinSaison(e, MOI) : null;
  // sans cérémonie de club (manager sans club, club repris en route), le Ballon d'Or reste accessible
  const ballon = enIntersaison(e) && !!archiveDe(e, e.saison)?.ballonDor?.nomines.length;
  const lienBallon = ballon && <a class="fs-lien" href={lien('ballon-dor')}><Trophee comp="BDOR" taille={28} /> Soirée du Ballon d'Or</a>;
  if (!bilan) {
    return (
      <div class="fs-vide">
        <Vide>{enIntersaison(e) ? 'La saison est terminée : pas de bilan de club pour toi cette fois.' : "La saison n'est pas encore terminée : il n'y a pas de bilan à afficher."}</Vide>
        {lienBallon}
        <a class="fs-lien" href={lien('tableau')}>Revenir au bureau</a>
      </div>
    );
  }
  return (
    <div class="fs">
      <header class="fs-titre">
        <h1>SAISON TERMINÉE</h1>
        <p>{libelleSaison(bilan.saison)}</p>
      </header>
      <div class="fs-blocs">
        <Classement etat={e} b={bilan} />
        <Resume b={bilan} />
        <Trophees b={bilan} />
        <Academie b={bilan} />
      </div>
      <footer class="fs-pied">
        {lienBallon}
        <button class="jaune gros" disabled={occupe} onClick={() => lancerContinuer('fin-saison')}>
          <Play size={18} class="ic" fill="currentColor" /> Passer à la saison suivante
        </button>
        <a class="fs-lien" href={lien('tableau')} onClick={(ev) => { ev.preventDefault(); aller('tableau'); }}>Revenir au bureau</a>
      </footer>
    </div>
  );
}

function Classement({ etat, b }: { etat: EtatJeu; b: BilanFinSaison }) {
  const idx = b.classement.findIndex((l) => l.club === b.club);
  // sur téléphone : au moins 5 lignes autour du club (les autres sont masquées en CSS)
  const debut = Math.max(0, Math.min(idx - 2, b.classement.length - 5));
  return (
    <section class="fs-bloc fs-b1">
      {b.rang ? (
        <div class="fs-rang">
          <strong>{rangOrdinal(b.rang)}</strong>
          <span>de {b.nomComp}</span>
        </div>
      ) : <Vide>Pas de classement cette saison.</Vide>}
      {b.mouvement === 'montee' && <p class="fs-bandeau monte"><ArrowUp size={18} class="ic" /> Montée en {b.prochaineLigue} !</p>}
      {b.mouvement === 'descente' && <p class="fs-bandeau descend"><ArrowDown size={18} class="ic" /> Relégation en {b.prochaineLigue}</p>}
      {b.classement.length > 0 && (
        <div class="fs-table-wrap">
          <table class="fs-table">
            <thead><tr><th>#</th><th class="g">Club</th><th>J</th><th>V</th><th>N</th><th>D</th><th>Diff</th><th>Pts</th></tr></thead>
            <tbody>
              {b.classement.map((l, i) => (
                <tr key={l.club} class={`${l.club === b.club ? 'moi' : ''} ${i >= debut && i < debut + 5 ? '' : 'hors'}`}>
                  <td>{i + 1}</td>
                  <td class="g"><Ecusson club={etat.clubs[l.club]} taille={18} /> <span>{etat.clubs[l.club].court}</span></td>
                  <td>{l.j}</td><td>{l.g}</td><td>{l.n}</td><td>{l.p}</td>
                  <td>{l.bp - l.bc > 0 ? '+' : ''}{l.bp - l.bc}</td>
                  <td><strong>{l.pts}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Resume({ b }: { b: BilanFinSaison }) {
  const m = b.matchs;
  return (
    <section class="fs-bloc fs-b2">
      <Carte titre="Ma saison">
        <div class="fs-chiffres">
          <div><strong>{m.joues}</strong><span>matchs</span></div>
          <div><strong>{m.v} · {m.n} · {m.d}</strong><span>V · N · D</span></div>
          <div><strong>{m.bp} - {m.bc}</strong><span>buts pour / contre</span></div>
        </div>
        <ul class="fs-liste">
          <li>Meilleur buteur : {b.buteur ? <><strong>{b.buteur.nom}</strong> ({b.buteur.buts} but{b.buteur.buts > 1 ? 's' : ''})</> : <span class="muet">aucun</span>}</li>
          <li>Meilleure note : {b.meilleureNote ? <><strong>{b.meilleureNote.nom}</strong> ({b.meilleureNote.note.toFixed(1)})</> : <span class="muet">aucune</span>}</li>
        </ul>
        {b.objectif && (
          <p class={`fs-objectif ${b.atteint ? 'ok' : 'ko'}`}>
            {b.atteint ? <CircleCheck size={18} class="ic" /> : <CircleX size={18} class="ic" />}
            Objectif de la direction : {b.objectif} — <strong>{b.atteint ? 'atteint' : 'manqué'}</strong>
          </p>
        )}
      </Carte>
    </section>
  );
}

function Trophees({ b }: { b: BilanFinSaison }) {
  const rien = !b.trophees.length && !b.finalesPerdues.length && !b.europe;
  return (
    <section class="fs-bloc fs-b3">
      <Carte titre="Trophées et résultats importants">
        {rien && <Vide>Pas de trophée cette saison.</Vide>}
        <ul class="fs-liste fs-trophees">
          {b.trophees.map((t) => <li key={t.comp} class="or"><Trophy size={18} class="ic" /> <strong>{t.nom}</strong> : vainqueur</li>)}
          {b.finalesPerdues.map((t) => <li key={t.comp}><Medal size={18} class="ic" /> {t.nom} : finale perdue</li>)}
          {b.europe && <li><Globe size={18} class="ic" /> Qualifié pour la {EUROPE[b.europe]} la saison prochaine</li>}
        </ul>
      </Carte>
    </section>
  );
}

const ETIQUETTE = { 'reste': 'Reste à l\'académie', 'signe-pro': 'Signera pro', 'quitte': 'Quittera le club' } as const;

function Academie({ b }: { b: BilanFinSaison }) {
  const fin = b.jeunes.some((j) => j.finFormation);
  return (
    <section class="fs-bloc fs-b4">
      <Carte titre={<><GraduationCap size={18} class="ic" /> Académie</>}>
        {!b.jeunes.length ? <Vide>Aucun jeune au centre de formation.</Vide> : (
          <>
            <ul class="fs-jeunes">
              {b.jeunes.map((j) => (
                <li key={j.id}>
                  <div><strong>{j.nom}</strong> <span class="muet">{j.age} ans · {j.ligne}</span></div>
                  <span class={`fs-tag ${j.devenir}`}>{ETIQUETTE[j.devenir]}</span>
                  {j.finFormation && <p class="fs-note">Fin de formation : si tu ne décides rien d'ici la fin août, voici ce qui arrivera.</p>}
                </li>
              ))}
            </ul>
            {fin && <a class="fs-lien" href={lien('formation')}>Gérer l'académie</a>}
          </>
        )}
      </Carte>
    </section>
  );
}
