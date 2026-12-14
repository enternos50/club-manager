/**
 * Cérémonie de fin de saison : six pages plein écran aux couleurs du club, lues dans l'archive de la saison.
 * La page atteinte est enregistrée par manager (commande « ceremonie »), pour reprendre où l'on s'était arrêté.
 * À la première ouverture, un lever de rideau précède les pages ; la dernière mène à la soirée du Ballon d'Or.
 */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import {
  ArrowDown, ArrowLeftRight, ArrowUp, Award, ChevronLeft, ChevronRight, CircleCheck, CircleX, Globe, GraduationCap,
  Medal, Play, Shield, Sparkles, Star, Trophy, UserPlus, X,
} from 'lucide-preact';
import {
  bilanFinSaison, CHAMPIONNATS, libelleSaison, mercatoDeLaSaison,
  type ArchiveSaison, type ClubArchive, type EtatJeu, type MouvementArchive, type StatJoueurArchive,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { lancerContinuer } from '../ui/continuer';
import { aller } from '../ui/routeur';
import { Ecusson, montant } from '../ui/commun';
import { Trophee } from '../ui/trophees';
import { Confettis } from '../ui/confettis';
import './ceremonie.css';

const PAGES = ['Classement', 'Bilan', 'Récompenses', 'Onze type', 'Mon club', 'Mercato'] as const;
const EUROPE = { LDC: 'Ligue des champions', LE: 'Ligue Europa', LC: 'Ligue Conférence' } as const;
const rangOrdinal = (n: number) => (n === 1 ? '1er' : `${n}e`);

/** Clarté d'une couleur (0 sombre, 1 clair). */
function clarte(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

export function Ceremonie({ archive, h }: { archive: ArchiveSaison; h: ClubArchive }) {
  const { etat, occupe } = useJeu();
  const e = etat!;
  const derniere = PAGES.length - 1;
  const [page, setPage] = useState(() => Math.min(archive.ceremonie?.[MOI]?.page ?? 0, derniere));

  // lever de rideau : seulement tant que ce manager n'a pas ouvert la cérémonie
  const [rideau, setRideau] = useState(() => !archive.ceremonie?.[MOI]);
  // sens de la transition entre deux pages
  const [recule, setRecule] = useState(false);
  // soirée du Ballon d'Or à suivre, si le trophée a été décerné et pas encore vu
  const ballon = !!archive.ballonDor?.nomines.length && !archive.ballonDorVu?.[MOI]?.finie;

  const aller_ = (p: number) => {
    const q = Math.max(0, Math.min(derniere, p));
    if (q !== page) setRecule(q < page);
    setPage(q);
    commande({ type: 'ceremonie', saison: archive.saison, page: q, finie: q === derniere }, true);
  };
  // la page de départ compte aussi (cérémonie ouverte directement sur la dernière page)
  useEffect(() => { if (!rideau) aller_(page); }, []);
  const ouvrir = () => { setRideau(false); aller_(page); };
  useEffect(() => {
    const touche = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') aller('tableau');
      else if (rideau) { if (ev.key === 'ArrowRight') ouvrir(); }
      else if (ev.key === 'ArrowRight') aller_(page + 1);
      else if (ev.key === 'ArrowLeft') aller_(page - 1);
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [page, rideau]);

  const [c1, c2] = h.couleurs;
  const accent = clarte(c1) > 0.3 ? c1 : clarte(c2) > 0.3 ? c2 : '#ffffff';
  const style = { '--c1': c1, '--c2': c2, '--cm-accent': accent } as Record<string, string>;

  let contenu: ComponentChildren;
  if (page === 0) contenu = <PageClassement a={archive} h={h} />;
  else if (page === 1) contenu = <PageBilan h={h} />;
  else if (page === 2) contenu = <PageRecompenses a={archive} h={h} />;
  else if (page === 3) contenu = <PageOnze a={archive} h={h} />;
  else if (page === 4) contenu = <PageClub a={archive} h={h} />;
  else contenu = <PageMercato etat={e} a={archive} h={h} />;

  const champion = h.rang === 1;

  if (rideau) {
    return (
      <div class="cm" style={style} role="dialog" aria-modal="true" aria-label={`Cérémonie de fin de saison ${libelleSaison(archive.saison)}`}>
        <div class="cm-bandes" aria-hidden="true" />
        <div class="cm-rideau">
          <Ecusson club={h} taille={120} />
          <small>Saison {libelleSaison(archive.saison)}</small>
          <h1>Cérémonie de fin de saison</h1>
          <p>{h.nom} · {h.matchs.joues} matchs, l'heure des comptes et des récompenses.</p>
          <button class="cm-suivant gros" onClick={ouvrir}><Play size={16} class="ic" fill="currentColor" /> Ouvrir la cérémonie</button>
          <button class="lien cm-lien" onClick={() => aller('tableau')}>Plus tard</button>
        </div>
      </div>
    );
  }

  return (
    <div class="cm" style={style} role="dialog" aria-modal="true" aria-label={`Cérémonie de fin de saison ${libelleSaison(archive.saison)}`}>
      <div class="cm-bandes" aria-hidden="true" />
      {champion && page === 0 && <Confettis couleurs={[c1, c2, '#f2c94c', '#ffffff']} />}
      <header class="cm-haut">
        <Ecusson club={h} taille={34} />
        <div>
          <strong>{h.nom}</strong>
          <small>Saison {libelleSaison(archive.saison)} · {page + 1}/{PAGES.length} · {PAGES[page]}</small>
        </div>
        <button class="icone cm-fermer" title="Revenir au bureau (la cérémonie reprendra ici)" onClick={() => aller('tableau')}><X size={22} /></button>
      </header>

      <main class={`cm-page ${recule ? 'recule' : ''}`} key={page}>
        {contenu}
        {page === derniere && ballon && (
          <div class="cm-ballon">
            <Trophee comp="BDOR" taille={54} />
            <div>
              <strong>La soirée du Ballon d'Or t'attend</strong>
              <button class="lien cm-lien" disabled={occupe} onClick={() => lancerContinuer('fin-saison')}>Passer et commencer la saison suivante</button>
            </div>
          </div>
        )}
      </main>

      <footer class="cm-pied">
        <button class="secondaire" aria-label="Précédent" disabled={page === 0} onClick={() => aller_(page - 1)}><ChevronLeft size={18} class="ic" /> <span class="cm-prec">Précédent</span></button>
        <div class="cm-points" aria-label={`Page ${page + 1} sur ${PAGES.length}`}>
          {PAGES.map((nom, i) => <button key={nom} class={`cm-point ${i === page ? 'actif' : ''}`} title={nom} aria-label={nom} onClick={() => aller_(i)} />)}
        </div>
        {page < derniere
          ? <button class="cm-suivant" onClick={() => aller_(page + 1)}>Suivant <ChevronRight size={18} class="ic" /></button>
          : ballon
            ? <button class="jaune cm-suivant" onClick={() => aller('ballon-dor')}>Ballon d'Or <ChevronRight size={18} class="ic" /></button>
            : <button class="jaune cm-suivant" disabled={occupe} onClick={() => lancerContinuer('fin-saison')}><Play size={16} class="ic" fill="currentColor" /> Saison suivante</button>}
      </footer>
    </div>
  );
}

// ───────────────────────── Morceaux communs ─────────────────────────

function Titre({ sur, children }: { sur: string; children: ComponentChildren }) {
  return <div class="cm-titre"><small>{sur}</small><h1>{children}</h1></div>;
}

function nomJoueur(a: ArchiveSaison, id: string): string {
  return a.joueurs[id]?.nom ?? '—';
}

function ClubMini({ a, id }: { a: ArchiveSaison; id: string | null }) {
  const c = id ? a.clubs[id] : null;
  if (!c) return <span class="muet">sans club</span>;
  return <span class="cm-club"><Ecusson club={c} taille={16} /> {c.court}</span>;
}

function nomComp(a: ArchiveSaison, comp: string | null): string {
  if (!comp) return '';
  return a.championnats.find((c) => c.comp === comp)?.nom ?? CHAMPIONNATS[comp]?.nom ?? comp;
}

// ───────────────────────── 1. Classement ─────────────────────────

function PageClassement({ a, h }: { a: ArchiveSaison; h: ClubArchive }) {
  const c = a.championnats.find((x) => x.comp === h.comp);
  const idx = c ? c.lignes.findIndex((l) => l.club === h.club) : -1;
  const debut = c ? Math.max(0, Math.min(idx - 2, c.lignes.length - 5)) : 0;
  return (
    <>
      <Titre sur="Classement final">{nomComp(a, h.comp) || 'Saison terminée'}</Titre>
      {h.rang === 1 && h.comp && <div class="cm-trophee"><Trophee comp={h.comp} taille={110} titre={`Trophée : champion de ${nomComp(a, h.comp)}`} /></div>}
      {h.rang ? (
        <div class="cm-rang">
          <strong>{rangOrdinal(h.rang)}</strong>
          <span>sur {h.nbClubs}</span>
        </div>
      ) : null}
      {h.mouvement === 'montee' && <p class="cm-bandeau monte"><ArrowUp size={18} class="ic" /> Montée en {nomComp(a, h.prochaineLigue)} !</p>}
      {h.mouvement === 'descente' && <p class="cm-bandeau descend"><ArrowDown size={18} class="ic" /> Relégation en {nomComp(a, h.prochaineLigue)}</p>}
      {h.europe && <p class="cm-bandeau europe"><Globe size={18} class="ic" /> Qualifié pour la {EUROPE[h.europe]}</p>}
      {c && (
        <div class="cm-carte cm-table-wrap">
          <table class="cm-table">
            <thead><tr><th>#</th><th class="g">Club</th><th>J</th><th>V</th><th>N</th><th>D</th><th>Diff</th><th>Pts</th></tr></thead>
            <tbody>
              {c.lignes.map((l, i) => (
                <tr key={l.club} class={`${l.club === h.club ? 'moi' : ''} ${i >= debut && i < debut + 5 ? '' : 'hors'}`}>
                  <td>{i + 1}</td>
                  <td class="g"><ClubMini a={a} id={l.club} /></td>
                  <td>{l.j}</td><td>{l.g}</td><td>{l.n}</td><td>{l.p}</td>
                  <td>{l.bp - l.bc > 0 ? '+' : ''}{l.bp - l.bc}</td>
                  <td><strong>{l.pts}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ───────────────────────── 2. Bilan du club ─────────────────────────

function PageBilan({ h }: { h: ClubArchive }) {
  const m = h.matchs;
  // un championnat terminé en tête compte comme un titre
  const parcours = h.parcours.map((p) => ({ ...p, titre: p.vainqueur || (p.type === 'championnat' && p.rang === 1) }))
    .sort((x, y) => Number(y.titre) - Number(x.titre) || Number(y.finaliste) - Number(x.finaliste));
  return (
    <>
      <Titre sur="Bilan de la saison">{h.court}</Titre>
      {h.objectif && (
        <div class={`cm-objectif ${h.atteint ? 'ok' : 'ko'}`}>
          {h.atteint ? <CircleCheck size={30} /> : <CircleX size={30} />}
          <div><small>Objectif de la direction</small><strong>{h.objectif}</strong><span>{h.atteint ? 'Atteint' : 'Manqué'}</span></div>
        </div>
      )}
      <div class="cm-chiffres">
        <div><strong>{m.joues}</strong><span>matchs</span></div>
        <div><strong class="vert">{m.v}</strong><span>victoires</span></div>
        <div><strong>{m.n}</strong><span>nuls</span></div>
        <div><strong class="rouge">{m.d}</strong><span>défaites</span></div>
        <div><strong>{m.bp}–{m.bc}</strong><span>buts</span></div>
      </div>
      {parcours.some((p) => p.titre) && (
        <div class="cm-vitrine">
          {parcours.filter((p) => p.titre).map((p) => (
            <figure key={p.comp}><Trophee comp={p.comp} taille={72} /><figcaption>{p.nom}</figcaption></figure>
          ))}
        </div>
      )}
      <ul class="cm-carte cm-parcours">
        {parcours.map((p) => (
          <li key={p.comp} class={p.titre ? 'or' : ''}>
            <span class="cm-ico">{p.titre ? <Trophy size={20} /> : p.finaliste ? <Medal size={20} /> : <Shield size={20} />}</span>
            <span class="cm-nom">{p.nom}</span>
            <strong>{p.titre ? (p.type === 'championnat' ? 'Champion' : 'Vainqueur') : p.finaliste ? 'Finaliste' : p.type === 'championnat' && p.rang ? `${rangOrdinal(p.rang)}` : p.tour ? `Éliminé : ${p.tour}` : p.rang ? `${rangOrdinal(p.rang)} (phase de ligue)` : '—'}</strong>
          </li>
        ))}
      </ul>
      {h.licencie && <p class="cm-bandeau descend">La direction a mis fin à ton contrat à l'issue de la saison.</p>}
    </>
  );
}

// ───────────────────────── 3. Récompenses du championnat ─────────────────────────

function Laureat({ a, h, titre, Icone, s, valeur }: {
  a: ArchiveSaison; h: ClubArchive; titre: string; Icone: typeof Trophy; s: StatJoueurArchive | null; valeur: (s: StatJoueurArchive) => string;
}) {
  if (!s) return null;
  const j = a.joueurs[s.joueur];
  return (
    <div class={`cm-laureat ${s.club === h.club ? 'moi' : ''}`}>
      <span class="cm-ico"><Icone size={22} /></span>
      <small>{titre}</small>
      <strong>{nomJoueur(a, s.joueur)}</strong>
      <span class="cm-detail"><ClubMini a={a} id={s.club} />{j ? ` · ${j.age} ans` : ''}</span>
      <em>{valeur(s)}</em>
    </div>
  );
}

const note = (s: StatJoueurArchive) => `${s.note.toFixed(2)} de moyenne · ${s.matchs} matchs`;

function PageRecompenses({ a, h }: { a: ArchiveSaison; h: ClubArchive }) {
  const r = a.recompenses.find((x) => x.comp === h.comp);
  return (
    <>
      <Titre sur="Récompenses">{nomComp(a, h.comp)}</Titre>
      {!r ? <p class="cm-vide">Pas de récompenses pour ce championnat.</p> : (
        <div class="cm-laureats">
          <Laureat a={a} h={h} titre="Meilleur joueur" Icone={Star} s={r.meilleurJoueur} valeur={note} />
          <Laureat a={a} h={h} titre="Meilleur buteur" Icone={Award} s={r.meilleurButeur} valeur={(s) => `${s.buts} but${s.buts > 1 ? 's' : ''}`} />
          <Laureat a={a} h={h} titre="Meilleur passeur" Icone={Sparkles} s={r.meilleurPasseur} valeur={(s) => `${s.passes} passe${s.passes > 1 ? 's' : ''} décisive${s.passes > 1 ? 's' : ''}`} />
          <Laureat a={a} h={h} titre="Meilleur gardien" Icone={Shield} s={r.meilleurGardien} valeur={note} />
          <Laureat a={a} h={h} titre="Meilleur jeune" Icone={GraduationCap} s={r.meilleurJeune} valeur={note} />
        </div>
      )}
    </>
  );
}

// ───────────────────────── 4. Onze type ─────────────────────────

function PageOnze({ a, h }: { a: ArchiveSaison; h: ClubArchive }) {
  // un club de D2 voit le onze type de la première division de son pays
  const comp = h.comp && CHAMPIONNATS[h.comp]?.division === 2 ? CHAMPIONNATS[h.comp].d1 ?? null : h.comp;
  const onze = a.recompenses.find((x) => x.comp === comp)?.onze;
  const lignes = (['A', 'M', 'D', 'G'] as const).map((l) => onze?.joueurs.filter((x) => x.ligne === l) ?? []);
  const miens = onze?.joueurs.filter((x) => x.club === h.club).length ?? 0;
  return (
    <>
      <Titre sur={`Onze type${onze ? ` · ${onze.formation}` : ''}`}>{nomComp(a, comp)}</Titre>
      {!onze ? <p class="cm-vide">Pas de onze type cette saison.</p> : (
        <>
          <div class="cm-terrain">
            {lignes.map((l, i) => (
              <div class="cm-ligne" key={i}>
                {l.map((x) => (
                  <div class={`cm-place ${x.club === h.club ? 'moi' : ''}`} key={x.joueur}>
                    <Ecusson club={a.clubs[x.club]} taille={26} />
                    <strong>{nomJoueur(a, x.joueur)}</strong>
                    <small>{x.note.toFixed(2)}</small>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <p class="cm-legende">{miens ? `${miens} joueur${miens > 1 ? 's' : ''} de ${h.court} dans l'équipe type !` : `Aucun joueur de ${h.court} cette saison.`}</p>
        </>
      )}
    </>
  );
}

// ───────────────────────── 5. Récompenses du club ─────────────────────────

function PageClub({ a, h }: { a: ArchiveSaison; h: ClubArchive }) {
  const r = h.recompenses;
  const buteur = [...h.joueurs].sort((x, y) => y.buts - x.buts || x.matchs - y.matchs)[0];
  const rien = !r.joueurSaison && !r.revelation && !r.recrue;
  return (
    <>
      <Titre sur="Les trophées du club">{h.court}</Titre>
      {rien && <p class="cm-vide">Pas de récompense cette saison.</p>}
      <div class="cm-laureats">
        <Laureat a={a} h={h} titre="Joueur de la saison" Icone={Trophy} s={r.joueurSaison} valeur={note} />
        {r.revelation && (
          <div class="cm-laureat moi">
            <span class="cm-ico"><Sparkles size={22} /></span>
            <small>Révélation</small>
            <strong>{nomJoueur(a, r.revelation.joueur)}</strong>
            <span class="cm-detail">{a.joueurs[r.revelation.joueur]?.age ?? '?'} ans</span>
            <em>Niveau {Math.round(r.revelation.debut)} → {Math.round(r.revelation.fin)} (+{Math.round(r.revelation.fin - r.revelation.debut)})</em>
          </div>
        )}
        <Laureat a={a} h={h} titre="Meilleure recrue" Icone={UserPlus} s={r.recrue} valeur={note} />
        {buteur && buteur.buts > 0 && <Laureat a={a} h={h} titre="Meilleur buteur du club" Icone={Award} s={buteur} valeur={(s) => `${s.buts} but${s.buts > 1 ? 's' : ''} · ${s.passes} passe${s.passes > 1 ? 's' : ''}`} />}
      </div>
    </>
  );
}

// ───────────────────────── 6. Mercato et finances ─────────────────────────

const TYPE: Record<MouvementArchive['type'], string> = {
  transfert: 'Transfert', pret: 'Prêt', libre: 'Libre', clause: 'Clause', 'retour-pret': 'Retour de prêt', 'fin-pret': 'Fin de prêt',
  'fin-contrat': 'Fin de contrat', retraite: 'Retraite', formation: 'Formé au club', autre: '',
};

function Mouvements({ a, titre, liste }: { a: ArchiveSaison; titre: string; liste: MouvementArchive[] }) {
  return (
    <div class="cm-carte">
      <h3>{titre} <small>{liste.length}</small></h3>
      {!liste.length ? <p class="muet">Aucun</p> : (
        <ul class="cm-mouvements">
          {liste.map((m) => (
            <li key={m.joueur}>
              <span class="cm-nom">{m.nom}</span>
              <span class="cm-detail">{TYPE[m.type]}{m.autre ? <> · <ClubMini a={a} id={m.autre} /></> : null}</span>
              {m.montant > 0 && <strong>{montant(m.montant)}</strong>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const total = (o: Record<string, number>) => Object.values(o).reduce((s, v) => s + v, 0);

function PageMercato({ etat, a, h }: { etat: EtatJeu; a: ArchiveSaison; h: ClubArchive }) {
  const m = mercatoDeLaSaison(etat, a, h.club);
  const f = m.finances;
  const academie = etat.managers[MOI].club === h.club ? bilanFinSaison(etat, MOI)?.jeunes.filter((j) => j.finFormation) ?? [] : [];
  return (
    <>
      <Titre sur="Mercato et finances">{h.court}</Titre>
      {f && (
        <div class="cm-chiffres">
          {f.soldeDebut !== null && <div><strong>{montant(f.soldeDebut)}</strong><span>caisse au début</span></div>}
          <div><strong class={f.soldeFin < 0 ? 'rouge' : ''}>{montant(f.soldeFin)}</strong><span>caisse {m.provisoire ? 'aujourd\'hui' : 'à la fin'}</span></div>
          <div><strong class="vert">{montant(total(f.recettes))}</strong><span>recettes</span></div>
          <div><strong class="rouge">{montant(total(f.depenses))}</strong><span>dépenses</span></div>
        </div>
      )}
      {m.arrivees && m.departs ? (
        <div class="cm-deux">
          <Mouvements a={a} titre="Arrivées" liste={m.arrivees} />
          <Mouvements a={a} titre="Départs" liste={m.departs} />
        </div>
      ) : <p class="cm-vide"><ArrowLeftRight size={18} class="ic" /> Mouvements inconnus : le club a été repris en cours de saison.</p>}
      {m.provisoire && <p class="cm-legende">Chiffres provisoires : le bilan définitif sera arrêté le 1er juillet (fins de contrat et de prêt comprises).</p>}
      {academie.length > 0 && (
        <p class="cm-bandeau europe">
          <GraduationCap size={18} class="ic" /> {academie.length} jeune{academie.length > 1 ? 's finissent leur' : ' finit sa'} formation : décide de {academie.length > 1 ? 'leur' : 'son'} avenir à l'académie avant la fin août.
          {' '}<button class="lien cm-lien" onClick={() => aller('formation')}>Voir l'académie</button>
        </p>
      )}
    </>
  );
}
