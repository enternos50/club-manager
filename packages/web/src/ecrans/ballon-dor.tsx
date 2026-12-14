/**
 * Soirée du Ballon d'Or : distincte de la cérémonie de fin de saison du club. Présentation des nommés, classement
 * du 10e au 4e, puis la 3e place, la 2e et le vainqueur dévoilés un à un, et enfin le palmarès.
 * L'étape atteinte est enregistrée par manager ; on peut passer, fermer et reprendre.
 */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ChevronLeft, ChevronRight, Eye, Play, SkipForward, X } from 'lucide-preact';
import {
  enIntersaison, libelleSaison, palmaresBallonDor, placesBallonDor,
  type ArchiveSaison, type EtatJeu, type NomineBallonDor,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { lancerContinuer } from '../ui/continuer';
import { aller, lien } from '../ui/routeur';
import { Ecusson, Vide } from '../ui/commun';
import { Buste } from '../ui/buste';
import { Trophee } from '../ui/trophees';
import { Confettis } from '../ui/confettis';
import './ballon-dor.css';

const ETAPES = ['Ouverture', 'Les nommés', 'Du 10e au 4e', 'La 3e place', 'La 2e place', 'Le vainqueur', 'Palmarès'] as const;
const FIN = ETAPES.length - 1;
const POSTES = { G: 'Gardien', D: 'Défenseur', M: 'Milieu', A: 'Attaquant' } as const;
const OR = ['#fff3bd', '#f2c33c', '#c8901a', '#ffffff'];
/** place dévoilée à chaque étape à suspense */
const PLACE: Record<number, number> = { 3: 3, 4: 2, 5: 1 };

export function EcranBallonDor({ saison }: { saison?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const decernes = (e.archives ?? []).filter((a) => a.ballonDor?.nomines.length);
  // sans précision : la saison qui vient de finir pendant l'intersaison, sinon le dernier Ballon d'Or décerné
  const archive = saison ? decernes.find((a) => a.saison === Number(saison))
    : (enIntersaison(e) ? decernes.find((a) => a.saison === e.saison) : undefined) ?? decernes.at(-1);
  if (!archive || (!saison && enIntersaison(e) && archive.saison !== e.saison)) {
    return (
      <div class="bd-vide">
        <Trophee comp="BDOR" taille={90} />
        <Vide>{enIntersaison(e)
          ? "Pas de Ballon d'Or cette saison : la partie ne conserve pas assez de matchs pour un classement juste."
          : "Aucun Ballon d'Or décerné pour le moment : la première soirée a lieu à la fin de la saison."}</Vide>
        {decernes.length > 0 && <a href={lien(`ballon-dor/${decernes.at(-1)!.saison}`)}>Revoir le Ballon d'Or {libelleSaison(decernes.at(-1)!.saison)}</a>}
        <a href={lien('tableau')}>Revenir au bureau</a>
      </div>
    );
  }
  return <Soiree key={archive.saison} etat={e} archive={archive} />;
}

function Soiree({ etat: e, archive }: { etat: EtatJeu; archive: ArchiveSaison }) {
  const { occupe } = useJeu();
  const nomines = archive.ballonDor!.nomines;
  const vu = archive.ballonDorVu?.[MOI];
  const [page, setPage] = useState(() => (vu?.finie ? FIN : Math.min(vu?.page ?? 0, FIN)));
  // places déjà dévoilées pendant cette visite (on ne redemande pas en revenant en arrière)
  const [devoiles, setDevoiles] = useState<number[]>(() => (vu?.finie ? [3, 4, 5] : [3, 4, 5].filter((p) => p < (vu?.page ?? 0))));
  const cache = page in PLACE && !devoiles.includes(page);

  const allerA = (p: number) => {
    const q = Math.max(0, Math.min(FIN, p));
    setPage(q);
    commande({ type: 'ceremonie', soiree: 'ballon', saison: archive.saison, page: q, finie: q === FIN }, true);
  };
  const devoiler = () => setDevoiles((d) => [...d, page]);
  const suite = () => (cache ? devoiler() : allerA(page + 1));
  useEffect(() => { allerA(page); }, []);
  useEffect(() => {
    const touche = (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowRight') suite();
      else if (ev.key === 'ArrowLeft') allerA(page - 1);
      else if (ev.key === 'Escape') aller('tableau');
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [page, cache]);

  const nom = (id: string) => archive.clubs[id]?.court ?? '';
  const actuelle = enIntersaison(e) && archive.saison === e.saison;

  let contenu: ComponentChildren;
  if (page === 0) {
    contenu = (
      <div class="bd-ouverture">
        <small>Soirée de gala · saison {libelleSaison(archive.saison)}</small>
        <h1>Le Ballon d'Or</h1>
        <div class="bd-trophee"><Trophee comp="BDOR" taille={170} titre="Trophée du Ballon d'Or" /></div>
        <p>Dix joueurs ont marqué la saison. Un seul repartira avec le trophée.</p>
      </div>
    );
  } else if (page === 1) {
    contenu = (
      <>
        <Titre sur="Par ordre alphabétique">Les nommés</Titre>
        <div class="bd-nommes">
          {[...nomines].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map((n, i) => (
            <div class={`bd-carte ${mien(archive, n) ? 'moi' : ''}`} key={n.joueur} style={{ animationDelay: `${i * 0.08}s` }}>
              <Portrait etat={e} archive={archive} n={n} taille={74} />
              <strong>{n.nom}</strong>
              <span><Ecusson club={archive.clubs[n.club]} taille={14} /> {nom(n.club)}</span>
              <small>{POSTES[n.ligne]} · {n.age} ans</small>
            </div>
          ))}
        </div>
      </>
    );
  } else if (page === 2) {
    contenu = (
      <>
        <Titre sur="Le classement">Du 10e au 4e</Titre>
        <ol class="bd-liste">
          {nomines.slice(3).map((n, i) => ({ n, rang: i + 4 })).reverse().map(({ n, rang }, i) => (
            <Ligne key={n.joueur} archive={archive} n={n} rang={rang} delai={i * 0.22} />
          ))}
        </ol>
      </>
    );
  } else if (page in PLACE) {
    const rang = PLACE[page];
    const n = nomines[rang - 1];
    const titre = rang === 1 ? "Et le Ballon d'Or est attribué à…" : rang === 2 ? 'La deuxième place revient à…' : 'À la troisième place…';
    contenu = (
      <div class={`bd-reveal bd-r${rang}`}>
        <Titre sur={`${rang === 1 ? '1er' : `${rang}e`} · saison ${libelleSaison(archive.saison)}`}>{titre}</Titre>
        {cache ? (
          <button class="bd-enveloppe" onClick={devoiler} aria-label="Ouvrir l'enveloppe">
            <span>?</span><small>Ouvrir l'enveloppe</small>
          </button>
        ) : (
          <div class={`bd-laureat ${mien(archive, n) ? 'moi' : ''}`} aria-live="polite">
            <div class="bd-scene">
              <Portrait etat={e} archive={archive} n={n} taille={rang === 1 ? 150 : 118} />
              {rang === 1 && <div class="bd-trophee"><Trophee comp="BDOR" taille={116} titre="Trophée du Ballon d'Or" /></div>}
            </div>
            <h2>{n.nom}</h2>
            <p><Ecusson club={archive.clubs[n.club]} taille={20} /> {archive.clubs[n.club]?.nom} · {POSTES[n.ligne]} · {n.age} ans</p>
            <Chiffres n={n} />
            <Titres archive={archive} n={n} />
            {mien(archive, n) && <p class="bd-mien">Un joueur de ton club !</p>}
          </div>
        )}
      </div>
    );
  } else {
    contenu = <Palmares etat={e} archive={archive} />;
  }

  return (
    <div class="bd" role="dialog" aria-modal="true" aria-label={`Ballon d'Or ${libelleSaison(archive.saison)}`}>
      <div class="bd-projecteurs" aria-hidden="true" />
      {page === 5 && !cache && <Confettis couleurs={OR} nombre={80} />}
      <header class="bd-haut">
        <div><strong>Ballon d'Or {libelleSaison(archive.saison)}</strong><small>{ETAPES[page]}</small></div>
        {page < FIN && <button class="bd-passer" onClick={() => { setDevoiles([3, 4, 5]); allerA(FIN); }}>Passer <SkipForward size={16} class="ic" /></button>}
        <button class="icone bd-fermer" title="Revenir au bureau (la soirée reprendra ici)" aria-label="Fermer" onClick={() => aller('tableau')}><X size={22} /></button>
      </header>

      <main class="bd-page" key={`${page}-${cache}`}>{contenu}</main>

      <footer class="bd-pied">
        <button class="secondaire" aria-label="Précédent" disabled={page === 0} onClick={() => allerA(page - 1)}><ChevronLeft size={18} class="ic" /> <span class="bd-prec">Précédent</span></button>
        <div class="bd-points" aria-label={`Étape ${page + 1} sur ${ETAPES.length}`}>
          {ETAPES.map((etape, i) => <i key={etape} class={i === page ? 'actif' : i < page ? 'vu' : ''} />)}
        </div>
        {page < FIN
          ? <button class="bd-suivant" onClick={suite}>{page === 0 ? 'Commencer' : cache ? <><Eye size={16} class="ic" /> Révéler</> : <>Suivant <ChevronRight size={18} class="ic" /></>}</button>
          : actuelle
            ? <button class="bd-suivant" disabled={occupe} onClick={() => lancerContinuer('ballon-dor')}><Play size={16} class="ic" fill="currentColor" /> Saison suivante</button>
            : <button class="bd-suivant" onClick={() => aller('tableau')}>Au bureau</button>}
      </footer>
    </div>
  );
}

// ───────────────────────── Morceaux ─────────────────────────

/** Joueur du club géré (ou que j'ai géré) cette saison-là. */
function mien(a: ArchiveSaison, n: NomineBallonDor): boolean {
  return Object.values(a.humains).some((h) => h.manager === MOI && h.club === n.club);
}

function Titre({ sur, children }: { sur: string; children: ComponentChildren }) {
  return <div class="bd-titre"><small>{sur}</small><h1>{children}</h1></div>;
}

/** Buste du joueur aux couleurs du club qu'il portait ; écusson s'il a quitté la partie depuis. */
function Portrait({ etat, archive, n, taille }: { etat: EtatJeu; archive: ArchiveSaison; n: NomineBallonDor; taille: number }) {
  const j = etat.joueurs[n.joueur];
  const club = archive.clubs[n.club];
  return (
    <span class="bd-portrait">
      {j ? <Buste joueur={j} couleurs={club?.couleurs ?? ['#666666', '#333333']} taille={taille} /> : <Ecusson club={club} taille={taille * 0.7} />}
    </span>
  );
}

function Chiffres({ n }: { n: NomineBallonDor }) {
  const cases: [string | number, string][] = [[n.matchs, 'matchs'], [n.note.toFixed(2), 'note moy.']];
  if (n.ligne === 'G') cases.push([n.sansButEncaisse, 'sans but encaissé']);
  else {
    cases.push([n.buts, n.buts > 1 ? 'buts' : 'but'], [n.passes, 'passes déc.']);
    if (n.ligne === 'D') cases.push([n.sansButEncaisse, 'sans but encaissé']);
  }
  return <div class="bd-chiffres">{cases.map(([v, l]) => <div key={l}><strong>{v}</strong><span>{l}</span></div>)}</div>;
}

function nomComp(a: ArchiveSaison, comp: string): string {
  return a.championnats.find((c) => c.comp === comp)?.nom ?? a.coupes.find((c) => c.comp === comp)?.nom ?? comp;
}

function Titres({ archive, n }: { archive: ArchiveSaison; n: NomineBallonDor }) {
  if (!n.titres.length) return null;
  return (
    <div class="bd-titres">
      {n.titres.map((c) => <span key={c}><Trophee comp={c} taille={22} /> {nomComp(archive, c)}</span>)}
    </div>
  );
}

function Ligne({ archive, n, rang, delai }: { archive: ArchiveSaison; n: NomineBallonDor; rang: number; delai?: number }) {
  return (
    <li class={mien(archive, n) ? 'moi' : ''} style={delai !== undefined ? { animationDelay: `${delai}s` } : undefined}>
      <b>{rang}</b>
      <Ecusson club={archive.clubs[n.club]} taille={22} />
      <span class="bd-qui"><strong>{n.nom}</strong><small>{archive.clubs[n.club]?.court} · {POSTES[n.ligne]}</small></span>
      <span class="bd-stats">{n.ligne === 'G' ? `${n.sansButEncaisse} sans but` : `${n.buts} b · ${n.passes} p`} · {n.note.toFixed(2)}</span>
    </li>
  );
}

function Palmares({ etat, archive }: { etat: EtatJeu; archive: ArchiveSaison }) {
  const nomines = archive.ballonDor!.nomines;
  const palmares = palmaresBallonDor(etat);
  return (
    <>
      <Titre sur={`Classement ${libelleSaison(archive.saison)}`}>{nomines[0].nom}</Titre>
      <ol class="bd-liste sans-anim">
        {nomines.map((n, i) => <Ligne key={n.joueur} archive={archive} n={n} rang={i + 1} />)}
      </ol>
      <section class="bd-palmares">
        <h3>Palmarès du Ballon d'Or</h3>
        <ul>
          {palmares.map(({ saison, vainqueur }) => {
            const a = etat.archives!.find((x) => x.saison === saison)!;
            const total = placesBallonDor(etat, vainqueur.joueur).filter((p) => p.rang === 1).length;
            return (
              <li key={saison}>
                <b>{libelleSaison(saison)}</b>
                <span class="bd-qui">
                  {etat.joueurs[vainqueur.joueur] ? <a href={lien(`joueur/${vainqueur.joueur}`)}>{vainqueur.nom}</a> : <strong>{vainqueur.nom}</strong>}
                  <small>{a.clubs[vainqueur.club]?.court}{total > 1 ? ` · ${total} Ballons d'Or` : ''}</small>
                </span>
                {saison !== archive.saison && <a class="bd-revoir" href={lien(`ballon-dor/${saison}`)}>Revoir</a>}
              </li>
            );
          })}
        </ul>
      </section>
      <p class="bd-note">Classement établi sur tous les matchs officiels : notes, buts, passes, matchs sans encaisser (gardiens et défenseurs), titres, niveau des compétitions. Trois nommés au plus par club.</p>
    </>
  );
}
