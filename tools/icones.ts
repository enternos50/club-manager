/**
 * Génère les icônes PNG de l'app (192 et 512 px) sans dépendance : même dessin que public/icone.svg.
 * Usage : npx tsx tools/icones.ts
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

type RGBA = [number, number, number, number];
const FOND: RGBA = [15, 26, 20, 255];
const VERT: RGBA = [31, 157, 85, 255];
const CLAIR: RGBA = [232, 245, 236, 255];

function dansPolygone(x: number, y: number, pts: [number, number][]): boolean {
  let dedans = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

// Écusson : approximation polygonale du chemin SVG (coordonnées sur 512).
const ecusson: [number, number][] = [[256, 70], [412, 122], [412, 260]];
for (let t = 0; t <= 1; t += 0.05) { // courbe droite vers la pointe
  const x = (1 - t) ** 3 * 412 + 3 * (1 - t) ** 2 * t * 412 + 3 * (1 - t) * t * t * 344 + t ** 3 * 256;
  const y = (1 - t) ** 3 * 260 + 3 * (1 - t) ** 2 * t * 350 + 3 * (1 - t) * t * t * 412 + t ** 3 * 446;
  ecusson.push([x, y]);
}
for (let t = 0; t <= 1; t += 0.05) {
  const x = (1 - t) ** 3 * 256 + 3 * (1 - t) ** 2 * t * 168 + 3 * (1 - t) * t * t * 100 + t ** 3 * 100;
  const y = (1 - t) ** 3 * 446 + 3 * (1 - t) ** 2 * t * 412 + 3 * (1 - t) * t * t * 350 + t ** 3 * 260;
  ecusson.push([x, y]);
}
ecusson.push([100, 122]);
const pentagone: [number, number][] = [[256, 214], [298, 244], [282, 292], [230, 292], [214, 244]];

function couleur(x: number, y: number): RGBA {
  // coins arrondis (rayon 96)
  const r = 96;
  const cx = Math.min(Math.max(x, r), 512 - r), cy = Math.min(Math.max(y, r), 512 - r);
  if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return [0, 0, 0, 0];
  if (dansPolygone(x, y, pentagone)) return FOND;
  if ((x - 256) ** 2 + (y - 262) ** 2 <= 86 * 86) return CLAIR;
  if (dansPolygone(x, y, ecusson)) return VERT;
  return FOND;
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf: Buffer): number {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function bloc(type: string, data: Buffer): Buffer {
  const t = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(t));
  return Buffer.concat([len, t, crc]);
}

function png(taille: number): Buffer {
  const ech = 3; // suréchantillonnage 3×3 pour lisser les bords
  const lignes = Buffer.alloc((taille * 4 + 1) * taille);
  for (let py = 0; py < taille; py++) {
    lignes[py * (taille * 4 + 1)] = 0;
    for (let px = 0; px < taille; px++) {
      const s = [0, 0, 0, 0];
      for (let sy = 0; sy < ech; sy++) for (let sx = 0; sx < ech; sx++) {
        const c = couleur(((px + (sx + 0.5) / ech) * 512) / taille, ((py + (sy + 0.5) / ech) * 512) / taille);
        for (let k = 0; k < 3; k++) s[k] += c[k] * c[3] / 255;
        s[3] += c[3];
      }
      const a = s[3] / (ech * ech);
      const o = py * (taille * 4 + 1) + 1 + px * 4;
      for (let k = 0; k < 3; k++) lignes[o + k] = a ? Math.round((s[k] / (ech * ech)) * 255 / a) : 0;
      lignes[o + 3] = Math.round(a);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(taille, 0); ihdr.writeUInt32BE(taille, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloc('IHDR', ihdr), bloc('IDAT', deflateSync(lignes, { level: 9 })), bloc('IEND', Buffer.alloc(0)),
  ]);
}

const dossier = join(import.meta.dirname, '..', 'packages', 'web', 'public');
for (const t of [192, 512]) writeFileSync(join(dossier, `icone-${t}.png`), png(t));
console.log('Icônes écrites dans', dossier);
