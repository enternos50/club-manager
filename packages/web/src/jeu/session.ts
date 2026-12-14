/**
 * Partie en cours dans le navigateur : l'état du moteur, les commandes du joueur,
 * l'avancée du temps et la sauvegarde automatique.
 */
import { useEffect, useState } from 'preact/hooks';
import {
  actionsEnAttente, appliquerCommande, avancerJour, creerPartie, jourFinSaison, mercatoOuvert, mettreAJourPartie, offreActive, prochainMatch,
  deserialiser, serialiser, type Commande, type ConfigPartie, type DonneesBase, type EntraineurReel, type EtatJeu, type Intervention, type MatchId, type ResultatCommande,
} from '@club-manager/engine';
import baseUrl from '../../../../data/base-2025-26.json?url';
// Vrais entraîneurs 2025-26 (≈ 30 ko) : inclus dans le code pour que ouvrir() reste synchrone.
import entraineursReels from '../../../../data/entraineurs-2025-26.json';
import { compresser, decompresser, enregistrer, garderAvantMatch, lireAvantMatch } from './sauvegarde';

/** Identifiant du manager joué sur cet appareil : « moi » en solo, « j1 » à « j4 » en ligne. */
export let MOI = 'moi';
export const CLE_PARTIE_OUVERTE = 'cm-partie-ouverte';

let etat: EtatJeu | null = null;
let partieId: string | null = null;
let version = 0;
let occupe = false;
const ecouteurs = new Set<() => void>();

export interface Message { id: number; texte: string; type: 'ok' | 'erreur' | 'info' }
let messages: Message[] = [];
let compteurMessages = 0;

function notifier(): void {
  version++;
  for (const f of ecouteurs) f();
}

/** Abonne le composant aux changements de la partie. */
export function useJeu(): { etat: EtatJeu | null; version: number; occupe: boolean; messages: Message[] } {
  const [, maj] = useState(0);
  useEffect(() => {
    const f = () => maj((x) => x + 1);
    ecouteurs.add(f);
    return () => { ecouteurs.delete(f); };
  }, []);
  return { etat, version, occupe, messages };
}

export function partie(): EtatJeu {
  if (!etat) throw new Error('Aucune partie ouverte.');
  return etat;
}

export function idPartie(): string | null {
  return partieId;
}

export function afficherMessage(texte: string, type: Message['type'] = 'info'): void {
  const m = { id: ++compteurMessages, texte, type };
  messages = [...messages.slice(-3), m];
  notifier();
  setTimeout(() => { messages = messages.filter((x) => x !== m); notifier(); }, type === 'erreur' ? 6000 : 4000);
}

// ───────────────────────── Base de données de départ ─────────────────────────

let basePromesse: Promise<string> | null = null;

/** Base 2025-26 (copie neuve à chaque appel : creerPartie la modifie). */
export async function chargerBase(): Promise<DonneesBase> {
  basePromesse ??= fetch(baseUrl).then((r) => {
    if (!r.ok) throw new Error('Impossible de charger la base de joueurs.');
    return r.text();
  });
  return JSON.parse(await basePromesse) as DonneesBase;
}

/** Vrais entraîneurs en poste en 2025-26 (sans eux, tous les coachs seraient inventés). */
const REELS = entraineursReels as unknown as EntraineurReel[];

// ───────────────────────── Ouverture / fermeture ─────────────────────────

export async function nouvellePartie(config: Partial<ConfigPartie>): Promise<void> {
  const base = await chargerBase();
  etat = creerPartie(base, { mode: 'solo', ...config }, REELS);
  direct = null;
  partieId = `partie-${Date.now()}`;
  notifier();
  await sauvegarderMaintenant();
}

export function ouvrir(id: string, e: EtatJeu): void {
  mettreAJourPartie(e, REELS);
  etat = e;
  partieId = id;
  direct = null;
  void reprendreAvantMatch(id);
  // Pour rouvrir la partie si la page est rechargée (ou rouverte par le téléphone).
  try { sessionStorage.setItem(CLE_PARTIE_OUVERTE, id); } catch { /* navigation privée */ }
  notifier();
}

// ───────────────────────── Partie en ligne (voir enligne.ts) ─────────────────────────

/** Liaison avec le serveur ; null en solo. `envoyer` renvoie false si la connexion est coupée. */
export interface Reseau { envoyer(cmd: Commande): boolean; quitter(): void }
let reseau: Reseau | null = null;

export function brancherReseau(r: Reseau, moi: string): void {
  reseau = r;
  MOI = moi;
}

/** Partie envoyée par le serveur : elle remplace la nôtre. */
export function recevoirEtat(id: string, e: EtatJeu): void {
  etat = e;
  partieId = id;
  direct = null;
  notifier();
}

/** Commande d'un autre joueur, validée par le serveur. */
export function appliquerDistante(de: string, cmd: Commande): void {
  if (!etat) return;
  appliquerCommande(etat, de, cmd);
  notifier();
}

export function fermer(): void {
  reseau?.quitter();
  reseau = null;
  MOI = 'moi';
  etat = null;
  partieId = null;
  direct = null;
  try { sessionStorage.removeItem(CLE_PARTIE_OUVERTE); } catch { /* navigation privée */ }
  notifier();
}

// ───────────────────────── Sauvegarde ─────────────────────────

let minuterie: ReturnType<typeof setTimeout> | null = null;
let sauvegardeEnCours: Promise<void> | null = null;

export async function sauvegarderMaintenant(): Promise<void> {
  if (!etat || !partieId || reseau) return; // en ligne, c'est le serveur qui garde la partie
  if (minuterie) { clearTimeout(minuterie); minuterie = null; }
  await sauvegardeEnCours;
  sauvegardeEnCours = enregistrer(partieId, etat, MOI).catch((e) => {
    afficherMessage(`Sauvegarde impossible : ${(e as Error).message}`, 'erreur');
  });
  await sauvegardeEnCours;
}

function sauvegarderBientot(): void {
  if (minuterie) clearTimeout(minuterie);
  minuterie = setTimeout(() => { void sauvegarderMaintenant(); }, 1500);
}

// ───────────────────────── Commandes ─────────────────────────

export function commande(cmd: Commande, silencieux = false): ResultatCommande {
  const res = appliquerCommande(partie(), MOI, cmd);
  // appliquée tout de suite ici, puis confirmée (ou corrigée) par le serveur
  if (res.ok && reseau && !reseau.envoyer(cmd)) afficherMessage('Connexion perdue : cette action sera annulée.', 'erreur');
  // après notre match : à refaire si le match est rejoué avec un changement en direct
  if (res.ok && direct) { direct.commandes.push(cmd); void conserverAvantMatch(); }
  if (!silencieux) afficherMessage(res.message, res.ok ? 'ok' : 'erreur');
  notifier();
  sauvegarderBientot();
  return res;
}

// ───────────────────────── Avancée du temps ─────────────────────────

export interface ResultatAvancee {
  match: MatchId | null;
  /** raison de l'arrêt avant le match (offre reçue, contre-proposition, fin de saison…) */
  arret: string | null;
  nouvelleSaison: boolean;
  /** le championnat vient de se terminer : bilan de fin de saison à montrer */
  finSaison?: boolean;
  /** arrêté le jour de notre match, juste avant de le jouer : écran d'avant-match à montrer */
  avantMatch?: MatchId;
}

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Avance jusqu'au prochain match du club (joué inclus). S'arrête plus tôt si une décision
 * nous attend (offre reçue, contre-proposition, offre d'emploi, réponse à une de nos offres).
 * `dureeMax` limite l'avancée en jours (choix « 1 jour » / « 1 semaine » pendant le mercato).
 * Le jour de notre match, on s'arrête avant de le jouer (écran d'avant-match), sauf avec `jouer`
 * (bouton « Lancer le match ») quand on en est déjà à ce jour au départ.
 */
export async function continuer(dureeMax?: number, jouer = false): Promise<ResultatAvancee> {
  const e = partie();
  if (occupe) return { match: null, arret: null, nouvelleSaison: false };
  occupe = true;
  notifier();
  const res: ResultatAvancee = { match: null, arret: null, nouvelleSaison: false };
  direct = null;
  try {
    const moi = e.managers[MOI];
    const saison = e.saison;
    // Décisions qui méritent d'interrompre la simulation (les petites offres expirent sans arrêt).
    const importantes = () => {
      const a = actionsEnAttente(e, MOI);
      const recues = a.offresRecues.filter((o) => {
        const j = e.joueurs[o.joueur];
        return !!j && (j.enVente || j.enPret || o.montant >= j.valeur * 0.9);
      });
      return new Set([...recues, ...a.contrePropositions].map((o) => o.id).concat(a.offresEmploi.map((o) => o.id)));
    };
    const deja = importantes();
    const clubInitial = moi.club;
    const cible = clubInitial ? prochainMatch(e, clubInitial) : null;
    // sans match prévu (intersaison) : jusqu'au début de la saison suivante ; sans club : une semaine
    const maxJours = cible ? 120 : clubInitial ? 70 : 7;
    // Pendant le mercato, on avance au plus d'une semaine pour pouvoir suivre ses négociations.
    const mercatoAuDepart = mercatoOuvert(e.jour) !== null;
    const mesOffres = e.offres.filter((o) => o.acheteur === clubInitial && offreActive(o));
    const duree = dureeMax ?? (mercatoAuDepart ? 7 : undefined);
    const enReflexion = new Set(mesOffres.filter((o) => o.reflexion).map((o) => o.id));
    const finSaison = jourFinSaison(saison);
    for (let i = 0; i < maxJours; i++) {
      // jour de notre match : l'avant-match d'abord (sauf s'il vient d'être validé)
      if (cible && e.jour === cible.jour && !(jouer && i === 0)) { res.avantMatch = cible.id; break; }
      // la veille de notre match, on garde une copie pour pouvoir le rejouer avec nos changements en direct
      if (cible && e.jour === cible.jour) direct = { match: cible.id, avant: structuredClone(e), interventions: [], commandes: [] };
      const veille = e.jour;
      const r = avancerJour(e);
      // fin du championnat : on s'arrête pour le bilan de la saison
      if (veille <= finSaison && e.jour > finSaison && clubInitial) { res.finSaison = true; res.arret = 'La saison est terminée !'; if (!(cible && r.matchs.includes(cible.id))) break; }
      if (cible && r.matchs.includes(cible.id)) { res.match = cible.id; break; }
      const finie = mesOffres.find((o) => !offreActive(o));
      if (finie) {
        const nomJ = e.joueurs[finie.joueur]?.nom ?? 'Le joueur';
        const ailleurs = e.joueurs[finie.joueur]?.clubId;
        res.arret = finie.statut === 'conclue' ? `${nomJ} a signé chez vous !`
          : enReflexion.has(finie.id) && finie.statut === 'refusee_joueur' && ailleurs && ailleurs !== finie.vendeur && ailleurs !== clubInitial
            ? `${nomJ} a choisi ${e.clubs[ailleurs].nom}.`
            : `Votre offre pour ${nomJ} n'a pas abouti.`;
        break;
      }
      // réponse arrivée sur un dossier qui était en réflexion
      const repondue = mesOffres.find((o) => enReflexion.has(o.id) && !o.reflexion);
      if (repondue) {
        const nomJ = e.joueurs[repondue.joueur]?.nom ?? 'le joueur';
        const vendeur = repondue.vendeur ? e.clubs[repondue.vendeur]?.nom : undefined;
        res.arret = repondue.statut === 'contre_club' ? `Réponse reçue : ${vendeur ?? 'le club'} fait une contre-proposition pour ${nomJ}.`
          : repondue.statut === 'contre_joueur' ? `Réponse reçue : ${nomJ} demande mieux.`
            : repondue.statut === 'attente_joueur' ? `Réponse reçue : ${vendeur ?? 'le club'} est d'accord. Propose un contrat à ${nomJ} !`
              : `Réponse reçue pour ${nomJ}.`;
        break;
      }
      if (mercatoAuDepart && mercatoOuvert(e.jour) === null) { res.arret = 'Le mercato est fermé.'; break; }
      if (!mercatoAuDepart && mercatoOuvert(e.jour) !== null && e.saison === saison) { res.arret = 'Le mercato est ouvert !'; break; }
      if (e.saison !== saison) { res.nouvelleSaison = true; res.arret = `Nouvelle saison ${e.saison}-${String((e.saison + 1) % 100).padStart(2, '0')} !`; break; }
      if ([...importantes()].some((id) => !deja.has(id))) { res.arret = 'Une décision vous attend.'; break; }
      // le club a pu changer (licenciement, nouvel emploi)
      if (moi.club !== clubInitial) { res.arret = 'Votre situation a changé.'; break; }
      if (duree !== undefined && i + 1 >= duree) {
        res.arret = duree === 1 ? 'Un jour est passé.' : mercatoAuDepart ? 'Une semaine de mercato est passée.' : 'Une semaine est passée.';
        break;
      }
      if (i % 2 === 1) { notifier(); await pause(); }
    }
    if (!res.match && !res.arret && !clubInitial) res.arret = 'Une semaine est passée.';
  } finally {
    occupe = false;
    notifier();
    sauvegarderBientot();
  }
  if (res.match) void conserverAvantMatch();
  return res;
}

/** Simule plusieurs jours d'un coup (par exemple jusqu'à la fin du mercato). */
export async function avancerJours(n: number): Promise<void> {
  const e = partie();
  if (occupe) return;
  direct = null;
  occupe = true;
  try {
    for (let i = 0; i < n; i++) {
      avancerJour(e);
      if (i % 2 === 1) { notifier(); await pause(); }
    }
  } finally {
    occupe = false;
    notifier();
    sauvegarderBientot();
  }
}

// ───────────────────────── Match en direct ─────────────────────────

interface Direct { match: MatchId; avant: EtatJeu; interventions: Intervention[]; commandes: Commande[]; blob?: Promise<Blob> }
let direct: Direct | null = null;

async function conserverAvantMatch(): Promise<void> {
  const d = direct, id = partieId;
  if (!d || !id) return;
  try {
    d.blob ??= compresser(serialiser(d.avant));
    await garderAvantMatch(id, { match: d.match, blob: await d.blob, commandes: d.commandes });
  } catch { /* stockage plein : le changement reste possible tant que la page est ouverte */ }
}

/** À la réouverture : on retrouve la copie si la partie en est toujours au lendemain de ce match. */
async function reprendreAvantMatch(id: string): Promise<void> {
  try {
    const garde = await lireAvantMatch(id);
    if (!garde) return;
    const avant = deserialiser(await decompresser(garde.blob));
    const joue = etat?.matchs[garde.match];
    if (partieId !== id || direct || !joue?.joue || etat!.jour !== avant.jour + 1) return;
    direct = { match: garde.match, avant, interventions: joue.interventions ?? [], commandes: garde.commandes, blob: Promise.resolve(garde.blob) };
    notifier();
  } catch { /* copie illisible : on regarde le match sans pouvoir le changer */ }
}

/** Notre match qu'on peut encore modifier en direct (celui qu'on vient de lancer), ou null. */
export function matchModifiable(): MatchId | null {
  return direct?.match ?? null;
}

/**
 * Changement en direct (tactique, remplacements) : on rejoue la journée du match à partir de la copie
 * gardée, avec ce changement. Tout ce qui précède sa minute reste identique.
 */
export function intervenir(iv: Intervention): boolean {
  if (!direct || !etat) return false;
  direct.interventions = [...direct.interventions.filter((x) => x.club !== iv.club || x.minute < iv.minute), iv];
  const neuf = structuredClone(direct.avant);
  neuf.matchs[direct.match].interventions = direct.interventions;
  avancerJour(neuf);
  for (const cmd of direct.commandes) appliquerCommande(neuf, MOI, cmd);
  etat = neuf;
  notifier();
  sauvegarderBientot();
  return true;
}

export function rafraichir(): void {
  notifier();
}
