/**
 * Serveur de jeu en ligne : sert le jeu construit (packages/web/dist) et fait tourner les parties à plusieurs.
 * Le serveur fait foi : il applique les commandes et avance le temps quand tous les joueurs sont prêts.
 * Une partie par fichier dans `dossier` (JSON compressé).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  appliquerCommande, avancerEnLigne, creerPartie, deserialiser, mettreAJourPartie, serialiser, JOUEURS_EN_LIGNE_MAX,
  type DonneesBase, type EntraineurReel, type EtatJeu, type ManagerId, type MessageClient, type MessageServeur, type OptionsEnLigne,
} from '@club-manager/engine';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const PARTIES_MAX = 20;

interface Joueur { id: ManagerId; nom: string; club: string | null; jeton: string; pret: boolean; activite?: string }
interface Partie {
  code: string;
  hote: ManagerId;
  options: OptionsEnLigne;
  joueurs: Joueur[];
  etat: EtatJeu | null;
  prises: Map<ManagerId, WebSocket>;
  ecriture?: ReturnType<typeof setTimeout>;
}

const lireDonnees = <T>(nom: string) => JSON.parse(readFileSync(join(RACINE, 'data', nom), 'utf8')) as T;

export interface Serveur { port: number; fermer(): Promise<void> }

export async function demarrerServeur({ port = 8080, dossier = join(RACINE, 'saves/en-ligne'), site = join(RACINE, 'packages/web/dist') } = {}): Promise<Serveur> {
  const reels = lireDonnees<EntraineurReel[]>('entraineurs-2025-26.json');
  const parties = new Map<string, Partie>();
  mkdirSync(dossier, { recursive: true });

  // ── Fichiers ──
  for (const f of readdirSync(dossier)) {
    if (!f.endsWith('.json.gz')) continue;
    try {
      const s = JSON.parse(gunzipSync(readFileSync(join(dossier, f))).toString()) as Omit<Partie, 'prises' | 'etat'> & { etat: string | null };
      const etat = s.etat ? deserialiser(s.etat) : null;
      if (etat) mettreAJourPartie(etat, reels);
      parties.set(s.code, { ...s, etat, prises: new Map() });
    } catch (e) {
      console.error(`Sauvegarde illisible, ignorée : ${f} (${(e as Error).message})`);
    }
  }

  function ecrire(p: Partie): void {
    if (p.ecriture) { clearTimeout(p.ecriture); p.ecriture = undefined; }
    const { code, hote, options, joueurs, etat } = p;
    const fichier = join(dossier, `${code}.json.gz`);
    // écriture puis renommage : une coupure ne laisse jamais une sauvegarde à moitié écrite
    writeFileSync(`${fichier}.tmp`, gzipSync(JSON.stringify({ code, hote, options, joueurs, etat: etat && serialiser(etat) })));
    renameSync(`${fichier}.tmp`, fichier);
  }
  function ecrireBientot(p: Partie): void {
    p.ecriture ??= setTimeout(() => ecrire(p), 2000);
  }

  // ── Envois ──
  const envoyer = (ws: WebSocket, m: MessageServeur) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
  const aTous = (p: Partie, m: MessageServeur) => { for (const ws of p.prises.values()) envoyer(ws, m); };
  const salon = (p: Partie) => aTous(p, {
    t: 'salon',
    salon: { code: p.code, hote: p.hote, lancee: !!p.etat, joueurs: p.joueurs.map(({ jeton: _, ...j }) => ({ ...j, connecte: p.prises.has(j.id) })) },
  });
  const paquet = (p: Partie) => gzipSync(serialiser(p.etat!));
  const envoyerEtat = (ws: WebSocket, donnees: Buffer) => { if (ws.readyState === ws.OPEN) ws.send(donnees); };

  // ── Actions ──
  function nouveauCode(): string {
    const lettres = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code: string;
    do { code = [...randomBytes(6)].map((o) => lettres[o % lettres.length]).join(''); } while (parties.has(code));
    return code;
  }
  const nomPropre = (n: unknown) => String(n ?? '').trim().slice(0, 30) || 'Entraîneur';

  const cle = (nom: string) => nom.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ');

  function ajouter(p: Partie, nom: string): Joueur {
    let n = 1;
    while (p.joueurs.some((j) => j.id === `j${n}`)) n++;
    const j: Joueur = { id: `j${n}`, nom, club: null, jeton: randomBytes(24).toString('hex'), pret: false };
    p.joueurs.push(j);
    return j;
  }

  function lancer(p: Partie): string | null {
    // parti du salon sans avoir choisi de club : on ne l'attend pas
    p.joueurs = p.joueurs.filter((j) => j.club || p.prises.has(j.id));
    if (p.joueurs.some((j) => !j.club)) return 'Chaque joueur doit choisir un club.';
    const base = lireDonnees<DonneesBase>('base-2025-26.json');
    p.etat = creerPartie(base, {
      ...p.options, mode: 'multi', graine: `${p.code}-${randomBytes(4).toString('hex')}`,
      managers: p.joueurs.map((j) => ({ id: j.id, nom: j.nom, club: j.club! })),
    }, reels);
    return null;
  }

  function avancer(p: Partie): void {
    const resume = avancerEnLigne(p.etat!);
    for (const j of p.joueurs) { j.pret = false; j.club = p.etat!.managers[j.id]?.club ?? null; }
    const donnees = paquet(p);
    for (const ws of p.prises.values()) { envoyerEtat(ws, donnees); envoyer(ws, { t: 'avance', resume }); }
    salon(p);
    ecrire(p);
  }

  function installer(p: Partie, j: Joueur, ws: WebSocket): void {
    // même joueur ouvert ailleurs : la dernière connexion gagne
    p.prises.get(j.id)?.close(4000, 'Partie ouverte sur un autre appareil.');
    p.prises.set(j.id, ws);
    envoyer(ws, { t: 'bienvenue', code: p.code, moi: j.id, jeton: j.jeton });
    if (p.etat) envoyerEtat(ws, paquet(p));
    salon(p);
  }

  function memeJeton(a: string, b: unknown): boolean {
    return typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  }

  // ── Site ──
  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  };
  function servir(req: IncomingMessage, res: ServerResponse): void {
    const chemin = (req.url ?? '/').split('?')[0];
    if (chemin === '/api/en-ligne') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"enLigne":true}'); return; }
    let fichier = normalize(join(site, chemin === '/' ? 'index.html' : chemin));
    if (!fichier.startsWith(normalize(site) + sep)) { res.writeHead(403).end(); return; }
    if (!existsSync(fichier) || !statSync(fichier).isFile()) fichier = join(site, 'index.html');
    if (!existsSync(fichier)) { res.writeHead(404).end('Jeu non construit : lance « npm run build:web ».'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(fichier)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    createReadStream(fichier).pipe(res);
  }

  // ── Connexions ──
  const http = createServer(servir);
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 64 * 1024 });
  // connexion morte (téléphone parti sans prévenir) : on la coupe, sinon le joueur paraît toujours là
  const vivantes = new WeakSet<WebSocket>();
  const veille = setInterval(() => {
    for (const ws of wss.clients) {
      if (!vivantes.has(ws)) ws.terminate();
      else { vivantes.delete(ws); ws.ping(); }
    }
  }, 20_000);
  wss.on('connection', (ws) => {
    vivantes.add(ws);
    ws.on('pong', () => vivantes.add(ws));
    let p: Partie | undefined;
    let j: Joueur | undefined;
    const erreur = (message: string) => envoyer(ws, { t: 'erreur', message });

    function traiter(m: MessageClient): void {
      if (m.t === 'creer') {
        if (parties.size >= PARTIES_MAX) return erreur('Trop de parties sur ce serveur.');
        const o = m.options ?? ({} as OptionsEnLigne);
        p = { code: nouveauCode(), hote: 'j1', options: { blessures: o.blessures, licenciement: !!o.licenciement, difficulte: o.difficulte }, joueurs: [], etat: null, prises: new Map() };
        parties.set(p.code, p);
        j = ajouter(p, nomPropre(m.nom));
        installer(p, j, ws);
        ecrire(p);
        return;
      }
      if (m.t === 'rejoindre' || m.t === 'reprendre') {
        const cible = parties.get(String(m.code).trim().toUpperCase());
        if (!cible) return erreur('Aucune partie avec ce code.');
        if (m.t === 'reprendre') {
          const connu = cible.joueurs.find((x) => memeJeton(x.jeton, m.jeton));
          if (!connu) return erreur('Tu ne fais pas partie de cette partie.');
          p = cible; j = connu;
        } else {
          // même nom qu'un joueur absent : il reprend sa place (autre appareil, ou nouvelle adresse du tunnel
          // qui a fait oublier son jeton au navigateur)
          const nom = nomPropre(m.nom);
          const meme = cible.joueurs.find((x) => cle(x.nom) === cle(nom));
          if (meme) {
            if (cible.prises.has(meme.id)) return erreur('Un joueur avec ce nom est déjà connecté.');
            p = cible; j = meme;
          } else {
            if (cible.etat) return erreur('Cette partie a déjà commencé : entre le même nom qu’avant.');
            if (cible.joueurs.length >= JOUEURS_EN_LIGNE_MAX) return erreur('Cette partie est complète.');
            p = cible; j = ajouter(p, nom);
          }
        }
        installer(p, j, ws);
        ecrireBientot(p);
        return;
      }
      if (!p || !j || p.prises.get(j.id) !== ws) return erreur('Rejoins d’abord une partie.');
      switch (m.t) {
        case 'club': {
          if (p.etat) return;
          if (p.joueurs.some((x) => x !== j && x.club === m.club)) return erreur('Ce club est déjà pris.');
          j.club = String(m.club);
          salon(p);
          return ecrireBientot(p);
        }
        case 'demarrer': {
          if (p.etat || j.id !== p.hote) return;
          const refus = lancer(p);
          if (refus) return erreur(refus);
          const donnees = paquet(p);
          for (const x of p.prises.values()) envoyerEtat(x, donnees);
          salon(p);
          return ecrire(p);
        }
        case 'commande': {
          if (!p.etat) return;
          const res = appliquerCommande(p.etat, j.id, m.cmd);
          if (!res.ok) {
            // le joueur s'est trompé d'avance : on lui renvoie la vraie partie
            envoyer(ws, { t: 'refus', message: res.message });
            return envoyerEtat(ws, paquet(p));
          }
          aTous(p, { t: 'commande', de: j.id, cmd: m.cmd });
          return ecrireBientot(p);
        }
        case 'activite':
          j.activite = String(m.activite).slice(0, 40);
          return salon(p);
        case 'synchro':
          if (p.etat) envoyerEtat(ws, paquet(p));
          return;
        case 'pret': {
          if (!p.etat) return;
          j.pret = !!m.pret;
          if (p.joueurs.every((x) => x.pret)) return avancer(p);
          salon(p);
          return ecrireBientot(p);
        }
        case 'forcer':
          if (p.etat && j.id === p.hote) avancer(p);
          return;
      }
    }

    // sans écouteur, une connexion fautive (message trop gros…) arrêterait le serveur
    ws.on('error', (e) => console.error(e.message));
    ws.on('message', (brut) => {
      try {
        traiter(JSON.parse(String(brut)) as MessageClient);
      } catch (e) {
        console.error(e);
        erreur('Le serveur n’a pas pu traiter la demande.');
      }
    });
    ws.on('close', () => {
      if (!p || !j || p.prises.get(j.id) !== ws) return;
      p.prises.delete(j.id);
      salon(p);
    });
  });

  await new Promise<void>((ok, ko) => { http.once('error', ko); http.listen(port, ok); });
  return {
    port: (http.address() as AddressInfo).port,
    async fermer() {
      clearInterval(veille);
      for (const p of parties.values()) if (p.ecriture) ecrire(p);
      for (const ws of wss.clients) ws.terminate();
      await new Promise<void>((ok) => http.close(() => ok()));
    },
  };
}
