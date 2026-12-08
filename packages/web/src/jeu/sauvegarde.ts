/**
 * Sauvegardes dans le navigateur (IndexedDB), compressées en gzip.
 * Une partie fait ~10 Mo de JSON, ~1,7 Mo compressée.
 */
import { deserialiser, serialiser, type Commande, type EtatJeu } from '@club-manager/engine';

export interface InfosPartie {
  id: string;
  nom: string; // nom du manager
  club: string; // nom du club
  couleurs: [string, string];
  saison: number;
  jour: number;
  modifiee: number; // Date.now()
}

const BASE = 'club-manager';
const VERSION = 1;

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const req = indexedDB.open(BASE, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('infos')) db.createObjectStore('infos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('parties')) db.createObjectStore('parties');
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => ko(req.error);
  });
}

async function transaction<T>(stores: string[], mode: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const t = db.transaction(stores, mode);
    const req = f(t);
    t.oncomplete = () => { ok(req ? req.result : undefined); db.close(); };
    t.onerror = () => { ko(t.error); db.close(); };
  });
}

export async function compresser(texte: string): Promise<Blob> {
  const flux = new Blob([texte]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(flux).blob();
}

export async function decompresser(donnees: Blob): Promise<string> {
  const flux = donnees.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(flux).text();
}

export function infosDe(id: string, etat: EtatJeu, managerId: string): InfosPartie {
  const man = etat.managers[managerId];
  const club = man?.club ? etat.clubs[man.club] : null;
  return {
    id, nom: man?.nom ?? '?', club: club?.nom ?? 'Sans club', couleurs: club?.couleurs ?? ['#888888', '#444444'],
    saison: etat.saison, jour: etat.jour, modifiee: Date.now(),
  };
}

export async function enregistrer(id: string, etat: EtatJeu, managerId: string): Promise<void> {
  const blob = await compresser(serialiser(etat));
  const infos = infosDe(id, etat, managerId);
  await transaction(['infos', 'parties'], 'readwrite', (t) => {
    t.objectStore('parties').put(blob, id);
    t.objectStore('infos').put(infos);
  });
}

export async function listerParties(): Promise<InfosPartie[]> {
  const res = (await transaction<InfosPartie[]>(['infos'], 'readonly', (t) => t.objectStore('infos').getAll())) ?? [];
  return res.sort((a, b) => b.modifiee - a.modifiee);
}

export async function charger(id: string): Promise<EtatJeu> {
  const blob = await transaction<Blob>(['parties'], 'readonly', (t) => t.objectStore('parties').get(id));
  if (!blob) throw new Error('Sauvegarde introuvable.');
  return deserialiser(await decompresser(blob));
}

/** Copie d'avant notre match en direct : elle permet de le modifier même après un rechargement de la page. */
export interface AvantMatch { match: string; blob: Blob; commandes: Commande[] }

export async function garderAvantMatch(id: string, avant: AvantMatch): Promise<void> {
  await transaction(['parties'], 'readwrite', (t) => { t.objectStore('parties').put(avant, `${id}:avant`); });
}

export async function lireAvantMatch(id: string): Promise<AvantMatch | undefined> {
  return transaction<AvantMatch>(['parties'], 'readonly', (t) => t.objectStore('parties').get(`${id}:avant`));
}

export async function supprimer(id: string): Promise<void> {
  await transaction(['infos', 'parties'], 'readwrite', (t) => {
    t.objectStore('parties').delete(id);
    t.objectStore('parties').delete(`${id}:avant`);
    t.objectStore('infos').delete(id);
  });
}

/** Fichier téléchargeable (.cmsave = JSON gzip). */
export async function exporter(etat: EtatJeu, nomFichier: string): Promise<void> {
  const blob = await compresser(serialiser(etat));
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nomFichier;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function importer(fichier: File): Promise<EtatJeu> {
  // accepte un fichier compressé (.cmsave) ou du JSON brut
  const debut = new Uint8Array(await fichier.slice(0, 2).arrayBuffer());
  const texte = debut[0] === 0x1f && debut[1] === 0x8b ? await decompresser(fichier) : await fichier.text();
  return deserialiser(texte);
}
