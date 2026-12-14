/**
 * Partie en ligne : connexion au serveur, salon, « Prêt ». La partie reçue est affichée par session.ts
 * comme une partie solo. La connexion est rétablie toute seule (téléphone mis en veille, Wi-Fi…).
 */
import { useEffect, useState } from 'preact/hooks';
import {
  deserialiser, messagesPour, type ClubId, type Commande, type MessageClient, type MessageServeur, type OptionsEnLigne, type SalonEnLigne,
} from '@club-manager/engine';
import { decompresser } from './sauvegarde';
import { afficherMessage, appliquerDistante, brancherReseau, fermer, MOI, partie, recevoirEtat } from './session';
import { apresAvance } from '../ui/continuer';

const CLE = 'cm-enligne';
export interface Acces { code: string; jeton: string }

let ws: WebSocket | null = null;
let acces: Acces | null = null;
let salon: SalonEnLigne | null = null;
let moi = '';
let jeu = false; // la partie est arrivée
let enVol = 0; // nos commandes pas encore confirmées
let connus = new Set<string>();
let activite = '';
const ecouteurs = new Set<() => void>();
const notifier = () => { for (const f of ecouteurs) f(); };

export function useEnLigne(): { salon: SalonEnLigne | null; moi: string; connecte: boolean } {
  const [, maj] = useState(0);
  useEffect(() => {
    const f = () => maj((x) => x + 1);
    ecouteurs.add(f);
    return () => { ecouteurs.delete(f); };
  }, []);
  return { salon, moi, connecte: ws?.readyState === WebSocket.OPEN };
}

/** Une partie en ligne est affichée. */
export const enLigne = () => jeu;

/** Partie en ligne à laquelle cet appareil a déjà participé. */
export function dernierAcces(): Acces | null {
  try { return JSON.parse(localStorage.getItem(CLE) ?? 'null'); } catch { return null; }
}

function dire(m: MessageClient): boolean {
  if (ws?.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(m));
  return true;
}

const reseau = {
  envoyer(cmd: Commande): boolean {
    const parti = dire({ t: 'commande', cmd });
    if (parti) enVol++;
    return parti;
  },
  quitter(): void {
    const s = ws;
    ws = null; acces = null; salon = null; jeu = false; moi = '';
    try { sessionStorage.removeItem(CLE); } catch { /* navigation privée */ }
    s?.close();
    notifier();
  },
};

function connecter(premier: MessageClient): void {
  const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  s.binaryType = 'blob';
  ws = s;
  // les messages sont traités dans l'ordre (la partie se décompresse avant le message qui la suit)
  let file = Promise.resolve();
  s.onopen = () => { enVol = 0; dire(premier); notifier(); };
  s.onmessage = (ev) => {
    file = file.then(async () => {
      if (ws !== s) return;
      if (typeof ev.data !== 'string') {
        const etat = deserialiser(await decompresser(ev.data as Blob));
        if (ws !== s) return;
        connus = jeu ? new Set(messagesPour(partie(), MOI).map((m) => m.id)) : new Set(messagesPour(etat, moi).map((m) => m.id));
        enVol = 0;
        const arrivee = !jeu;
        jeu = true;
        recevoirEtat(`enligne-${acces!.code}`, etat);
        if (arrivee && (location.hash.length < 3 || location.hash === '#/enligne')) location.hash = '#/tableau';
        notifier();
        return;
      }
      recevoir(JSON.parse(ev.data) as MessageServeur);
    }).catch((e) => afficherMessage(`Problème de connexion : ${(e as Error).message}`, 'erreur'));
  };
  s.onclose = (ev) => {
    if (ws !== s) return;
    notifier();
    if (ev.code === 4000) { afficherMessage(ev.reason, 'erreur'); fermer(); reseau.quitter(); return; }
    if (acces) setTimeout(() => { if (ws === s && acces) connecter({ t: 'reprendre', ...acces }); }, 2000);
    else { ws = null; afficherMessage('Le serveur ne répond pas.', 'erreur'); notifier(); }
  };
}

function recevoir(m: MessageServeur): void {
  switch (m.t) {
    case 'bienvenue':
      moi = m.moi;
      acces = { code: m.code, jeton: m.jeton };
      brancherReseau(reseau, moi);
      if (activite) dire({ t: 'activite', activite }); // après une reconnexion
      try { localStorage.setItem(CLE, JSON.stringify(acces)); sessionStorage.setItem(CLE, '1'); } catch { /* navigation privée */ }
      break;
    case 'salon':
      // on prévient quand un autre joueur vient de se déclarer prêt
      if (jeu) {
        for (const j of m.salon.joueurs) {
          if (j.id !== moi && j.pret && !salon?.joueurs.find((x) => x.id === j.id)?.pret) afficherMessage(`${j.nom} est prêt.`, 'info');
        }
      }
      salon = m.salon;
      break;
    case 'commande':
      if (m.de === moi) { enVol = Math.max(0, enVol - 1); break; }
      appliquerDistante(m.de, m.cmd);
      // deux actions se sont croisées : on redemande la partie pour être sûr d'avoir la même
      if (enVol) dire({ t: 'synchro' });
      break;
    case 'refus': afficherMessage(m.message, 'erreur'); break;
    case 'avance': apresAvance(m.resume, connus); break;
    case 'erreur':
      afficherMessage(m.message, 'erreur');
      // reprise impossible (partie effacée) : on arrête d'essayer
      if (!salon) {
        // seul un échec de « Reprendre » efface l'accès gardé (pas une faute de frappe sur le code ou le nom)
        if (acces) { try { localStorage.removeItem(CLE); } catch { /* navigation privée */ } }
        reseau.quitter();
      }
      break;
  }
  notifier();
}

export function creerEnLigne(nom: string, options: OptionsEnLigne): void { reseau.quitter(); connecter({ t: 'creer', nom, options }); }
export function rejoindreEnLigne(code: string, nom: string): void { reseau.quitter(); connecter({ t: 'rejoindre', code, nom }); }
export function reprendreEnLigne(a: Acces): void { reseau.quitter(); acces = a; connecter({ t: 'reprendre', ...a }); }
export function quitterEnLigne(): void { fermer(); reseau.quitter(); }
export function choisirClub(club: ClubId): void { dire({ t: 'club', club }); }
export function demarrerPartie(): void { dire({ t: 'demarrer' }); }
export function forcerAvance(): void { dire({ t: 'forcer' }); }

/** Ce qu'on est en train de faire, montré aux autres joueurs. */
export function declarerActivite(texte: string): void {
  if (texte === activite) return;
  activite = texte;
  if (jeu) dire({ t: 'activite', activite });
}

export function declarerPret(pret: boolean): void {
  if (!dire({ t: 'pret', pret })) { afficherMessage('Connexion perdue : nouvel essai en cours.', 'erreur'); return; }
  const autres = salon?.joueurs.filter((j) => j.id !== moi && !j.pret).map((j) => j.nom) ?? [];
  if (pret && autres.length) afficherMessage(`Prêt ! En attente de ${autres.join(', ')}.`, 'info');
}

/** Page rechargée en pleine partie en ligne : on s'y reconnecte. */
export function reprendreApresRechargement(): void {
  const a = dernierAcces();
  let ouverte = false;
  try { ouverte = sessionStorage.getItem(CLE) === '1'; } catch { /* navigation privée */ }
  if (a && ouverte && !ws) reprendreEnLigne(a);
}
