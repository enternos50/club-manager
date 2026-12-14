/** Partie à deux de bout en bout : salon, lancement, commande, avancée quand les deux sont prêts, reprise. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { clubsDisponibles, deserialiser, type EtatJeu, type MessageClient, type MessageServeur, type SalonEnLigne } from '@club-manager/engine';
import { demarrerServeur, type Serveur } from '../src/serveur';

const dossier = mkdtempSync(join(tmpdir(), 'cm-serveur-'));
let serveur: Serveur;

class Client {
  recus: MessageServeur[] = [];
  etat: EtatJeu | null = null;
  moi = '';
  jeton = '';
  salon: SalonEnLigne | null = null;
  private attentes: (() => void)[] = [];
  private constructor(private ws: WebSocket) {
    ws.on('message', (donnees, binaire) => {
      if (binaire) this.etat = deserialiser(gunzipSync(donnees as Buffer).toString());
      else {
        const m = JSON.parse(String(donnees)) as MessageServeur;
        this.recus.push(m);
        if (m.t === 'bienvenue') { this.moi = m.moi; this.jeton = m.jeton; }
        if (m.t === 'salon') this.salon = m.salon;
      }
      for (const f of this.attentes.splice(0)) f();
    });
  }
  static async ouvrir(): Promise<Client> {
    const ws = new WebSocket(`ws://localhost:${serveur.port}/ws`);
    await new Promise((ok, ko) => { ws.once('open', ok); ws.once('error', ko); });
    return new Client(ws);
  }
  dire(m: MessageClient): void { this.ws.send(JSON.stringify(m)); }
  async attendre(ok: () => boolean): Promise<void> {
    while (!ok()) await new Promise<void>((r) => this.attentes.push(r));
  }
  fermer(): void { this.ws.close(); }
}

beforeAll(async () => { serveur = await demarrerServeur({ port: 0, dossier }); });
afterAll(async () => { await serveur.fermer(); rmSync(dossier, { recursive: true, force: true }); });

describe('partie en ligne', () => {
  it('deux joueurs : salon, lancement, commande partagée, avancée quand les deux sont prêts, reprise', async () => {
    const a = await Client.ouvrir();
    a.dire({ t: 'creer', nom: 'Alice', options: { blessures: 'rares', licenciement: false, difficulte: 'moyen' } });
    await a.attendre(() => !!a.salon);
    const code = a.salon!.code;

    const b = await Client.ouvrir();
    b.dire({ t: 'rejoindre', code: code.toLowerCase(), nom: 'Bob' });
    await b.attendre(() => b.salon?.joueurs.length === 2);

    a.dire({ t: 'club', club: 'fc-nantes' });
    await a.attendre(() => !!a.salon?.joueurs[0].club);
    b.dire({ t: 'club', club: 'fc-nantes' });
    await b.attendre(() => b.recus.some((m) => m.t === 'erreur'));
    b.dire({ t: 'demarrer' }); // seul l'hôte lance
    b.dire({ t: 'club', club: 'fc-lorient' });
    await a.attendre(() => a.salon!.joueurs.every((j) => !!j.club));
    a.dire({ t: 'demarrer' });
    await a.attendre(() => !!a.etat);
    await b.attendre(() => !!b.etat);
    expect(Object.keys(a.etat!.managers).sort()).toEqual(['j1', 'j2']);
    expect(clubsDisponibles(a.etat!, 'L1').length).toBeGreaterThan(0);

    b.dire({ t: 'commande', cmd: { type: 'toutLire' } });
    await a.attendre(() => a.recus.some((m) => m.t === 'commande' && m.de === 'j2'));

    const jour = a.etat!.jour;
    a.dire({ t: 'pret', pret: true });
    await b.attendre(() => !!b.salon?.joueurs[0].pret);
    expect(b.recus.some((m) => m.t === 'avance')).toBe(false);
    b.dire({ t: 'pret', pret: true });
    await a.attendre(() => a.recus.some((m) => m.t === 'avance'));
    expect(a.etat!.jour).toBeGreaterThan(jour);
    await a.attendre(() => a.salon!.joueurs.every((j) => !j.pret));

    // un inconnu ne peut pas entrer dans une partie commencée ; Bob reprend sa place avec son jeton
    const c = await Client.ouvrir();
    c.dire({ t: 'rejoindre', code, nom: 'Intrus' });
    await c.attendre(() => c.recus.some((m) => m.t === 'erreur'));
    b.fermer();
    const b2 = await Client.ouvrir();
    b2.dire({ t: 'reprendre', code, jeton: b.jeton });
    await b2.attendre(() => !!b2.etat);
    expect(b2.moi).toBe('j2');
    expect(b2.etat!.jour).toBe(a.etat!.jour);
    // nouvelle adresse du tunnel : plus de jeton, mais le code et le même nom suffisent si la place est libre
    const d = await Client.ouvrir();
    d.dire({ t: 'rejoindre', code, nom: 'bob' });
    await d.attendre(() => d.recus.some((m) => m.t === 'erreur')); // Bob est connecté
    b2.fermer();
    await a.attendre(() => a.salon!.joueurs[1].connecte === false);
    const e = await Client.ouvrir();
    e.dire({ t: 'rejoindre', code, nom: ' BOB ' });
    await e.attendre(() => !!e.etat);
    expect(e.moi).toBe('j2');
    a.fermer(); c.fermer(); d.fermer(); e.fermer();
  });
});
