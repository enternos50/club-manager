/**
 * Construit data/base-2025-26.json à partir du fichier public players_clean.json
 * (dépôt GitHub BabaProMessi/fc26-players, EA FC 26).
 *
 * Usage : npm run data            (télécharge le fichier si absent de data/raw/)
 *         npm run data -- <chemin vers players_clean.json>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EUROPE_2025, GROUPES, INVITES, type LigneClub } from './clubs.ts';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const URL_SOURCE = 'https://raw.githubusercontent.com/BabaProMessi/fc26-players/main/players_clean.json';

type Ligne = 'G' | 'D' | 'M' | 'A';
const LIGNE_POSTE: Record<string, Ligne> = {
  GK: 'G', CB: 'D', LB: 'D', RB: 'D', LWB: 'D', RWB: 'D',
  CDM: 'M', CM: 'M', CAM: 'M', LM: 'M', RM: 'M',
  ST: 'A', CF: 'A', LW: 'A', RW: 'A',
};
const MINIMUM: Record<Ligne, number> = { G: 2, D: 6, M: 5, A: 4 };
const MAXIMUM: Record<Ligne, number> = { G: 3, D: 9, M: 9, A: 6 };
const TAILLE_EFFECTIF = 24;

interface Brut {
  short_name: string; long_name: string; player_positions: string; overall: number; age: number;
  league_name: string; club_name: string; nationality_name: string;
}

interface JoueurBase {
  nom: string; nomComplet: string; nationalite: string; age: number; note: number;
  postes: string[]; ligne: Ligne; clubId: string | null;
}

export function slug(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function chargerSource(chemin?: string): Promise<Brut[]> {
  const local = chemin ?? join(RACINE, 'data/raw/players_clean.json');
  if (!existsSync(local)) {
    console.log(`Téléchargement de ${URL_SOURCE}…`);
    const rep = await fetch(URL_SOURCE);
    if (!rep.ok) throw new Error(`Téléchargement impossible (${rep.status})`);
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, await rep.text());
  }
  return JSON.parse(readFileSync(local, 'utf8')) as Brut[];
}

function versJoueur(b: Brut, clubId: string | null): JoueurBase {
  const postes = b.player_positions.split(',').map((p) => p.trim()).filter((p) => p in LIGNE_POSTE);
  return {
    nom: b.short_name, nomComplet: b.long_name, nationalite: b.nationality_name, age: b.age,
    note: b.overall, postes, ligne: LIGNE_POSTE[postes[0] ?? 'CM'], clubId,
  };
}

/** Sélectionne ~24 joueurs en respectant les minimums par ligne ; renvoie aussi les manques. */
export function selectionner(joueurs: JoueurBase[]): { retenus: JoueurBase[]; manques: Record<Ligne, number> } {
  const tri = [...joueurs].sort((a, b) => b.note - a.note || a.age - b.age);
  const parLigne = (l: Ligne, liste: JoueurBase[]) => liste.filter((j) => j.ligne === l);
  // Réaffectation : un joueur polyvalent peut combler un manque si sa ligne a du surplus.
  for (const l of ['G', 'D', 'M', 'A'] as Ligne[]) {
    let manque = MINIMUM[l] - parLigne(l, tri).length;
    if (manque <= 0 || l === 'G') continue;
    for (const j of tri) {
      if (manque <= 0) break;
      if (j.ligne === l || j.ligne === 'G') continue;
      const secondaire = j.postes.slice(1).some((p) => LIGNE_POSTE[p] === l);
      if (secondaire && parLigne(j.ligne, tri).length > MINIMUM[j.ligne]) { j.ligne = l; manque--; }
    }
  }
  const retenus: JoueurBase[] = [];
  const manques: Record<Ligne, number> = { G: 0, D: 0, M: 0, A: 0 };
  for (const l of ['G', 'D', 'M', 'A'] as Ligne[]) {
    const dispo = parLigne(l, tri).slice(0, MINIMUM[l]);
    retenus.push(...dispo);
    manques[l] = MINIMUM[l] - dispo.length;
  }
  const places = TAILLE_EFFECTIF - retenus.length - Object.values(manques).reduce((a, b) => a + b, 0);
  let ajoutes = 0;
  for (const j of tri) {
    if (ajoutes >= places) break;
    if (retenus.includes(j)) continue;
    if (retenus.filter((r) => r.ligne === j.ligne).length >= MAXIMUM[j.ligne]) continue;
    retenus.push(j); ajoutes++;
  }
  return { retenus, manques };
}

const NOMS_COMPETITIONS: Record<string, { nom: string; pays: string; division: 1 | 2 }> = {
  L1: { nom: 'Ligue 1', pays: 'FRA', division: 1 },
  PL: { nom: 'Premier League', pays: 'ENG', division: 1 },
  LIGA: { nom: 'LaLiga', pays: 'ESP', division: 1 },
  SA: { nom: 'Serie A', pays: 'ITA', division: 1 },
  BL: { nom: 'Bundesliga', pays: 'GER', division: 1 },
  L2: { nom: 'Ligue 2', pays: 'FRA', division: 2 },
  CH: { nom: 'Championship', pays: 'ENG', division: 2 },
  LIGA2: { nom: 'LaLiga 2', pays: 'ESP', division: 2 },
  SB: { nom: 'Serie B', pays: 'ITA', division: 2 },
  BL2: { nom: '2. Bundesliga', pays: 'GER', division: 2 },
};

async function main() {
  const source = await chargerSource(process.argv[2]);
  const parClub = new Map<string, Brut[]>();
  for (const b of source) {
    const cle = b.club_name ?? '';
    if (!parClub.has(cle)) parClub.set(cle, []);
    parClub.get(cle)!.push(b);
  }

  const clubs: unknown[] = [];
  const joueurs: JoueurBase[] = [];
  const idParSrc = new Map<string, string>();
  const ids = new Set<string>();
  const avertissements: string[] = [];

  const ajouterClub = (l: LigneClub, competition: string | null, pays: string, reserve: boolean) => {
    const [src, nom, court, c1, c2, stade, capacite] = l;
    const bruts = parClub.get(src);
    if (!bruts) { avertissements.push(`Club introuvable dans la source : ${src}`); return; }
    let id = slug(nom);
    if (ids.has(id)) id = `${id}-${pays.toLowerCase()}`;
    ids.add(id); idParSrc.set(src, id);
    const { retenus, manques } = selectionner(bruts.map((b) => versJoueur(b, id)));
    joueurs.push(...retenus);
    clubs.push({ id, src, nom, court, pays, competition, couleurs: [c1, c2], stade: { nom: stade, capacite }, reserve, manques });
  };

  for (const g of GROUPES) for (const l of g.clubs) ajouterClub(l, g.competition, g.pays, g.reserves?.includes(l[0]) ?? false);
  for (const g of INVITES) for (const l of g.clubs) ajouterClub(l, null, g.pays, false);

  // Joueurs sans club dans la source → joueurs libres au départ.
  for (const b of parClub.get('') ?? []) joueurs.push(versJoueur(b, null));

  const europe = Object.fromEntries(Object.entries(EUROPE_2025).map(([k, v]) => [k, v.map((s) => idParSrc.get(s)).filter(Boolean)]));

  const sortie = {
    meta: {
      source: 'EA FC 26 — players_clean.json (github.com/BabaProMessi/fc26-players)',
      avertissement: 'Effectifs de début de saison 2025-26 : les transferts récents ne sont pas pris en compte.',
      saison: 2025,
    },
    competitions: Object.entries(NOMS_COMPETITIONS).map(([id, c]) => ({ id, ...c })),
    clubs, joueurs, europe2025: europe,
  };
  const cible = join(RACINE, 'data/base-2025-26.json');
  writeFileSync(cible, JSON.stringify(sortie));
  console.log(`${clubs.length} clubs, ${joueurs.length} joueurs → ${cible}`);
  for (const a of avertissements) console.warn('⚠ ' + a);
  const manquants = (clubs as { nom: string; manques: Record<Ligne, number> }[]).filter((c) => Object.values(c.manques).some((n) => n > 0));
  for (const c of manquants) console.log(`  joueurs à générer pour ${c.nom} : ${JSON.stringify(c.manques)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
