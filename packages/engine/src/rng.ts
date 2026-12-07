/**
 * Générateur pseudo-aléatoire déterministe.
 *
 * Principe : chaque tirage est fait dans un « flux » dérivé de la graine de la partie
 * et d'un contexte (ex. ["match", matchId]). Le résultat ne dépend donc pas de l'ordre
 * dans lequel les commandes ou les calculs sont exécutés : indispensable pour que le
 * serveur, les tests et un rechargement de sauvegarde donnent exactement la même suite.
 */

export type Cle = string | number;

/** Hachage cyrb128 → 4 entiers 32 bits. */
function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** Hachage simple d'une chaîne vers un entier 32 bits non signé. */
export function hacher(...parties: Cle[]): number {
  return cyrb128(parties.join('|'))[0];
}

export class Rng {
  private a: number; private b: number; private c: number; private d: number;

  constructor(graine: Cle, ...cles: Cle[]) {
    [this.a, this.b, this.c, this.d] = cyrb128([graine, ...cles].join('|'));
    for (let i = 0; i < 12; i++) this.suivant();
  }

  /** sfc32 : réel dans [0, 1[. */
  suivant(): number {
    this.a >>>= 0; this.b >>>= 0; this.c >>>= 0; this.d >>>= 0;
    let t = (this.a + this.b) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.d = (this.d + 1) | 0;
    t = (t + this.d) | 0;
    this.c = (this.c + t) | 0;
    return (t >>> 0) / 4294967296;
  }

  /** Entier dans [min, max] (bornes incluses). */
  entier(min: number, max: number): number {
    return min + Math.floor(this.suivant() * (max - min + 1));
  }

  reel(min: number, max: number): number {
    return min + this.suivant() * (max - min);
  }

  chance(p: number): boolean {
    return this.suivant() < p;
  }

  /** Loi normale (Box-Muller). */
  normal(moyenne = 0, ecart = 1): number {
    let u = 0;
    while (u === 0) u = this.suivant();
    const v = this.suivant();
    return moyenne + ecart * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Loi log-normale paramétrée par sa médiane et sigma. */
  logNormale(mediane: number, sigma: number): number {
    return mediane * Math.exp(this.normal(0, sigma));
  }

  /** Loi de Poisson (méthode de Knuth, adaptée aux petits lambda). */
  poisson(lambda: number): number {
    const l = Math.exp(-lambda);
    let k = 0, p = 1;
    do { k++; p *= this.suivant(); } while (p > l);
    return k - 1;
  }

  choisir<T>(liste: readonly T[]): T {
    return liste[Math.floor(this.suivant() * liste.length)];
  }

  /** Choix pondéré ; renvoie l'indice. */
  indicePondere(poids: readonly number[]): number {
    let total = 0;
    for (const p of poids) total += Math.max(0, p);
    if (total <= 0) return Math.floor(this.suivant() * poids.length);
    let x = this.suivant() * total;
    for (let i = 0; i < poids.length; i++) {
      x -= Math.max(0, poids[i]);
      if (x < 0) return i;
    }
    return poids.length - 1;
  }

  choisirPondere<T>(liste: readonly T[], poids: (x: T) => number): T {
    return liste[this.indicePondere(liste.map(poids))];
  }

  melanger<T>(liste: T[]): T[] {
    for (let i = liste.length - 1; i > 0; i--) {
      const j = Math.floor(this.suivant() * (i + 1));
      [liste[i], liste[j]] = [liste[j], liste[i]];
    }
    return liste;
  }
}

/** Raccourci : flux dérivé de la graine de la partie et d'un contexte. */
export function rng(graine: Cle, ...cles: Cle[]): Rng {
  return new Rng(graine, ...cles);
}

export function borner(x: number, min: number, max: number): number {
  return x < min ? min : x > max ? max : x;
}
