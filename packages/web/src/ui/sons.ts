/**
 * Sons du jeu, générés avec l'API Web Audio (aucun fichier audio) : ambiance de stade, coups de sifflet,
 * cris du public, petits clics d'interface, entrée et musique de victoire des finales.
 *
 * - Le son démarre seulement après un geste de l'utilisateur (règle d'auto-lecture des navigateurs) : le contexte
 *   audio est créé à la demande et relancé à chaque clic / touche tant qu'il est suspendu.
 * - Activé par défaut, à faible volume ; l'interrupteur est mémorisé (localStorage).
 * - Les fonctions ne font rien (sans erreur) si le son est coupé ou indisponible.
 */

const CLE = 'club-manager.sons';
const VOLUME = 0.32;

let ctx: AudioContext | null = null;
let sortie: GainNode | null = null;
let actif = (() => { try { return localStorage.getItem(CLE) !== '0'; } catch { return true; } })();
const ecouteurs = new Set<() => void>();

function creerContexte(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = typeof window !== 'undefined' ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    sortie = ctx.createGain();
    sortie.gain.value = actif ? VOLUME : 0;
    sortie.connect(ctx.destination);
  } catch { ctx = null; }
  return ctx;
}

/** Contexte prêt à jouer, ou null (son coupé, indisponible, ou pas encore autorisé par un geste). */
function pret(): AudioContext | null {
  if (!actif) return null;
  const c = creerContexte();
  if (!c) return null;
  if (c.state === 'suspended') { void c.resume().catch(() => undefined); }
  return c.state === 'running' ? c : null;
}

// Un geste de l'utilisateur débloque l'audio.
if (typeof window !== 'undefined') {
  const debloquer = () => {
    if (!actif) return;
    const c = creerContexte();
    if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, debloquer, { passive: true });
}

export function sonsActifs(): boolean { return actif; }

/** Bascule le son (mémorisé). Renvoie le nouvel état. À appeler depuis un clic : il débloque aussi l'audio. */
export function basculerSons(): boolean {
  actif = !actif;
  try { localStorage.setItem(CLE, actif ? '1' : '0'); } catch { /* stockage indisponible */ }
  const c = creerContexte();
  if (c && sortie) {
    sortie.gain.cancelScheduledValues(c.currentTime);
    sortie.gain.setTargetAtTime(actif ? VOLUME : 0, c.currentTime, 0.05);
    if (actif && c.state === 'suspended') void c.resume().catch(() => undefined);
  }
  if (!actif) ambiance.arreter();
  ecouteurs.forEach((f) => f());
  if (actif) son.clic();
  return actif;
}

/** Être prévenu quand le son est activé ou coupé (pour mettre à jour un bouton). */
export function surChangementSons(f: () => void): () => void {
  ecouteurs.add(f);
  return () => { ecouteurs.delete(f); };
}

// ───────────────────────── Matières sonores ─────────────────────────

let tampons: { blanc: AudioBuffer; rose: AudioBuffer } | null = null;

function bruits(c: AudioContext) {
  if (tampons && tampons.blanc.sampleRate === c.sampleRate) return tampons;
  const n = Math.floor(c.sampleRate * 3);
  const blanc = c.createBuffer(1, n, c.sampleRate);
  const rose = c.createBuffer(1, n, c.sampleRate);
  const b = blanc.getChannelData(0), p = rose.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1; // le hasard est ici sans conséquence : le son n'influence jamais le jeu
    b[i] = w;
    // bruit rose (filtre de Paul Kellet)
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  tampons = { blanc, rose };
  return tampons;
}

function source(c: AudioContext, buf: AudioBuffer, boucle = false): AudioBufferSourceNode {
  const s = c.createBufferSource();
  s.buffer = buf; s.loop = boucle;
  return s;
}

// ───────────────────────── Ambiance du stade (boucle) ─────────────────────────

let amb: { src: AudioBufferSourceNode; filtre: BiquadFilterNode; gain: GainNode } | null = null;

const ambiance = {
  /** Fait vivre la rumeur du public ; `intensite` de 0 (calme) à 1 (grosse occasion). Peut être appelée à chaque image. */
  regler(intensite: number): void {
    const c = pret();
    if (!c || !sortie) return;
    const k = Math.max(0, Math.min(1, intensite));
    if (!amb) {
      const src = source(c, bruits(c).rose, true);
      const filtre = c.createBiquadFilter(); filtre.type = 'bandpass'; filtre.frequency.value = 500; filtre.Q.value = 0.5;
      const gain = c.createGain(); gain.gain.value = 0;
      src.connect(filtre); filtre.connect(gain); gain.connect(sortie);
      src.start();
      amb = { src, filtre, gain };
    }
    const t = c.currentTime;
    amb.filtre.frequency.setTargetAtTime(380 + 1500 * k, t, 0.35);
    amb.filtre.Q.setTargetAtTime(0.5 + 0.5 * k, t, 0.35);
    amb.gain.gain.setTargetAtTime(0.12 + 0.4 * k, t, 0.35);
  },
  arreter(): void {
    if (!amb) return;
    const a = amb;
    amb = null;
    try {
      const c = ctx;
      if (c) a.gain.gain.setTargetAtTime(0, c.currentTime, 0.1);
      setTimeout(() => { try { a.src.stop(); a.src.disconnect(); } catch { /* déjà arrêté */ } }, 600);
    } catch { /* ignoré */ }
  },
};

// ───────────────────────── Effets ponctuels ─────────────────────────

/** Enveloppe simple : montée linéaire puis descente exponentielle. */
function enveloppe(g: GainNode, t: number, pic: number, montee: number, duree: number) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(pic, t + montee);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
}

function coupDeSifflet(c: AudioContext, t: number, duree: number, hauteur = 2900): void {
  if (!sortie) return;
  const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(hauteur, t);
  o.frequency.linearRampToValueAtTime(hauteur * 1.04, t + duree);
  // trille de la bille du sifflet
  const lfo = c.createOscillator(); lfo.frequency.value = 38;
  const prof = c.createGain(); prof.gain.value = 0.45;
  const g = c.createGain(); g.gain.value = 0.5;
  lfo.connect(prof); prof.connect(g.gain);
  const filtre = c.createBiquadFilter(); filtre.type = 'bandpass'; filtre.frequency.value = hauteur; filtre.Q.value = 3;
  const sortieSon = c.createGain();
  enveloppe(sortieSon, t, 0.5, 0.02, duree);
  o.connect(filtre); filtre.connect(g); g.connect(sortieSon); sortieSon.connect(sortie);
  o.start(t); lfo.start(t); o.stop(t + duree + 0.05); lfo.stop(t + duree + 0.05);
}

function rumeur(c: AudioContext, t: number, opts: { duree: number; pic: number; montee: number; f0: number; f1: number; q: number }): void {
  if (!sortie) return;
  const src = source(c, bruits(c).rose, true);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = opts.q;
  f.frequency.setValueAtTime(opts.f0, t);
  f.frequency.exponentialRampToValueAtTime(opts.f1, t + opts.duree);
  const g = c.createGain();
  enveloppe(g, t, opts.pic, opts.montee, opts.duree);
  src.connect(f); f.connect(g); g.connect(sortie);
  src.start(t); src.stop(t + opts.duree + 0.1);
}

function note(c: AudioContext, t: number, f: number, duree: number, pic: number, forme: OscillatorType): void {
  if (!sortie) return;
  const o = c.createOscillator(); o.type = forme; o.frequency.value = f;
  const g = c.createGain();
  enveloppe(g, t, pic, 0.02, duree + 0.08);
  o.connect(g); g.connect(sortie);
  o.start(t); o.stop(t + duree + 0.12);
}

export const son = {
  /** Coup de sifflet : 'court' (faute, arrêt de jeu), 'long' (coup d'envoi), 'triple' (fin de match). */
  sifflet(type: 'court' | 'long' | 'triple' = 'court'): void {
    const c = pret();
    if (!c) return;
    const t = c.currentTime + 0.01;
    if (type === 'triple') { coupDeSifflet(c, t, 0.35); coupDeSifflet(c, t + 0.5, 0.35); coupDeSifflet(c, t + 1.0, 0.9); }
    else if (type === 'long') coupDeSifflet(c, t, 0.8);
    else coupDeSifflet(c, t, 0.4);
  },
  /** Le public explose : but. */
  but(): void {
    const c = pret();
    if (!c) return;
    const t = c.currentTime + 0.01;
    rumeur(c, t, { duree: 4.2, pic: 1.5, montee: 0.35, f0: 700, f1: 1500, q: 0.7 });
    rumeur(c, t + 0.1, { duree: 3.6, pic: 0.8, montee: 0.5, f0: 300, f1: 450, q: 0.9 });
    ambiance.regler(1);
  },
  /** « Ooh » du public : occasion manquée, arrêt, poteau. */
  ooh(): void {
    const c = pret();
    if (!c) return;
    const t = c.currentTime + 0.01;
    rumeur(c, t, { duree: 1.5, pic: 1.0, montee: 0.18, f0: 900, f1: 380, q: 2 });
    rumeur(c, t, { duree: 1.3, pic: 0.5, montee: 0.2, f0: 450, f1: 250, q: 1.5 });
  },
  /** Murmure de désapprobation ou d'agacement du public : faute, carton. */
  murmure(): void {
    const c = pret();
    if (!c) return;
    rumeur(c, c.currentTime + 0.05, { duree: 1.6, pic: 0.6, montee: 0.3, f0: 420, f1: 320, q: 1.2 });
  },
  /** Entrée des équipes (finale) : roulement puis grande clameur. */
  entree(): void {
    const c = pret();
    if (!c) return;
    const t = c.currentTime + 0.01;
    rumeur(c, t, { duree: 4.2, pic: 1.1, montee: 2.6, f0: 280, f1: 1200, q: 0.8 });
    rumeur(c, t + 1.4, { duree: 2.8, pic: 0.7, montee: 1.2, f0: 650, f1: 1000, q: 1.4 });
    [0, 0.55, 1.1, 1.65, 2.05, 2.4].forEach((d) => note(c, t + d, 98, 0.28, 0.7, 'sine'));
  },
  /** Petite musique de victoire (mélodie du jeu) avec la clameur du public. */
  victoire(): void {
    const c = pret();
    if (!c) return;
    const t = c.currentTime + 0.2;
    // [instant, fréquence, durée] : montée en do majeur, réponse, puis accord tenu
    const melodie: [number, number, number][] = [
      [0, 392, 0.16], [0.17, 523.25, 0.16], [0.34, 659.25, 0.16], [0.51, 783.99, 0.42], [0.98, 659.25, 0.16],
      [1.15, 880, 0.3], [1.5, 783.99, 0.3], [1.85, 1046.5, 1.5],
    ];
    for (const [d, f, duree] of melodie) { note(c, t + d, f, duree, 0.32, 'triangle'); note(c, t + d, f / 2, duree, 0.07, 'square'); }
    for (const f of [261.63, 329.63, 392]) note(c, t + 1.85, f, 1.6, 0.14, 'triangle');
    for (const [d, f] of [[0, 130.8], [0.51, 196], [1.15, 174.6], [1.85, 130.8]]) note(c, t + d, f, 0.45, 0.3, 'sine');
    rumeur(c, t, { duree: 5, pic: 0.9, montee: 0.6, f0: 800, f1: 1300, q: 0.8 });
  },
  /** Petit clic d'interface. */
  clic(): void {
    const c = pret();
    if (!c || !sortie) return;
    const t = c.currentTime;
    const o = c.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.05);
    const g = c.createGain();
    enveloppe(g, t, 0.4, 0.004, 0.07);
    o.connect(g); g.connect(sortie);
    o.start(t); o.stop(t + 0.09);
  },
  /** Rumeur du public, de 0 (calme) à 1 (très chaud). Rappelable souvent. */
  ambiance(intensite: number): void { ambiance.regler(intensite); },
  /** Coupe la rumeur (fin de l'écran de match). */
  arreterAmbiance(): void { ambiance.arreter(); },
};
