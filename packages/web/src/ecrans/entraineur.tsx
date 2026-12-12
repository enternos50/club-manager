/**
 * Fiche d'un entraîneur (ordinateur ou humain) : identité, palier, bilan, clubs entraînés, palmarès,
 * distinctions, records, carrière de joueur. Le potentiel reste caché ; la compétence s'affiche en étoiles.
 */
import { Fragment, type ComponentChildren } from 'preact';
import { Award, Crown, Flame, GraduationCap, Landmark, Shirt, Sprout, Star } from 'lucide-preact';
import {
  ficheEntraineur, libelleSaison, nationaliteFr,
  type DistinctionEntraineur, type EtatJeu, type FicheEntraineur, type PalierEntraineur, type PeriodeEntraineur,
} from '@club-manager/engine';
import { useJeu } from '../jeu/session';
import { Barre, Carte, Ecusson, LIGNES, NomClub, nomCompetition, Vide } from '../ui/commun';
import { lien } from '../ui/routeur';
import { Trophee } from '../ui/trophees';
import '../ui/finale.css';
import './entraineur.css';

const MOTIF: Record<NonNullable<PeriodeEntraineur['motifFin']>, string> = {
  licencie: 'Licencié', depart: 'Parti', 'fin-contrat': 'Fin de contrat', 'remplace-humain': 'Remplacé', retraite: 'Retraite',
};
const STYLE = { offensif: 'Offensif', equilibre: 'Équilibré', defensif: 'Défensif' } as const;
const AMBITION = { carrieriste: 'Carriériste', equilibre: 'Ambition mesurée', fidele: 'Fidèle' } as const;

export const pct = (x: number) => `${Math.round(x * 100)} %`;

const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`;

/**
 * Ligne grise « Avant 2025 ». Vraie carrière (fichier des entraîneurs réels) : détail compact et part comptée dans le
 * score ; ancien format (valeurs estimées) : matchs et titres, hors classement.
 */
function LigneAvant({ f }: { f: FicheEntraineur }) {
  const a = f.entraineur.avant;
  if (!a) return null;
  if (a.championnats === undefined) {
    const t = a.titres ?? 0;
    if (!a.matchs && !t) return null;
    return <p class="muet petit-texte fe-avant">Avant 2025 : {a.matchs} matchs, {pluriel(t, 'titre')} (hors classement).</p>;
  }
  const titres = [
    a.championnats ? pluriel(a.championnats, 'championnat') : '',
    a.coupes ? pluriel(a.coupes, 'coupe') : '',
    a.ldc ? `${a.ldc} LdC` : '',
    a.europe ? `${pluriel(a.europe, 'titre européen', 'titres européens')}` : '',
  ].filter(Boolean);
  return (
    <p class="muet petit-texte fe-avant">
      Avant 2025 : {a.matchs} matchs{titres.length ? ` · ${titres.join(' · ')}` : ', aucun titre'}
      {f.scorePasse > 0 && <> (compte pour {Math.round(f.scorePasse)} pts du score, titres à 50 %)</>}.
    </p>
  );
}

/** Nom d'entraîneur cliquable (vers sa fiche). */
export function NomEntraineur({ id, nom, court }: { id: string; nom: string; court?: string }) {
  return <a class="nom-coach" href={lien(`entraineur/${id}`)}>{court ?? nom}</a>;
}

/** Badge de palier (couleur selon le niveau). */
export function BadgePalier({ palier, libelle }: { palier: PalierEntraineur; libelle: string }) {
  return <span class={`badge-palier p-${palier}`}>{libelle}</span>;
}

export function Etoiles({ n }: { n: number }) {
  return (
    <span class="etoiles" title={`Compétence : ${n} / 5`}>
      {Array.from({ length: 5 }, (_, k) => <Star key={k} size={15} class={k < n ? 'ic c-or' : 'ic muet'} fill={k < n ? 'currentColor' : 'none'} />)}
    </span>
  );
}

/** Barre empilée victoires / nuls / défaites. */
export function BarreVND({ v, n, d }: { v: number; n: number; d: number }) {
  const t = v + n + d || 1;
  return (
    <span class="barre-vnd" title={`${v} V · ${n} N · ${d} D`}>
      <i class="c-v" style={{ width: `${(v / t) * 100}%` }} /><i class="c-n" style={{ width: `${(n / t) * 100}%` }} /><i class="c-d" style={{ width: `${(d / t) * 100}%` }} />
    </span>
  );
}

export function libelleDistinction(etat: EtatJeu, d: DistinctionEntraineur): string {
  return d.type === 'annee-europe' ? "Entraîneur européen de l'année" : `Entraîneur de l'année${d.comp ? ` · ${nomCompetition(etat, d.comp)}` : ''}`;
}

const periode = (debut: number, fin: number | null) => (fin === null ? `${libelleSaison(debut)} →` : debut === fin ? libelleSaison(debut) : `${libelleSaison(debut)} → ${libelleSaison(fin)}`);

export function FicheEntraineurEcran({ id }: { id: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const f = ficheEntraineur(e, id);
  if (!f) return <Vide>Cet entraîneur n'existe plus.</Vide>;
  const c = f.entraineur;
  const humain = !!c.manager;
  const club = c.club ? e.clubs[c.club] : null;
  const statut = c.statut === 'retraite' ? `Retraité${c.retraite ? ` en ${libelleSaison(c.retraite.saison)}` : ''}` : c.statut === 'libre' ? 'Sans club' : 'En poste';
  const b = c.carriere;

  return (
    <div class="pile fe">
      <section class={`carte fe-entete p-${f.palier}`} style={club ? { borderTop: `4px solid ${club.couleurs[0]}` } : undefined}>
        <div class="fe-portrait">
          {club ? <Ecusson club={club} taille={58} /> : <span class="fe-initiales">{initiales(c.nomComplet)}</span>}
        </div>
        <div class="fe-identite">
          <h1>{c.nomComplet}</h1>
          <p>{nationaliteFr(c.nationalite)}{c.age > 0 ? ` · ${c.age} ans` : ''} · {statut}{c.statut === 'poste' && club ? <> · <NomClub etat={e} id={club.id} /></> : null}</p>
          <div class="fe-badges">
            {humain ? <span class="badge-palier p-humain">Manager humain</span> : <BadgePalier palier={f.palier} libelle={f.libellePalier} />}
            {c.pantheon && <span class="badge-palier p-pantheon"><Landmark size={13} class="ic" /> Panthéon {libelleSaison(c.pantheon.saison)}</span>}
            {!humain && <span class="etiquette">{STYLE[c.style]}</span>}
            {!humain && <span class="etiquette">{AMBITION[c.ambition]}</span>}
            {c.formateur && <span class="etiquette"><Sprout size={12} class="ic" /> Formateur</span>}
            {c.ancienJoueur && <span class="etiquette"><Shirt size={12} class="ic" /> Ancien joueur</span>}
          </div>
        </div>
        <div class="fe-jauges">
          <div class="jauge"><span>Réputation</span><Barre valeur={c.reputation} classe="b-bleu" /><strong>{Math.round(c.reputation)}</strong></div>
          {f.etoiles !== null && <div class="jauge"><span>Compétence</span><Etoiles n={f.etoiles} /></div>}
        </div>
      </section>

      <div class="resume-chiffres fe-tuiles">
        <div><strong>{b.j}</strong><small>matchs</small></div>
        <div><strong>{pct(f.pctV)}</strong><small>victoires</small><BarreVND v={b.v} n={b.n} d={b.d} /><small>{b.v} V · {b.n} N · {b.d} D</small></div>
        <div><strong>{c.titres.length}</strong><small>titre{c.titres.length > 1 ? 's' : ''}{f.exploits ? ` · ${f.exploits} exploit${f.exploits > 1 ? 's' : ''}` : ''}</small></div>
        <div><strong>{c.distinctions.length}</strong><small>distinction{c.distinctions.length > 1 ? 's' : ''}</small></div>
        <div><strong>{f.saisons}</strong><small>saison{f.saisons > 1 ? 's' : ''}</small></div>
        <div><strong>{Math.round(f.score)}</strong><small>score de carrière</small></div>
      </div>
      <LigneAvant f={f} />

      {f.clubs.length > 0 && <Clubs etat={e} f={f} />}

      <div class="grille-2">
        {f.palmares.length > 0 && (
          <Carte titre="Palmarès">
            <ul class="vitrine fe-vitrine">
              {f.palmares.map((p) => (
                <li key={p.comp}>
                  <Trophee comp={p.comp} taille={44} />
                  <strong>{p.nom}{p.saisons.length > 1 ? ` ×${p.saisons.length}` : ''}</strong>
                  <small>{[...p.saisons].sort((x, y) => x - y).map(libelleSaison).join(', ')}</small>
                </li>
              ))}
            </ul>
          </Carte>
        )}

        {c.distinctions.length > 0 && (
          <Carte titre="Distinctions">
            <ul class="fe-liste">
              {[...c.distinctions].reverse().map((d, i) => (
                <li key={i}><Award size={16} class={`ic ${d.type === 'annee-europe' ? 'c-or' : ''}`} /><span>{libelleDistinction(e, d)}</span><small class="muet">{libelleSaison(d.saison)} · <NomClub etat={e} id={d.club} court /></small></li>
              ))}
            </ul>
          </Carte>
        )}

        {b.j > 0 && (
          <Carte titre="Records">
            <div class="resume-chiffres compact fe-records">
              <div><strong>{c.records.serieSansDefaite}</strong><small><Flame size={12} class="ic" /> matchs sans défaite</small></div>
              <div>
                <strong>{c.records.plusLargeVictoire ? `${c.records.plusLargeVictoire.score[0]}-${c.records.plusLargeVictoire.score[1]}` : '–'}</strong>
                <small>plus large victoire{c.records.plusLargeVictoire ? <> · {e.clubs[c.records.plusLargeVictoire.adversaire]?.court ?? ''} {libelleSaison(c.records.plusLargeVictoire.saison)}</> : null}</small>
              </div>
              <div><strong>{c.records.plusLonguePeriode}</strong><small>saison{c.records.plusLonguePeriode > 1 ? 's' : ''} dans un club</small></div>
            </div>
          </Carte>
        )}

        {c.ancienJoueur && <AncienJoueur etat={e} a={c.ancienJoueur} />}
      </div>

      {f.parSaison.length > 1 && <ParSaison etat={e} f={f} />}

      {b.j === 0 && f.clubs.length === 0 && <Vide>Pas encore de match dirigé depuis 2025.</Vide>}
    </div>
  );
}

function initiales(nom: string): string {
  return nom.split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join('').toUpperCase();
}

function Clubs({ etat, f }: { etat: EtatJeu; f: FicheEntraineur }) {
  return (
    <Carte titre="Clubs entraînés">
      <div class="table-defile">
        <table class="table fe-table">
          <thead><tr><th>Période</th><th>Club</th><th class="num">J</th><th class="num cache-etroit">V</th><th class="num cache-etroit">N</th><th class="num cache-etroit">D</th><th class="num">% V</th><th class="num">Titres</th><th>Fin</th></tr></thead>
          <tbody>
            {f.clubs.map((p, i) => (
              <tr key={i} class={p.fin === null ? 'moi' : ''}>
                <td class="fe-periode">{periode(p.saisonDebut, p.saisonFin).split(/(?<=→) /).map((x, k) => <Fragment key={k}>{k > 0 && ' '}<span>{x}</span></Fragment>)}</td>
                <td><NomClub etat={etat} id={p.club} court /></td>
                <td class="num">{p.bilan.j}</td>
                <td class="num cache-etroit">{p.bilan.v}</td><td class="num cache-etroit">{p.bilan.n}</td><td class="num cache-etroit">{p.bilan.d}</td>
                <td class="num">{p.bilan.j ? pct(p.pctV) : '–'}</td>
                <td class="num">{p.titres ? <strong class="c-or">{p.titres}</strong> : '–'}</td>
                <td class="muet fe-fin">{p.fin === null ? 'En poste' : p.motifFin ? MOTIF[p.motifFin] : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Carte>
  );
}

function ParSaison({ etat, f }: { etat: EtatJeu; f: FicheEntraineur }) {
  return (
    <Carte titre="Saison par saison">
      <div class="table-defile">
        <table class="table fe-table">
          <thead><tr><th>Saison</th><th>Club</th><th>Championnat</th><th class="num">Rang</th></tr></thead>
          <tbody>
            {f.parSaison.map((s, i) => (
              <tr key={i}>
                <td>{libelleSaison(s.saison)}</td>
                <td><NomClub etat={etat} id={s.club} court />{s.partielle && <small class="muet fe-partielle">{s.partielle === 'depart' ? 'parti en cours de saison' : 'arrivé en cours de saison'}</small>}</td>
                <td class="muet">{s.comp ? nomCompetition(etat, s.comp) : '–'}</td>
                <td class="num">{s.rang ? <Rang r={s.rang} /> : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Carte>
  );
}

function Rang({ r }: { r: number }): ComponentChildren {
  return r === 1 ? <strong class="c-or"><Crown size={13} class="ic" /> 1er</strong> : <>{r}e</>;
}

function AncienJoueur({ etat, a }: { etat: EtatJeu; a: NonNullable<FicheEntraineur['entraineur']['ancienJoueur']> }) {
  const fiche = etat.joueurs[a.joueur];
  return (
    <Carte titre={<><GraduationCap size={18} class="ic" /> Carrière de joueur</>} action={fiche ? <a href={lien(`joueur/${a.joueur}`)}>Fiche ›</a> : undefined}>
      <div class="resume-chiffres compact fe-records">
        <div><strong>{LIGNES[a.ligne]}</strong><small>poste</small></div>
        <div><strong>{a.matchs}</strong><small>matchs</small></div>
        <div><strong>{a.buts}</strong><small>buts</small></div>
        <div><strong>{Math.round(a.noteMax)}</strong><small>meilleure note</small></div>
      </div>
      <p class="muet petit-texte">Retraite en {libelleSaison(a.saisonRetraite)}{a.dernierClub ? <> · dernier club : <NomClub etat={etat} id={a.dernierClub} court /></> : null}</p>
    </Carte>
  );
}
