/**
 * Trophées dessinés pour le jeu : des formes inventées, une par compétition (aucune copie des trophées réels).
 * `comp` est l'identifiant de la compétition ; tout autre identifiant (championnat) donne le bouclier de champion.
 */
import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';

type Metal = 'or' | 'argent' | 'cuivre' | 'emeraude';

/** Du plus clair au plus sombre. */
const METAUX: Record<Metal, [string, string, string]> = {
  or: ['#fff3bd', '#f2c33c', '#9c6c0c'],
  argent: ['#ffffff', '#c3d0e2', '#69778f'],
  cuivre: ['#ffe0bd', '#e8873a', '#8a3d0b'],
  emeraude: ['#d6ffe2', '#35c871', '#0c6335'],
};

/** Étoile à cinq branches centrée en (x, y). */
function etoile(x: number, y: number, r: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2, k = i % 2 ? r * 0.45 : r;
    return `${i ? 'L' : 'M'}${(x + Math.cos(a) * k).toFixed(1)} ${(y + Math.sin(a) * k).toFixed(1)}`;
  }).join(' ') + 'Z';
}

interface Dessin { metal: Metal; corps: (m: string, d: [string, string, string]) => ComponentChildren }

const DESSINS: Record<string, Dessin> = {
  // Ballon d'Or (dessin du jeu) : un ballon d'or étoilé, soulevé par deux ailes de laurier
  BDOR: {
    metal: 'or',
    corps: (m, d) => (
      <>
        {[-1, 1].map((c) => (
          <g key={c} transform={c < 0 ? undefined : 'translate(100 0) scale(-1 1)'}>
            <path d="M47 106 C22 96 9 70 14 40 C20 62 30 76 46 86 Z" fill={m} />
            {[[18, 52, -28], [21, 66, -42], [29, 79, -54], [39, 89, -66]].map(([x, y, a]) => (
              <ellipse key={y} cx={x - 5} cy={y - 4} rx="4" ry="9" fill={m} stroke={d[2]} stroke-width=".7" transform={`rotate(${a} ${x - 5} ${y - 4})`} />
            ))}
          </g>
        ))}
        <path d="M45 106 L47 76 H53 L55 106 Z" fill={m} />
        <circle cx="50" cy="50" r="27" fill={m} />
        <path d="M50 39 L61 47 L57 60 H43 L39 47 Z" fill={d[2]} opacity=".85" />
        <path d="M50 39 V24 M61 47 L75 43 M57 60 L66 72 M43 60 L34 72 M39 47 L25 43" stroke={d[2]} stroke-width="1.4" fill="none" />
        <ellipse cx="41" cy="35" rx="7" ry="4" fill="#fff" opacity=".55" transform="rotate(-35 41 35)" />
        <path d={etoile(50, 11, 9)} fill={m} />
      </>
    ),
  },
  // Ligue des champions : un globe étoilé porté par trois lames d'argent
  LDC: {
    metal: 'argent',
    corps: (m, d) => (
      <>
        <path d="M44 106 C20 86 16 60 26 36 C28 58 36 78 50 92 Z" fill={m} />
        <path d="M56 106 C80 86 84 60 74 36 C72 58 64 78 50 92 Z" fill={m} />
        <path d="M46 106 L48 54 L52 54 L54 106 Z" fill={m} />
        <circle cx="50" cy="34" r="21" fill={m} />
        <path d="M29 34 Q50 45 71 34 M50 13 Q34 34 50 55 M50 13 Q66 34 50 55" fill="none" stroke={d[2]} stroke-width="1.2" opacity=".55" />
        <path d={etoile(50, 34, 10)} fill="#33409c" />
      </>
    ),
  },
  // Ligue Europa : une flamme de cuivre qui jaillit d'une coupelle
  LE: {
    metal: 'cuivre',
    corps: (m, d) => (
      <>
        <path d="M50 4 C66 24 52 32 66 46 C70 40 70 36 69 31 C84 48 82 74 50 80 C20 76 18 50 34 34 C34 44 37 48 42 50 C34 30 52 24 50 4 Z" fill={m} />
        <path d="M51 38 C62 52 66 70 50 76 C36 72 36 60 44 50 C44 60 48 62 50 62 C47 52 53 48 51 38 Z" fill={d[0]} opacity=".85" />
        <path d="M24 78 H76 Q70 92 56 94 L54 106 H46 L44 94 Q30 92 24 78 Z" fill={m} />
        <path d="M27 82 H73" stroke={d[2]} stroke-width="2" />
      </>
    ),
  },
  // Ligue Conférence : un anneau de feuilles émeraude autour d'un ballon
  LC: {
    metal: 'emeraude',
    corps: (m, d) => (
      <>
        {Array.from({ length: 14 }, (_, k) => {
          // deux branches symétriques, ouvertes en bas
          const cote = k < 7 ? -1 : 1, a = cote * (12 + (k % 7) * 21);
          return <ellipse key={k} cx="50" cy="13" rx="5.5" ry="12" fill={m} stroke={d[2]} stroke-width=".8" transform={`rotate(${a} 50 46) rotate(${cote * 32} 50 13)`} />;
        })}
        <circle cx="50" cy="46" r="19" fill={m} />
        <path d="M50 37 L59 43 L55.5 53 H44.5 L41 43 Z" fill={d[2]} />
        <path d="M50 37 V27 M59 43 L68 40 M55.5 53 L62 61 M44.5 53 L38 61 M41 43 L32 40" stroke={d[2]} stroke-width="1.5" />
        <path d="M46 78 H54 L57 106 H43 Z" fill={m} />
      </>
    ),
  },
  // Coupe de France : une large vasque d'or nouée d'un ruban tricolore
  CDF: {
    metal: 'or',
    corps: (m, d) => (
      <>
        <path d="M8 30 H92 Q88 62 56 68 L54 92 Q56 100 66 106 H34 Q44 100 46 92 L44 68 Q12 62 8 30 Z" fill={m} />
        <ellipse cx="50" cy="30" rx="42" ry="7" fill={d[2]} />
        <ellipse cx="50" cy="29" rx="37" ry="4.5" fill={d[1]} />
        <path d="M18 44 Q50 54 82 44" fill="none" stroke={d[0]} stroke-width="2" />
        <path d="M42 70 L30 98 L36 96 L40 101 L47 74 Z" fill="#2c5fd0" />
        <path d="M58 70 L70 98 L64 96 L60 101 L53 74 Z" fill="#e0413c" />
        <circle cx="50" cy="72" r="7" fill="#ffffff" stroke={d[2]} stroke-width="1.5" />
      </>
    ),
  },
  // FA Cup : un calice d'argent à pans coupés et anses en équerre
  FAC: {
    metal: 'argent',
    corps: (m, d) => (
      <>
        <path d="M30 28 H12 V54 L33 62 L33 55 L19 49 V35 H31 Z M70 28 H88 V54 L67 62 L67 55 L81 49 V35 H69 Z" fill={m} />
        <path d="M28 18 H72 L68 60 L58 74 H42 L32 60 Z" fill={m} />
        <path d="M42 18 L44 74 M58 18 L56 74" stroke={d[2]} stroke-width="1" opacity=".5" />
        <rect x="25" y="12" width="50" height="7" rx="2" fill={m} stroke={d[2]} stroke-width="1" />
        <path d="M45 74 H55 V92 L66 106 H34 L45 92 Z" fill={m} />
        <path d={etoile(50, 42, 9)} fill="#b8323a" />
      </>
    ),
  },
  // Copa del Rey : une coupe élancée surmontée d'une couronne
  CDR: {
    metal: 'or',
    corps: (m, d) => (
      <>
        <path d="M30 34 L26 8 L38 20 L50 4 L62 20 L74 8 L70 34 Z" fill={m} />
        <circle cx="26" cy="8" r="3.5" fill="#c4283a" /><circle cx="50" cy="4.5" r="3.5" fill="#c4283a" /><circle cx="74" cy="8" r="3.5" fill="#c4283a" />
        <path d="M30 38 H70 Q70 70 54 82 L53 94 L64 106 H36 L47 94 L46 82 Q30 70 30 38 Z" fill={m} />
        <path d="M31 47 H69 L68 57 H32 Z" fill="#c4283a" />
        <path d="M30 42 Q10 46 22 62 Q28 69 38 70 M70 42 Q90 46 78 62 Q72 69 62 70" fill="none" stroke={d[1]} stroke-width="4" stroke-linecap="round" />
      </>
    ),
  },
  // Coppa Italia : deux rubans en spirale portant un ballon d'or
  CI: {
    metal: 'or',
    corps: (m, d) => (
      <>
        <path d="M36 106 C30 82 70 76 66 54 C64 44 56 42 52 40 L58 36 C72 40 78 52 74 62 C66 82 42 84 48 106 Z" fill="#2f9e5b" />
        <path d="M64 106 C70 82 30 76 34 54 C36 44 44 42 48 40 L42 36 C28 40 22 52 26 62 C34 82 58 84 52 106 Z" fill="#d6453f" />
        <path d="M47 106 L48 38 H52 L53 106 Z" fill="#f4f4f4" />
        <circle cx="50" cy="23" r="18" fill={m} />
        <path d="M50 14 L58 20 L55 30 H45 L42 20 Z" fill={d[2]} />
        <path d="M50 14 V5 M58 20 L67 17 M55 30 L61 38 M45 30 L39 38 M42 20 L33 17" stroke={d[2]} stroke-width="1.4" />
      </>
    ),
  },
  // DFB-Pokal : un hanap à facettes cerclé de noir et de rouge
  DFB: {
    metal: 'or',
    corps: (m, d) => (
      <>
        <path d="M24 14 H76 L82 34 L68 70 H32 L18 34 Z" fill={m} />
        <path d="M24 14 L34 34 L50 14 L66 34 L76 14 M18 34 H82 M34 34 L40 70 M66 34 L60 70 M34 34 L50 70 L66 34" fill="none" stroke={d[2]} stroke-width="1" opacity=".6" />
        <rect x="29" y="70" width="42" height="8" fill="#16181d" />
        <rect x="33" y="78" width="34" height="4" fill="#c4283a" />
        <path d="M42 82 H58 L55 94 L68 106 H32 L45 94 Z" fill={m} />
      </>
    ),
  },
};

/** Championnats : un bouclier de champion, à la teinte du pays. */
const TEINTES_LIGUE: Record<string, string> = {
  L1: '#2c5fd0', L2: '#2c5fd0', PL: '#6a35b8', CH: '#6a35b8', LIGA: '#c4283a', LIGA2: '#c4283a', SA: '#12806a', SB: '#12806a', BL: '#a81f24', BL2: '#a81f24',
};
function bouclier(comp: string): Dessin {
  const division2 = ['L2', 'CH', 'LIGA2', 'SB', 'BL2'].includes(comp);
  return {
    metal: division2 ? 'argent' : 'or',
    corps: (m, d) => (
      <>
        <path d="M14 10 H86 V50 C86 76 68 90 50 98 C32 90 14 76 14 50 Z" fill={m} />
        <path d="M22 18 H78 V50 C78 70 64 82 50 89 C36 82 22 70 22 50 Z" fill={TEINTES_LIGUE[comp] ?? '#0c6b78'} stroke={d[2]} stroke-width="1.5" />
        <path d={etoile(50, 48, 19)} fill={m} />
        <path d="M44 97 H56 L60 106 H40 Z" fill={m} />
      </>
    ),
  };
}

export function Trophee({ comp, taille = 96, titre }: { comp: string; taille?: number; titre?: string }) {
  const id = useId();
  const dessin = DESSINS[comp] ?? bouclier(comp);
  const d = METAUX[dessin.metal];
  return (
    <svg class="trophee" width={taille} height={taille * 1.3} viewBox="0 0 100 130" role={titre ? 'img' : undefined} aria-label={titre} aria-hidden={titre ? undefined : 'true'}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stop-color={d[2]} /><stop offset=".32" stop-color={d[0]} /><stop offset=".62" stop-color={d[1]} /><stop offset="1" stop-color={d[2]} />
        </linearGradient>
      </defs>
      {dessin.corps(`url(#${id})`, d)}
      {/* socle commun */}
      <path d="M30 106 H70 L74 120 H26 Z" fill="#14242b" stroke="rgba(255,255,255,.18)" />
      <rect x="22" y="120" width="56" height="8" rx="2" fill="#0a151a" />
      <rect x="39" y="110" width="22" height="6" rx="1.5" fill={d[1]} />
    </svg>
  );
}
