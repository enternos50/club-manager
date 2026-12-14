import { useMemo, useState } from 'preact/hooks';
import { Award, ChartColumn, ChevronLeft, ChevronRight, Trophy } from 'lucide-preact';
import {
  CHAMPIONNATS, COUPES_NATIONALES, cotesChampionnat, formaterDate, libelleSaison,
  type Competition, type EtatJeu, type LigneClassement, type Zone,
} from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Ecusson, NomClub, Onglets, Vide, Division } from '../ui/commun';
import { pourcent, scoreTexte } from '../ui/aides';
import { matchEnDirect } from '../ui/direct-en-cours';
import { aller, lien } from '../ui/routeur';

const ZONES: Record<Zone['type'], string> = {
  ldc: 'Ligue des champions', europe: 'Ligue Europa', conference: 'Ligue Conférence',
  barrage: 'Barrage', relegation: 'Relégation', montee: 'Montée',
};

function zoneDe(comp: Competition, rang: number): Zone['type'] | null {
  return comp.zones.find((z) => rang >= z.de && rang <= z.a)?.type ?? null;
}

export function Classements({ comp: compParam }: { comp?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const monClub = e.managers[MOI].club;
  const defaut = (monClub && e.clubs[monClub].ligue) || 'L1';
  const id = compParam && e.competitions[compParam] ? compParam : defaut;
  const comp = e.competitions[id];
  const groupes: [string, string[]][] = [
    ['Championnats', Object.keys(CHAMPIONNATS)],
    ['Coupes', Object.values(COUPES_NATIONALES).map((c) => c.id)],
    ['Europe', ['LDC', 'LE', 'LC']],
  ];
  const barrages = Object.keys(e.competitions).filter((c) => c.startsWith('BAR-') || c.startsWith('PO-'));
  if (barrages.length) groupes.push(['Barrages', barrages]);

  return (
    <div class="pile">
      <a class="bouton secondaire st-lien" href={lien('stats')}><ChartColumn size={18} class="ic" /> Buteurs, entraîneurs et historique</a>
      <a class="bouton secondaire st-lien" href={lien('ballon-dor')}><Award size={18} class="ic" /> Ballon d'Or</a>
      <div class="selecteur-comp">
        {groupes.map(([titre, ids]) => (
          <div key={titre}>
            <small class="muet">{titre}</small>
            <div class="puces">
              {ids.filter((c) => e.competitions[c]).map((c) => (
                <a key={c} href={lien(`classements/${c}`)} class={`puce ${c === id ? 'actif' : ''}`}>{e.competitions[c].nom}</a>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!comp ? <Vide>Compétition introuvable.</Vide> : comp.type === 'championnat' ? <VueChampionnat etat={e} comp={comp} monClub={monClub} />
        : comp.type === 'europe' ? <VueEurope etat={e} comp={comp} monClub={monClub} />
          : <VueCoupe etat={e} comp={comp} />}
      <Palmares etat={e} comp={id} />
    </div>
  );
}

/** Nom complet sur PC, nom court sur téléphone (≤ 480 px). */
function NomAdapte({ etat, id }: { etat: EtatJeu; id: string }) {
  const c = etat.clubs[id];
  return <><span class="cache-tel">{c?.nom}</span><span class="seul-tel">{c?.court}</span></>;
}

/**
 * Classement affiché. Le match regardé en direct est déjà calculé par le moteur : on retire sa
 * contribution tant que le direct n'est pas fini, pour ne pas dévoiler le résultat.
 * Avant la première journée, le classement est affiché par ordre alphabétique.
 */
export function classementAffiche(etat: EtatJeu, comp: Competition) {
  const live = matchEnDirect();
  const m = live ? etat.matchs[live] : undefined;
  let lignes = comp.classement;
  if (m?.joue && m.score && m.comp === comp.id) {
    const [bd, be] = m.score;
    lignes = comp.classement.map((l) => {
      if (l.club !== m.dom && l.club !== m.ext) return l;
      const [pour, contre] = l.club === m.dom ? [bd, be] : [be, bd];
      const g = pour > contre ? 1 : 0, n = pour === contre ? 1 : 0;
      return { ...l, j: l.j - 1, g: l.g - g, n: l.n - n, p: l.p - (1 - g - n), bp: l.bp - pour, bc: l.bc - contre, pts: l.pts - 3 * g - n, forme: l.forme.slice(0, -1) };
    }).sort((a, b) => b.pts - a.pts || (b.bp - b.bc) - (a.bp - a.bc) || b.bp - a.bp || a.club.localeCompare(b.club));
  }
  if (lignes.some((l) => l.j > 0)) return lignes;
  return [...lignes].sort((a, b) => (etat.clubs[a.club]?.nom ?? '').localeCompare(etat.clubs[b.club]?.nom ?? '', 'fr'));
}

export function TableClassement({ etat, comp, monClub, lignes, cotes, compact = false }: {
  etat: EtatJeu; comp: Competition; monClub: string | null; lignes?: { l: LigneClassement; rang: number }[];
  cotes?: Record<string, { titre: number; top4: number; relegation: number }>; compact?: boolean;
}) {
  const cm = compact ? 'cache' : 'cache-mobile';
  const rows = lignes ?? classementAffiche(etat, comp).map((l, i) => ({ l, rang: i + 1 }));
  return (
    <div class="table-defile">
      <table class="table classement">
        <thead>
          <tr>
            <th class="num">#</th><th>Club</th><th class="num">J</th>
            <th class={`num ${cm}`}>G</th><th class={`num ${cm}`}>N</th><th class={`num ${cm}`}>P</th>
            <th class={`num ${cm}`}>BP</th><th class={`num ${cm}`}>BC</th><th class="num">Diff</th><th class="num">Pts</th>
            {cotes ? <><th class="num">Titre</th><th class={`num ${cm}`}>Top 4</th><th class={`num ${cm}`}>Rel.</th></> : <th class={cm}>Forme</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ l, rang }) => {
            const z = zoneDe(comp, rang);
            const c = cotes?.[l.club];
            return (
              <tr key={l.club} class={`${z ? `zone-${z}` : ''} ${l.club === monClub ? 'moi' : ''} cliquable`} onClick={() => aller(`club/${l.club}`)}>
                <td class="num rang">{rang}</td>
                <td><span class="nom-club"><Ecusson club={etat.clubs[l.club]} taille={18} /> <span class="cache-mobile">{etat.clubs[l.club]?.nom}</span><span class="seul-mobile">{etat.clubs[l.club]?.court}</span></span></td>
                <td class="num">{l.j}</td>
                <td class={`num ${cm}`}>{l.g}</td><td class={`num ${cm}`}>{l.n}</td><td class={`num ${cm}`}>{l.p}</td>
                <td class={`num ${cm}`}>{l.bp}</td><td class={`num ${cm}`}>{l.bc}</td>
                <td class="num">{l.bp - l.bc > 0 ? '+' : ''}{l.bp - l.bc}</td>
                <td class="num"><strong>{l.pts}</strong></td>
                {cotes ? (
                  <><td class="num">{c ? pourcent(c.titre) : ''}</td><td class={`num ${cm}`}>{c ? pourcent(c.top4) : ''}</td><td class={`num ${cm}`}>{c ? pourcent(c.relegation) : ''}</td></>
                ) : (
                  <td class={cm}><span class="forme-serie">{l.forme.slice(-5).map((r, i) => <span key={i} class={`pastille-res r-${r}`}>{r}</span>)}</span></td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function MiniClassement({ etat, comp: id, club }: { etat: EtatJeu; comp: string; club: string }) {
  const comp = etat.competitions[id];
  if (!comp) return null;
  const classement = classementAffiche(etat, comp);
  const rang = classement.findIndex((l) => l.club === club);
  const debut = Math.max(0, Math.min(rang - 2, classement.length - 5));
  const lignes = classement.map((l, i) => ({ l, rang: i + 1 })).filter((x, i) => i === 0 || (i >= debut && i < debut + 5));
  return <TableClassement etat={etat} comp={comp} monClub={club} lignes={lignes} compact />;
}

function Legende({ comp }: { comp: Competition }) {
  const types = [...new Set(comp.zones.map((z) => z.type))];
  return <p class="legende">{types.map((t) => <span key={t}><i class={`zone-${t}`} /> {ZONES[t]}</span>)}</p>;
}

function VueChampionnat({ etat, comp, monClub }: { etat: EtatJeu; comp: Competition; monClub: string | null }) {
  const [vue, setVue] = useState<'classement' | 'pronostics' | 'resultats'>('classement');
  const cotes = useMemo(() => (vue === 'pronostics' ? Object.fromEntries(cotesChampionnat(etat, comp.id, 400).map((c) => [c.club, c])) : undefined), [vue, etat.jour, comp.id]);
  return (
    <Carte titre={`${comp.nom} ${libelleSaison(comp.saison)}`}>
      <Onglets valeur={vue} changer={setVue} choix={[['classement', 'Classement'], ['pronostics', 'Pronostics'], ['resultats', 'Résultats']]} />
      {vue === 'resultats' ? <Resultats etat={etat} comp={comp} /> : (
        <>
          <TableClassement etat={etat} comp={comp} monClub={monClub} cotes={cotes} />
          {vue === 'pronostics' ? <p class="muet petit-texte">Chances calculées en simulant 400 fois la fin de saison.</p> : <Legende comp={comp} />}
        </>
      )}
    </Carte>
  );
}

function Resultats({ etat, comp }: { etat: EtatJeu; comp: Competition }) {
  const matchs = comp.matchs.map((id) => etat.matchs[id]).filter(Boolean);
  const tours = [...new Set(matchs.map((m) => m.tour))];
  const dernierJoue = [...matchs].reverse().find((m) => m.joue)?.tour ?? tours[0];
  const [tour, setTour] = useState(dernierJoue);
  const idx = tours.indexOf(tour);
  const liste = matchs.filter((m) => m.tour === tour);
  return (
    <div>
      <div class="navigation-tour">
        <button class="petit secondaire" disabled={idx <= 0} onClick={() => setTour(tours[idx - 1])}><ChevronLeft size={16} /></button>
        <strong>{tour}</strong>{liste[0] && <small class="muet"> · {formaterDate(liste[0].jour)}</small>}
        <button class="petit secondaire" disabled={idx >= tours.length - 1} onClick={() => setTour(tours[idx + 1])}><ChevronRight size={16} /></button>
      </div>
      <ul class="liste-resultats">
        {liste.map((m) => (
          <li key={m.id}>
            <a href={lien(`match/${m.id}`)}>
              <span class="dom"><NomAdapte etat={etat} id={m.dom} /> <Ecusson club={etat.clubs[m.dom]} taille={16} /></span>
              <span class="score">{m.joue ? scoreTexte(m) : '–'}</span>
              <span class="ext"><Ecusson club={etat.clubs[m.ext]} taille={16} /> <NomAdapte etat={etat} id={m.ext} /></span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VueEurope({ etat, comp, monClub }: { etat: EtatJeu; comp: Competition; monClub: string | null }) {
  const [vue, setVue] = useState<'phase' | 'resultats' | 'tableau'>(comp.tourActuel >= 0 ? 'tableau' : 'phase');
  return (
    <Carte titre={`${comp.nom} ${libelleSaison(comp.saison)}`}>
      <Onglets valeur={vue} changer={setVue} choix={[['phase', 'Phase de ligue'], ['resultats', 'Résultats'], ['tableau', 'Phase finale']]} />
      {vue === 'phase' && <><TableClassement etat={etat} comp={comp} monClub={monClub} /><p class="legende"><span><i class="zone-ldc" /> Qualifiés en 8es</span><span><i class="zone-europe" /> Barrages</span><span><i class="zone-relegation" /> Éliminés</span></p></>}
      {vue === 'resultats' && <Resultats etat={etat} comp={comp} />}
      {vue === 'tableau' && <Tours etat={etat} comp={comp} />}
    </Carte>
  );
}

function VueCoupe({ etat, comp }: { etat: EtatJeu; comp: Competition }) {
  return (
    <Carte titre={`${comp.nom} ${libelleSaison(comp.saison)}`}>
      <Tours etat={etat} comp={comp} />
    </Carte>
  );
}

function Tours({ etat, comp }: { etat: EtatJeu; comp: Competition }) {
  const tours = comp.tours.filter((t) => t.confrontations.length > 0);
  if (!tours.length) return <Vide>Le tirage n'a pas encore eu lieu.</Vide>;
  return (
    <div class="tours">
      {comp.vainqueur && <p class="vainqueur"><Trophy size={18} class="ic" /> Vainqueur : <NomClub etat={etat} id={comp.vainqueur} /></p>}
      {[...tours].reverse().map((t) => (
        <div key={t.nom} class="tour">
          <h4>{t.nom} <small class="muet">{t.jours.map((j) => formaterDate(j)).join(' / ')}</small></h4>
          <ul class="liste-resultats">
            {t.confrontations.map((c, i) => {
              const ms = c.matchs.map((id) => etat.matchs[id]).filter(Boolean);
              return (
                <li key={i}>
                  <span class={`dom ${c.vainqueur === c.a ? 'gagnant' : ''}`}><NomAdapte etat={etat} id={c.a} /> <Division etat={etat} comp={comp.id} club={c.a} /> <Ecusson club={etat.clubs[c.a]} taille={16} /></span>
                  <span class="score">
                    {ms.map((m) => <a key={m.id} href={lien(`match/${m.id}`)}>{m.joue ? scoreTexte(m) : '–'}</a>)}
                  </span>
                  <span class={`ext ${c.vainqueur === c.b ? 'gagnant' : ''}`}><Ecusson club={etat.clubs[c.b]} taille={16} /> <NomAdapte etat={etat} id={c.b} /> <Division etat={etat} comp={comp.id} club={c.b} /></span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Palmares({ etat, comp }: { etat: EtatJeu; comp: string }) {
  const liste = etat.palmares.filter((p) => p.comp === comp).sort((a, b) => b.saison - a.saison);
  if (!liste.length) return null;
  return (
    <Carte titre="Palmarès">
      <ul class="palmares-saison">
        {liste.map((p) => <li key={p.saison}><span>{libelleSaison(p.saison)}</span> <NomClub etat={etat} id={p.vainqueur} /></li>)}
      </ul>
    </Carte>
  );
}
