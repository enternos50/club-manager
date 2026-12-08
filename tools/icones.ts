/**
 * Génère les icônes PNG de l'app (192, 512 et maskable 512 px) sans dépendance : même dessin que public/icone.svg.
 * Usage : npx tsx tools/icones.ts
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

type RGBA = [number, number, number, number];
const FOND: RGBA = [6, 34, 43, 255];
const TURQUOISE: RGBA = [25, 211, 197, 255];
const CLAIR: RGBA = [232, 251, 255, 255];
const OR: RGBA = [255, 200, 87, 255];

type Point = [number, number];

function distanceSegment(x: number, y: number, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax, dy = by - ay;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

// Logo « Rond central » (coordonnées sur 512) : le C est le rond central, ouvert à droite.
const HAUT_C: Point = [370, 138], BAS_C: Point = [370, 374];
const OUVERTURE = Math.atan2(118, 114);
const LETTRE_M: Point[] = [[188, 326], [188, 190], [256, 270], [324, 190], [324, 326]];

function couleur(x: number, y: number, rayonCoins: number): RGBA {
  const cx = Math.min(Math.max(x, rayonCoins), 512 - rayonCoins), cy = Math.min(Math.max(y, rayonCoins), 512 - rayonCoins);
  if ((x - cx) ** 2 + (y - cy) ** 2 > rayonCoins * rayonCoins) return [0, 0, 0, 0];
  if (LETTRE_M.slice(1).some((p, i) => distanceSegment(x, y, LETTRE_M[i], p) <= 21)) return CLAIR;
  const dArc = Math.abs(Math.atan2(y - 256, x - 256)) >= OUVERTURE
    ? Math.abs(Math.hypot(x - 256, y - 256) - 164)
    : Math.min(Math.hypot(x - HAUT_C[0], y - HAUT_C[1]), Math.hypot(x - BAS_C[0], y - BAS_C[1]));
  if (dArc <= 30) return TURQUOISE;
  if (Math.hypot(x - 420, y - 256) <= 30) return OR;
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

function png(taille: number, rayonCoins: number): Buffer {
  const ech = 3; // suréchantillonnage 3×3 pour lisser les bords
  const lignes = Buffer.alloc((taille * 4 + 1) * taille);
  for (let py = 0; py < taille; py++) {
    lignes[py * (taille * 4 + 1)] = 0;
    for (let px = 0; px < taille; px++) {
      const s = [0, 0, 0, 0];
      for (let sy = 0; sy < ech; sy++) for (let sx = 0; sx < ech; sx++) {
        const c = couleur(((px + (sx + 0.5) / ech) * 512) / taille, ((py + (sy + 0.5) / ech) * 512) / taille, rayonCoins);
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
for (const t of [192, 512]) writeFileSync(join(dossier, `icone-${t}.png`), png(t, 112));
// version « maskable » : fond plein, le système découpe lui-même la forme
writeFileSync(join(dossier, 'icone-maskable-512.png'), png(512, 0));
console.log('Icônes écrites dans', dossier);
