/**
 * Buste dessiné d'un joueur, généré à partir de son identifiant : toujours le même pour un joueur donné.
 * Ce ne sont pas les vrais visages : teint, cheveux et barbe sont tirés au hasard (selon la nationalité
 * pour le teint), le maillot est aux couleurs du club.
 */
import type { Joueur } from '@club-manager/engine';

/** Hachage FNV-1a → générateur pseudo-aléatoire simple (mulberry32). */
function hasard(cle: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < cle.length; i++) { h ^= cle.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEINTS = ['#f6d3b8', '#eec29f', '#e0ac85', '#c98f65', '#a8704a', '#8a5636', '#6b3f26', '#4f2d1b'];
const CHEVEUX = { noir: '#17110d', brun: '#3b2616', chatain: '#6a4426', blond: '#c9a25a', roux: '#9c4a1f', gris: '#9a9590' };

const AFRIQUE = ['Senegal', 'Ivory Coast', "Côte d'Ivoire", 'Cameroon', 'Nigeria', 'Ghana', 'Mali', 'DR Congo', 'Congo', 'Guinea', 'Burkina Faso', 'Gabon', 'Angola', 'Togo', 'Benin', 'Gambia', 'Zambia', 'Zimbabwe', 'Kenya', 'Guinea-Bissau', 'Cape Verde', 'Cape Verde Islands', 'Equatorial Guinea', 'Central African Republic', 'Sierra Leone', 'Liberia', 'Mozambique', 'South Africa', 'Haiti', 'Jamaica', 'Martinique', 'Guadeloupe', 'Comoros', 'Madagascar', 'Chad', 'Niger', 'Ethiopia', 'Uganda', 'Tanzania', 'Sudan', 'Burundi', 'Rwanda', 'Mauritania', 'Suriname', 'Curacao', 'Trinidad & Tobago'];
const MAGHREB = ['Morocco', 'Algeria', 'Tunisia', 'Egypt', 'Libya', 'Turkey', 'Türkiye', 'Iran', 'Iraq', 'Syria', 'Lebanon', 'Saudi Arabia', 'Israel', 'Albania', 'Kosovo', 'Georgia', 'Armenia', 'Azerbaijan'];
const SUD = ['Brazil', 'Colombia', 'Ecuador', 'Venezuela', 'Peru', 'Paraguay', 'Uruguay', 'Argentina', 'Chile', 'Mexico', 'Bolivia', 'Costa Rica', 'Honduras', 'Panama', 'Portugal', 'Spain', 'Italy', 'Greece', 'Cyprus', 'United States', 'Canada'];
const ASIE = ['Japan', 'Korea Republic', 'South Korea', 'China PR', 'China', 'Vietnam', 'Thailand', 'Indonesia', 'Philippines', 'Uzbekistan'];

/** Teint (indice dans TEINTS) selon la nationalité, avec de la diversité partout. */
function teint(nat: string, r: () => number): number {
  const x = r();
  if (AFRIQUE.includes(nat)) return 5 + Math.floor(r() * 3) - (x < 0.15 ? 2 : 0);
  if (MAGHREB.includes(nat)) return 2 + Math.floor(r() * 3);
  if (ASIE.includes(nat)) return 1 + Math.floor(r() * 2);
  if (SUD.includes(nat)) return x < 0.25 ? 5 + Math.floor(r() * 3) : 1 + Math.floor(r() * 4);
  // reste de l'Europe et autres : majoritairement clair, avec une part de joueurs aux origines diverses
  return x < 0.22 ? 4 + Math.floor(r() * 4) : x < 0.35 ? 2 + Math.floor(r() * 2) : Math.floor(r() * 2);
}

export interface Apparence {
  peau: string; cheveux: string; coupe: number; barbe: number; sourcils: string;
}

export function apparence(j: Joueur): Apparence {
  const r = hasard(j.id);
  const t = Math.max(0, Math.min(TEINTS.length - 1, teint(j.nationalite, r)));
  const fonce = t >= 4;
  let cheveux = fonce ? (r() < 0.9 ? CHEVEUX.noir : CHEVEUX.brun)
    : [CHEVEUX.noir, CHEVEUX.brun, CHEVEUX.brun, CHEVEUX.chatain, CHEVEUX.chatain, CHEVEUX.blond, CHEVEUX.roux][Math.floor(r() * (t <= 1 ? 7 : 4))];
  if (j.age >= 33 && r() < 0.35) cheveux = CHEVEUX.gris;
  // coupes 0-7 ; les cheveux crépus (afro, frisés) surtout pour les teints foncés
  const coupe = fonce ? [0, 1, 2, 3, 3, 4, 6, 7][Math.floor(r() * 8)] : [0, 0, 1, 2, 5, 5, 6, 7][Math.floor(r() * 8)];
  const barbe = j.age < 20 ? (r() < 0.8 ? 0 : 1) : [0, 0, 1, 1, 2, 3][Math.floor(r() * 6)];
  return { peau: TEINTS[t], cheveux, coupe, barbe, sourcils: cheveux === CHEVEUX.gris ? '#5a554f' : cheveux };
}

function assombrir(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

/** Coupe de cheveux, dessinée au-dessus du crâne (tête centrée en 50,42, rayons 17 × 20). */
function Coupe({ n, c }: { n: number; c: string }) {
  switch (n) {
    case 0: // courte
      return <path d="M33 40 Q32 21 50 20 Q68 21 67 40 Q64 29 50 28 Q36 29 33 40Z" fill={c} />;
    case 1: // rasée
      return <path d="M34 37 Q34 23 50 22 Q66 23 66 37 Q62 28 50 27 Q38 28 34 37Z" fill={c} opacity=".75" />;
    case 2: // frisée courte
      return <g fill={c}>{[36, 42, 48, 54, 60, 64].map((x, i) => <circle key={i} cx={x} cy={i % 2 ? 24 : 26} r="6" />)}<path d="M33 38 Q33 26 50 25 Q67 26 67 38 Q62 31 50 31 Q38 31 33 38Z" /></g>;
    case 3: // afro
      return <path d="M29 42 Q24 14 50 12 Q76 14 71 42 Q68 30 50 29 Q32 30 29 42Z" fill={c} />;
    case 4: // dégradé + dessus
      return <g fill={c}><path d="M35 34 Q36 17 50 17 Q64 17 65 34 Q60 25 50 25 Q40 25 35 34Z" /><path d="M33 42 Q33 33 36 31 L36 40Z" opacity=".6" /><path d="M67 42 Q67 33 64 31 L64 40Z" opacity=".6" /></g>;
    case 5: // raie sur le côté
      return <path d="M32 42 Q30 19 52 18 Q70 20 68 40 Q66 27 56 26 Q46 30 36 30 Q33 34 32 42Z" fill={c} />;
    case 6: // mi-longs
      return <path d="M31 52 Q27 18 50 17 Q73 18 69 52 L66 52 Q67 30 50 28 Q33 30 34 52Z" fill={c} />;
    default: // crâne rasé : rien
      return null;
  }
}

function Barbe({ n, c }: { n: number; c: string }) {
  if (n === 0) return null;
  if (n === 1) return <path d="M35 46 Q36 62 50 63 Q64 62 65 46 Q62 57 50 58 Q38 57 35 46Z" fill={c} opacity=".35" />;
  if (n === 2) return <path d="M34 44 Q35 64 50 65 Q65 64 66 44 Q63 56 56 55 Q50 53 44 55 Q37 56 34 44Z" fill={c} />;
  // bouc et moustache
  return <g fill={c}><path d="M45 56 Q50 54 55 56 Q55 64 50 65 Q45 64 45 56Z" /><path d="M44 51 Q50 49 56 51 L55 53 Q50 51.5 45 53Z" /></g>;
}

/** Buste en SVG. `couleurs` = maillot (couleur principale, secondaire). */
export function Buste({ joueur, couleurs, taille = 64, fond }: { joueur: Joueur; couleurs: [string, string]; taille?: number; fond?: string }) {
  const a = apparence(joueur);
  const ombre = assombrir(a.peau, 0.85);
  const [c1, c2] = couleurs;
  const gardien = joueur.ligne === 'G';
  const maillot = gardien ? '#e8b923' : c1;
  const col = gardien ? '#1b1b1b' : c2;
  return (
    <svg class="buste" width={taille} height={taille} viewBox="0 0 100 100" aria-hidden="true">
      {fond && <circle cx="50" cy="50" r="50" fill={fond} />}
      {/* épaules et maillot */}
      <path d="M12 100 Q14 74 36 70 L64 70 Q86 74 88 100Z" fill={maillot} />
      <path d="M12 100 Q14 74 36 70 L40 70 Q30 80 28 100Z" fill={assombrir(maillot.startsWith('#') ? maillot : '#888888', 0.85)} />
      <path d="M40 69 L50 80 L60 69 L56 68 L50 74 L44 68Z" fill={col} />
      {/* cou */}
      <path d="M43 56 L57 56 L58 70 Q50 75 42 70Z" fill={ombre} />
      {/* oreilles et tête */}
      <ellipse cx="33" cy="43" rx="3.5" ry="5" fill={ombre} />
      <ellipse cx="67" cy="43" rx="3.5" ry="5" fill={ombre} />
      <ellipse cx="50" cy="42" rx="17" ry="20" fill={a.peau} />
      <Coupe n={a.coupe} c={a.cheveux} />
      <Barbe n={a.barbe} c={a.cheveux} />
      {/* visage */}
      <path d="M40 37 Q43 35 46 37" stroke={a.sourcils} stroke-width="1.8" fill="none" stroke-linecap="round" />
      <path d="M54 37 Q57 35 60 37" stroke={a.sourcils} stroke-width="1.8" fill="none" stroke-linecap="round" />
      <ellipse cx="43.5" cy="41.5" rx="1.8" ry="2" fill="#1d1612" />
      <ellipse cx="56.5" cy="41.5" rx="1.8" ry="2" fill="#1d1612" />
      <path d="M50 43 Q48.5 48 50.5 49" stroke={assombrir(a.peau, 0.72)} stroke-width="1.3" fill="none" stroke-linecap="round" />
      <path d="M45.5 53 Q50 55.5 54.5 53" stroke={assombrir(a.peau, 0.55)} stroke-width="1.5" fill="none" stroke-linecap="round" />
    </svg>
  );
}
