/**
 * Finales de coupe : présentation avant le coup d'envoi, puis écran de victoire ou de finaliste.
 * L'écran de résultat apparaît une seule fois par finale, qu'on ait regardé le match ou non.
 */
import { useEffect, useState } from 'preact/hooks';
import { CircleDot, Medal, Star } from 'lucide-preact';
import { instantEvenement, libelleMinute, libelleSaison, type Club, type EtatJeu, type Match } from '@club-manager/engine';
import { MOI, rafraichir } from '../jeu/session';
import { Buste, apparence } from './buste';
import { Ecusson, nomCompetition } from './commun';
import { son } from './sons';
import { Trophee } from './trophees';
import './finale.css';

/** Finale d'une coupe (nationale ou d'Europe). Les barrages n'ont pas de trophée. */
export function estFinale(etat: EtatJeu, m: Match): boolean {
  const type = etat.competitions[m.comp]?.type;
  return (type === 'coupe' || type === 'europe') && m.tour === 'Finale';
}

const vues = new Set<string>();
const cle = (etat: EtatJeu, m: Match) => `cm-finale-vue-${etat.graine}-${m.id}`;

function dejaVue(etat: EtatJeu, m: Match): boolean {
  const k = cle(etat, m);
  if (vues.has(k)) return true;
  try { return localStorage.getItem(k) === '1'; } catch { return false; }
}
function marquerVue(etat: EtatJeu, m: Match): void {
  const k = cle(etat, m);
  vues.add(k);
  try { localStorage.setItem(k, '1'); } catch { /* stockage indisponible */ }
  rafraichir();
}

/** Une finale récente de mon club dont le résultat n'a pas encore été montré, ou null. */
export function finaleAMontrer(etat: EtatJeu): Match | null {
  const club = etat.managers[MOI].club;
  if (!club) return null;
  for (const comp of Object.values(etat.competitions)) {
    if (!comp.termine || (comp.type !== 'coupe' && comp.type !== 'europe')) continue;
    for (const id of comp.matchs) {
      const m = etat.matchs[id];
      if (!m?.joue || m.tour !== 'Finale' || (m.dom !== club && m.ext !== club)) continue;
      if (etat.jour - m.jour <= 10 && !dejaVue(etat, m)) return m;
    }
  }
  return null;
}

// ───────────────────────── Avant le match ─────────────────────────

const DUREE_PRESENTATION = 4200;

/** Entrée sur le terrain : le stade s'illumine, les deux équipes, le nom de la coupe. Un clic la passe. */
export function PresentationFinale({ etat, m, fin }: { etat: EtatJeu; m: Match; fin: () => void }) {
  useEffect(() => {
    son.entree();
    const id = setTimeout(fin, DUREE_PRESENTATION);
    const touche = (ev: KeyboardEvent) => { if (ev.key === 'Escape') fin(); };
    window.addEventListener('keydown', touche);
    return () => { clearTimeout(id); window.removeEventListener('keydown', touche); };
  }, []);
  return (
    <button type="button" class="fin-entree" onClick={fin} aria-label="Passer la présentation">
      <span class="fin-stade" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <i key={i} class={`fin-projo p${i}`} />)}
        <i class="fin-pelouse" />
      </span>
      <span class="fin-entree-contenu">
        <span class="fin-trophee-entree"><Trophee comp={m.comp} taille={86} /></span>
        <span class="fin-coupe">{nomCompetition(etat, m.comp)}</span>
        <span class="fin-mot">Finale</span>
        <span class="fin-duel">
          {[m.dom, m.ext].map((id, i) => (
            <span key={id} class={`fin-camp ${i ? 'droite' : 'gauche'}`}>
              <Ecusson club={etat.clubs[id]} taille={84} />
              <strong>{etat.clubs[id].nom}</strong>
            </span>
          ))}
        </span>
        <span class="fin-passer">Touche l'écran pour passer</span>
      </span>
    </button>
  );
}

// ───────────────────────── Après le match ─────────────────────────

/** Résultat d'une finale jouée par mon club ; rien si ce n'en est pas une ou si l'écran a déjà été fermé. */
export function ResultatFinale({ etat, m }: { etat: EtatJeu; m: Match }) {
  const monClub = etat.managers[MOI].club;
  if (!monClub || !m.joue || !m.score || !estFinale(etat, m) || (m.dom !== monClub && m.ext !== monClub) || dejaVue(etat, m)) return null;
  return <EcranResultat key={m.id} etat={etat} m={m} club={etat.clubs[monClub]} />;
}

/** Le même, hors de la page du match (match passé ou simulé) : court délai, le temps que la page change. */
export function ResultatFinaleEnAttente({ etat, m }: { etat: EtatJeu; m: Match }) {
  const [pret, setPret] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setPret(true), 300);
    return () => clearTimeout(id);
  }, []);
  return pret ? <ResultatFinale etat={etat} m={m} /> : null;
}

const CONFETTIS = Array.from({ length: 70 }, (_, i) => ({
  gauche: (i * 37 + (i % 3) * 5) % 100, delai: (i % 17) * 0.19, duree: 2.8 + (i % 5) * 0.45,
}));

function EcranResultat({ etat, m, club }: { etat: EtatJeu; m: Match; club: Club }) {
  const cote = m.dom === club.id ? 0 : 1;
  const [b0, b1] = m.score!;
  const departage = b0 === b1 && m.tab ? m.tab : m.score!;
  const gagne = departage[cote] > departage[1 - cote];
  const coupe = nomCompetition(etat, m.comp);
  const saison = etat.competitions[m.comp]?.saison;

  const notes = Object.entries(m.notes ?? {}).sort((a, b) => b[1] - a[1]);
  const homme = notes[0] ? etat.joueurs[notes[0][0]] : null;
  // Le jeu n'a pas de capitaine : c'est notre meilleur joueur du match qui soulève la coupe.
  const miens = m.compos?.[cote ? 'ext' : 'dom'] ?? [];
  const idPorteur = notes.find(([id]) => miens.includes(id))?.[0] ?? miens[0];
  const porteur = idPorteur ? etat.joueurs[idPorteur] : null;

  const fermer = () => marquerVue(etat, m);
  useEffect(() => {
    if (gagne) son.victoire();
    const touche = (ev: KeyboardEvent) => { if (ev.key === 'Escape') fermer(); };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, []);

  const buteurs = (id: string) => m.evenements.filter((ev) => ev.type === 'but' && ev.club === id).sort((a, b) => instantEvenement(a) - instantEvenement(b));
  const score = (
    <div class="fin-score">
      <span class="fin-camp-mini"><Ecusson club={etat.clubs[m.dom]} taille={40} /><strong>{etat.clubs[m.dom].nom}</strong></span>
      <span class="fin-chiffres">
        {b0} - {b1}
        {b0 === b1 && m.tab ? <small>{m.tab[0]} - {m.tab[1]} aux tirs au but</small> : m.prolongation ? <small>après prolongation</small> : null}
      </span>
      <span class="fin-camp-mini"><Ecusson club={etat.clubs[m.ext]} taille={40} /><strong>{etat.clubs[m.ext].nom}</strong></span>
    </div>
  );

  return (
    <div class={`fin-ecran ${gagne ? 'victoire' : 'defaite'}`} role="dialog" aria-modal="true" aria-label={gagne ? `Vainqueur : ${coupe}` : `Finaliste : ${coupe}`}>
      {gagne && (
        <div class="confettis fin-confettis" aria-hidden="true">
          {CONFETTIS.map((c, i) => (
            <i key={i} style={{ left: `${c.gauche}%`, animationDelay: `${c.delai}s`, animationDuration: `${c.duree}s`, background: [club.couleurs[0], club.couleurs[1], '#ffd23f'][i % 3] }} />
          ))}
        </div>
      )}
      <div class="fin-carte">
        <p class="fin-sur">{coupe}{saison !== undefined ? ` · ${libelleSaison(saison)}` : ''}</p>
        <h2>{gagne ? 'Vainqueur !' : 'Finaliste'}</h2>
        {gagne ? <PorteurDeCoupe comp={m.comp} club={club} porteur={porteur} /> : <span class="fin-medaille"><Medal size={44} /></span>}
        {gagne && porteur && <p class="fin-porteur"><strong>{porteur.nom}</strong> soulève le trophée</p>}
        {score}
        <div class="fin-buteurs">
          {[m.dom, m.ext].map((id) => (
            <ul key={id}>
              {buteurs(id).map((ev, i) => <li key={i}><CircleDot size={12} class="ic" /> {etat.joueurs[ev.joueur!]?.nom ?? '?'} {libelleMinute(ev)}{ev.penalty ? ' (pen.)' : ''}</li>)}
            </ul>
          ))}
        </div>
        {homme && (
          <p class="fin-homme">
            <Star size={16} class="ic" fill="currentColor" /> Meilleur joueur du match : <strong>{homme.nom}</strong>
            <span class="muet"> ({etat.clubs[miens.includes(homme.id) ? club.id : cote ? m.dom : m.ext].court} · {notes[0][1].toFixed(1)})</span>
          </p>
        )}
        <button class="jaune gros" onClick={fermer}>Continuer</button>
      </div>
    </div>
  );
}

/** Un joueur, bras levés, qui brandit le trophée. */
function PorteurDeCoupe({ comp, club, porteur }: { comp: string; club: Club; porteur: EtatJeu['joueurs'][string] | null }) {
  if (!porteur) return <span class="fin-porte"><Trophee comp={comp} taille={130} /></span>;
  const gardien = porteur.ligne === 'G';
  const maillot = gardien ? '#e8b923' : club.couleurs[0];
  const liseret = gardien ? '#1b1b1b' : club.couleurs[1];
  const peau = apparence(porteur).peau;
  const bras = ['M62 206 Q34 190 40 158 Q50 128 76 106', 'M138 206 Q166 190 160 158 Q150 128 124 106'];
  return (
    <svg class="fin-porte" viewBox="0 0 200 230" role="img" aria-label={`${porteur.nom} soulève le trophée`}>
      {bras.map((d, i) => (
        <g key={i} fill="none" stroke-linecap="round">
          <path d={d} stroke="rgba(255,255,255,.35)" stroke-width="20" />
          <path d={d} stroke={peau} stroke-width="17" />
          <path d={i ? 'M138 206 Q166 190 160 158' : 'M62 206 Q34 190 40 158'} stroke={maillot} stroke-width="19" />
          {/* revers de la manche */}
          <path d={i ? 'M160.5 164 L160 157' : 'M39.5 164 L40 157'} stroke={liseret} stroke-width="19" stroke-linecap="butt" />
        </g>
      ))}
      <g transform="translate(30 90)"><Buste joueur={porteur} couleurs={club.couleurs} taille={140} /></g>
      <g class="fin-leve">
        <g transform="translate(54 0)"><Trophee comp={comp} taille={92} /></g>
        <circle cx="77" cy="105" r="9" fill={peau} />
        <circle cx="123" cy="105" r="9" fill={peau} />
      </g>
    </svg>
  );
}
