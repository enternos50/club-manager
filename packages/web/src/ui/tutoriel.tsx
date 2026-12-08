/**
 * Premiers pas : quelques bulles qui ouvrent chaque écran et entourent ce qu'il faut toucher.
 * Montré une fois (mémorisé dans le navigateur), relançable depuis le menu.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeftRight, ChevronLeft, ChevronRight, ClipboardList, House, Play, Users } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { aller } from './routeur';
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

interface Etape {
  ecran: string;
  Icone: LucideIcon;
  titre: string;
  texte: string;
  /** précision ajoutée sur téléphone */
  mobile?: string;
  /** éléments à entourer : le premier visible gagne (ordinateur puis téléphone) */
  cibles: string[];
}

const onglet = (id: string) => [`.nav-haut a[href="#/${id}"]`, `.nav-bas a[href="#/${id}"]`, '.nav-bas button'];

const ETAPES: Etape[] = [
  { ecran: 'tableau', Icone: House, titre: 'Ton bureau', cibles: ['.tuile-match', '.apm'],
    texte: 'Tout part d\'ici. Quand quelque chose t\'attend (offre, blessure, contrat…), le bloc « À ne pas manquer » apparaît près du prochain match : touche une carte pour t\'en occuper.' },
  { ecran: 'effectif', Icone: Users, titre: 'Ton effectif', cibles: onglet('effectif'),
    texte: 'Tes joueurs, leur forme et leur contrat. Touche un joueur pour ouvrir sa fiche.' },
  { ecran: 'tactique', Icone: ClipboardList, titre: 'La tactique', cibles: onglet('tactique'), mobile: ' Tu la retrouves dans « Plus ».',
    texte: 'Choisis ta formation, ton style et tes titulaires. Tu pourras aussi changer pendant le match.' },
  { ecran: 'mercato', Icone: ArrowLeftRight, titre: 'Le mercato', cibles: onglet('mercato'),
    texte: 'Cherche des joueurs, fais une offre et négocie en direct. Les offres reçues pour les tiens arrivent ici aussi.' },
  { ecran: 'tableau', Icone: Play, titre: 'Avancer le temps', cibles: ['.barre-haut .avancer', '.barre-haut .continuer'],
    texte: '« Continuer » va jusqu\'au prochain match. Pendant le mercato, choisis « 1 jour » ou « 1 semaine ». Le jeu s\'arrête quand on a besoin de toi.' },
];

interface Zone { haut: number; gauche: number; largeur: number; hauteur: number }

function trouver(selecteurs: string[]): Zone | null {
  for (const s of selecteurs) {
    const r = document.querySelector(s)?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) return { haut: r.top, gauche: r.left, largeur: r.width, hauteur: r.height };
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

  function finir() {
    marquerVu();
    aller('tableau', true);
    onFin();
  }

  useEffect(() => {
    aller(etape.ecran, true);
    const mesurer = () => setZone(trouver(etape.cibles));
    // l'écran demandé doit d'abord s'afficher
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
        <p aria-live="polite">{etape.texte}{etape.mobile && <span class="seul-mobile">{etape.mobile}</span>}</p>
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
