/**
 * Premiers pas : quelques bulles qui entourent les onglets et boutons à toucher.
 * Le tutoriel ne change jamais de page : il reste sur celle que le joueur a ouverte.
 * Chaque texte cite le libellé réellement affiché (il dépend du mercato, du jour de match, du direct).
 * Montré une fois (mémorisé dans le navigateur), relançable depuis le menu.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeftRight, ChevronLeft, ChevronRight, ClipboardList, House, Play, Users } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { mercatoOuvert, prochainMatch } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { matchEnDirect } from './direct-en-cours';
import './tutoriel.css';

const CLE = 'cm-tutoriel-vu';
let vu = false; // si le navigateur refuse d'enregistrer, au moins pas deux fois dans la même visite

export function tutorielVu(): boolean {
  try { return vu || localStorage.getItem(CLE) === '1'; } catch { return vu; }
}

function marquerVu(): void {
  vu = true;
  try { localStorage.setItem(CLE, '1'); } catch { /* navigation privée */ }
}

/** Ce qui est affiché à l'écran, pour citer les bons libellés. */
interface Contexte { mercato: boolean; jourDeMatch: boolean; direct: boolean; avantMatch: boolean }

interface Etape {
  Icone: LucideIcon;
  titre: string;
  /** `cible` : le sélecteur réellement entouré (null si rien n'est visible) */
  texte: (c: Contexte, cible: string | null) => string;
  /** éléments à entourer : le premier visible gagne (ordinateur puis téléphone) */
  cibles: string[];
}

const onglet = (id: string) => [`.nav-haut a[href="#/${id}"]`, `.nav-bas a[href="#/${id}"]`];
const PLUS = '.nav-bas button';

/** Libellés exacts des boutons du haut (voir app.tsx et ui/avancer.tsx). */
function texteAvancer(c: Contexte): string {
  if (c.direct) return 'Un match est en cours : « Reprendre le match » (en haut) t\'y ramène. Tu pourras avancer le temps une fois le match terminé.';
  if (c.jourDeMatch && c.avantMatch) return 'C\'est jour de match : « Lancer le match » (en haut, et aussi sur cet écran) le joue en direct.';
  if (c.jourDeMatch) return 'C\'est jour de match : « Préparer le match » (en haut) ouvre l\'avant-match. Là, « Lancer le match » le joue en direct.';
  if (c.mercato) return 'Pendant le mercato, « 1 jour » (en haut) avance d\'une journée et « 1 semaine » de sept jours. Le jeu s\'arrête plus tôt si une décision t\'attend, et le matin de chaque match.';
  return '« Continuer » (en haut) avance jusqu\'au matin de ton prochain match (écran d\'avant-match), ou s\'arrête plus tôt si une décision t\'attend.';
}

// Chaque texte ne cite que ce qui est visible, ou dit où le trouver.
const ETAPES: Etape[] = [
  { Icone: House, titre: 'Ton bureau', cibles: ['.tuile-match', ...onglet('tableau')],
    texte: (_, cible) => cible === '.tuile-match'
      ? 'Tu es sur ton bureau. Quand quelque chose t\'attend (offre, blessure, contrat…), un bloc « À ne pas manquer » apparaît ici, sous le prochain match : touche une carte pour t\'en occuper.'
      : 'Ton bureau s\'ouvre avec l\'onglet « Accueil » (entouré). C\'est là qu\'apparaît le bloc « À ne pas manquer » quand quelque chose t\'attend (offre, blessure, contrat…).' },
  { Icone: Users, titre: 'Ton effectif', cibles: onglet('effectif'),
    texte: () => 'L\'onglet « Effectif » (entouré) montre tes joueurs, leur forme et leur contrat. Touche un joueur pour ouvrir sa fiche.' },
  { Icone: ClipboardList, titre: 'La tactique', cibles: [...onglet('tactique'), PLUS],
    texte: (_, cible) => cible === PLUS
      ? 'Pour la tactique, touche « Plus » (entouré, en bas), puis « Tactique » : tu y choisis ta formation, ton style et tes titulaires. Tu pourras aussi changer pendant le match.'
      : 'L\'onglet « Tactique » (entouré) sert à choisir ta formation, ton style et tes titulaires. Tu pourras aussi changer pendant le match.' },
  { Icone: ArrowLeftRight, titre: 'Le mercato', cibles: onglet('mercato'),
    texte: () => 'L\'onglet « Mercato » (entouré) sert à chercher des joueurs, faire une offre et négocier en direct. Les offres reçues pour les tiens arrivent ici aussi.' },
  { Icone: Play, titre: 'Avancer le temps', cibles: ['.barre-haut .avancer', '.barre-haut .continuer'], texte: texteAvancer },
];

interface Zone { haut: number; gauche: number; largeur: number; hauteur: number; cible: string }

function trouver(selecteurs: string[]): Zone | null {
  for (const s of selecteurs) {
    const r = document.querySelector(s)?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) return { haut: r.top, gauche: r.left, largeur: r.width, hauteur: r.height, cible: s };
  }
  return null;
}

/** La bulle se place sous une cible du haut, au-dessus d'une cible du bas, sinon en bas de l'écran. */
function placer(z: Zone | null, bulle: HTMLElement): void {
  const L = document.documentElement.clientWidth;
  const H = window.innerHeight;
  const l = bulle.offsetWidth;
  const h = bulle.offsetHeight;
  const navBas = document.querySelector<HTMLElement>('.nav-bas')?.offsetHeight ?? 0;
  let haut = H - h - navBas - 12;
  let gauche = (L - l) / 2;
  if (z && z.hauteur < 150) {
    haut = z.haut < H / 2 ? z.haut + z.hauteur + 14 : z.haut - h - 14;
    gauche = z.gauche + z.largeur / 2 - l / 2;
  }
  bulle.style.top = `${Math.max(8, Math.min(haut, H - h - 8))}px`;
  bulle.style.left = `${Math.max(8, Math.min(gauche, L - l - 8))}px`;
}

export function Tutoriel({ onFin }: { onFin: () => void }) {
  const [n, setN] = useState(0);
  const [zone, setZone] = useState<Zone | null>(null);
  const bulle = useRef<HTMLDivElement>(null);
  const etape = ETAPES[n];
  const dernier = n === ETAPES.length - 1;
  const { etat } = useJeu();
  const club = etat?.managers[MOI]?.club ?? null;
  const contexte: Contexte = {
    mercato: !!etat && mercatoOuvert(etat.jour) !== null,
    jourDeMatch: !!etat && !!club && (prochainMatch(etat, club)?.jour ?? Infinity) <= etat.jour,
    direct: !!matchEnDirect(),
    avantMatch: location.hash.startsWith('#/avant-match'),
  };

  function finir() {
    marquerVu();
    onFin();
  }

  useEffect(() => {
    // pas de changement de page : on mesure la cible sur l'écran actuel
    const mesurer = () => setZone(trouver(etape.cibles));
    // (deux mesures : la bulle et la page finissent parfois de s'afficher)
    const minuteries = [setTimeout(mesurer, 30), setTimeout(mesurer, 300)];
    window.addEventListener('resize', mesurer);
    window.addEventListener('scroll', mesurer);
    return () => {
      minuteries.forEach(clearTimeout);
      window.removeEventListener('resize', mesurer);
      window.removeEventListener('scroll', mesurer);
    };
  }, [n]);

  useLayoutEffect(() => { placer(zone, bulle.current!); });

  useEffect(() => {
    const touche = (ev: KeyboardEvent) => { if (ev.key === 'Escape') finir(); };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, []);

  return (
    <div class={`tuto ${zone ? '' : 'sans-cible'}`}>
      {zone && <div class="tuto-halo" style={{ top: zone.haut - 4, left: zone.gauche - 4, width: zone.largeur + 8, height: zone.hauteur + 8 }} />}
      <div class="tuto-bulle" ref={bulle} role="dialog" aria-modal="true" aria-labelledby="tuto-titre">
        <header>
          <span class="tuto-icone"><etape.Icone size={22} /></span>
          <h2 id="tuto-titre">{etape.titre}</h2>
        </header>
        <p aria-live="polite">{etape.texte(contexte, zone?.cible ?? null)}</p>
        <span class="tuto-points" aria-label={`Étape ${n + 1} sur ${ETAPES.length}`}>
          {ETAPES.map((_, i) => <i key={i} class={i === n ? 'actif' : ''} />)}
        </span>
        <footer>
          <button class="tuto-passer" onClick={finir}>Passer</button>
          {n > 0 && <button class="secondaire petit" onClick={() => setN(n - 1)} aria-label="Étape précédente"><ChevronLeft size={18} /></button>}
          <button class="petit" onClick={() => (dernier ? finir() : setN(n + 1))}>{dernier ? 'C\'est parti' : <>Suivant <ChevronRight size={16} /></>}</button>
        </footer>
      </div>
    </div>
  );
}
