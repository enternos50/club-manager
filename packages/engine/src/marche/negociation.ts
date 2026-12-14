/**
 * Décisions de négociation : prix demandé par un club vendeur, réponse à une offre,
 * choix du joueur (transfert, prêt, joueur libre, prolongation de contrat).
 */
import { difficulteClub, EFFECTIF } from '../reglages';
import { borner, rng } from '../rng';
import { arrondiMarche, joueursDuClub } from '../util';
import { plafondPercu, salaireMarche } from './valeur';
import type { Club, EtatJeu, Joueur, Offre, TempsDeJeu } from '../types';

/** Rang du joueur dans son effectif (1 = meilleure note). */
export function rangDansEffectif(etat: EtatJeu, j: Joueur, club: Club): number {
  const notes = joueursDuClub(etat, club.id).filter((x) => x.id !== j.id).map((x) => x.note);
  return notes.filter((n) => n > j.note).length + 1;
}

/** Nombre de titulaires habituels par ligne. */
const TITULAIRES = { G: 1, D: 4, M: 4, A: 2 } as const;

/** Rang qu'aurait le joueur à son poste dans un club (1 = meilleur de sa ligne). */
export function rangALaLigne(etat: EtatJeu, j: Joueur, club: Club): number {
  return joueursDuClub(etat, club.id).filter((x) => x.id !== j.id && x.ligne === j.ligne && x.note > j.note).length + 1;
}

export function tempsDeJeuProbable(etat: EtatJeu, j: Joueur, club: Club): TempsDeJeu {
  const rang = rangALaLigne(etat, j, club);
  const t = TITULAIRES[j.ligne];
  if (rang <= t) return 'titulaire';
  if (rang <= t + (j.ligne === 'G' ? 0 : 2)) return 'rotation';
  if (j.age <= 21) return 'espoir';
  return 'remplacant';
}

/** Réputation « méritée » par un joueur selon sa note : un très bon joueur veut un grand club. */
export function reputationAttendue(j: Joueur): number {
  return borner((j.note - 55) * 2.2, 10, 95);
}

/** Prix qu'un club géré par l'ordinateur demande pour un joueur. */
export function prixDemande(etat: EtatJeu, j: Joueur, vendeur: Club, acheteur: Club | null): number {
  // Difficulté : un club de l'ordinateur demande plus ou moins cher à un manager humain (la valeur ne change pas).
  const coef = acheteur && !vendeur.manager ? difficulteClub(etat, acheteur).prix : 1;
  if (j.enVente && j.prixVente) return coef === 1 ? j.prixVente : arrondiMarche(j.prixVente * coef);
  const rang = rangDansEffectif(etat, j, vendeur);
  let p = j.valeur;
  p *= rang <= 3 ? 1.7 : rang <= 11 ? 1.45 : rang <= 16 ? 1.15 : 0.9;
  if (j.age <= 21 && plafondPercu(j) >= 80) p *= 1.15;
  if (j.enVente) p *= 0.85;
  if (acheteur && acheteur.ligue && acheteur.ligue === vendeur.ligue) p *= 1.08;
  const memeLigne = joueursDuClub(etat, vendeur.id).filter((x) => x.ligne === j.ligne).length;
  if (memeLigne - 1 < EFFECTIF.minParLigne[j.ligne]) p *= 2;
  return arrondiMarche(p * coef);
}

export type ReponseClub = { type: 'accepte' } | { type: 'contre'; montant: number } | { type: 'refuse'; raison: string };

export function reponseClubTransfert(etat: EtatJeu, o: Offre, vendeur: Club): ReponseClub {
  const j = etat.joueurs[o.joueur];
  const acheteur = etat.clubs[o.acheteur];
  const prix = prixDemande(etat, j, vendeur, acheteur);
  if (o.montant >= prix * difficulteClub(etat, acheteur).seuilClub) return { type: 'accepte' };
  if (o.montant >= prix * 0.8 && o.echanges < 3) {
    const r = rng(etat.graine, 'contre', o.id, o.echanges);
    // une contre-proposition est toujours au-dessus de l'offre reçue
    const contre = arrondiMarche(prix * (o.echanges >= 2 ? 1 : r.reel(0.95, 1.03)));
    return { type: 'contre', montant: Math.max(contre, arrondiMarche(o.montant * 1.03)) };
  }
  return { type: 'refuse', raison: o.montant < prix * 0.5 ? 'Offre jugée insultante.' : 'Offre insuffisante.' };
}

export function reponseClubPret(etat: EtatJeu, o: Offre, vendeur: Club): ReponseClub {
  const j = etat.joueurs[o.joueur];
  const rang = rangDansEffectif(etat, j, vendeur);
  const pret = o.pret!;
  const surplus = j.enPret || (j.age <= 23 && rang > 14) || rang > 18;
  if (!surplus && !(pret.obligationAchat && pret.optionAchat && pret.optionAchat >= j.valeur * 1.1)) {
    return { type: 'refuse', raison: "Le club compte sur ce joueur." };
  }
  if (pret.partSalaire < 0.5 && o.echanges < 2) return { type: 'contre', montant: o.montant };
  return { type: 'accepte' };
}

/** Salaire que le joueur attend pour signer dans un club. */
export function salaireDemande(etat: EtatJeu, j: Joueur, club: Club): number {
  let s = salaireMarche(j, club) * (1 + 0.15 * j.traits.ambition);
  if (j.contrat && j.clubId !== club.id) s = Math.max(s, j.contrat.salaire * 1.1);
  if (!j.contrat && j.libreDepuis !== null && etat.jour - j.libreDepuis > 45) s *= 0.85;
  return arrondiMarche(s * difficulteClub(etat, club).salaire);
}

function scoreTempsDeJeu(t: TempsDeJeu): number {
  return t === 'titulaire' ? 0.25 : t === 'rotation' ? 0 : t === 'espoir' ? -0.1 : -0.35;
}

// ───────────────────────── Choix du joueur ─────────────────────────

/** Un élément qui pèse dans la décision d'un joueur : positif, il l'attire ; négatif, il le retient. */
export interface FacteurChoix {
  cle: 'salaire' | 'prestige' | 'niveau' | 'temps' | 'place' | 'promesse' | 'europe' | 'division' | 'fidelite' | 'envie' | 'libre' | 'duree' | 'contrat' | 'vente';
  poids: number;
  /** vrai dans le sens du poids, affiché tel quel au manager */
  texte: string;
}

export type OffreExaminee = Pick<Offre, 'joueur' | 'acheteur' | 'type' | 'salaire' | 'primeSignature' | 'duree' | 'tempsDeJeu'>;

type CompEurope = 'LDC' | 'LE' | 'LC';
const VALEUR_EUROPE: Record<CompEurope, number> = { LDC: 0.18, LE: 0.09, LC: 0.05 };
const NOM_EUROPE: Record<CompEurope, string> = { LDC: 'la Ligue des champions', LE: 'la Ligue Europa', LC: 'la Ligue Conférence' };

/** Coupe d'Europe que le club dispute cette saison. */
export function europeDe(etat: EtatJeu, clubId: string): CompEurope | null {
  return (['LDC', 'LE', 'LC'] as const).find((c) => etat.competitions[c]?.clubs.includes(clubId)) ?? null;
}

const divisionDe = (etat: EtatJeu, c: Club) => (c.ligue ? etat.competitions[c.ligue]?.division ?? null : null);

/** Tout ce que le joueur met dans la balance, en dehors de son humeur. */
export function facteursOffre(etat: EtatJeu, o: OffreExaminee): FacteurChoix[] {
  const j = etat.joueurs[o.joueur];
  const acheteur = etat.clubs[o.acheteur];
  const actuel = j.clubId ? etat.clubs[j.clubId] : null;
  const tdj = tempsDeJeuProbable(etat, j, acheteur);
  const res: FacteurChoix[] = [];
  const ajouter = (cle: FacteurChoix['cle'], poids: number, pour: string, contre: string) => {
    if (poids) res.push({ cle, poids, texte: poids > 0 ? pour : contre });
  };
  const role = tdj === 'remplacant' ? "il n'y serait que remplaçant" : "il devrait d'abord y gagner sa place";

  if (o.type === 'pret') {
    ajouter('temps', scoreTempsDeJeu(tdj), 'il y serait titulaire', role);
    ajouter('place', 0.5 - j.tempsJeu, 'il joue trop peu dans son club', 'il joue déjà beaucoup dans son club');
    // un prêt est temporaire : un club moins coté freine bien moins qu'un club mieux coté n'attire
    const ecart = acheteur.reputation - (actuel?.reputation ?? 30);
    ajouter('prestige', ecart / (ecart > 0 ? 100 : 250), 'le club est mieux coté que le sien', 'le club est nettement moins coté que le sien');
    return res;
  }

  // La prime à la signature compte comme du salaire étalé sur le contrat (un peu plus, car versée tout de suite).
  const salaireEffectif = o.salaire + 1.15 * (o.primeSignature ?? 0) / Math.max(1, o.duree);
  ajouter('salaire', 1.2 * Math.log(Math.max(0.05, salaireEffectif / salaireDemande(etat, j, acheteur))), 'le salaire proposé est élevé', 'le salaire proposé est trop bas');
  const attendue = reputationAttendue(j);
  const repActuelle = actuel?.reputation ?? Math.min(40, attendue - 15);
  ajouter('prestige', j.traits.ambition * (acheteur.reputation - repActuelle) / 25,
    actuel ? 'le club est plus prestigieux que le sien' : 'le club est prestigieux', 'le club est moins prestigieux que le sien');
  ajouter('niveau', (acheteur.reputation - attendue) / 60, 'le club est à la hauteur de ses ambitions', "il vise un club d'un meilleur niveau");

  // le temps de jeu compte plus pour un jeune, moins pour un vétéran
  ajouter('temps', scoreTempsDeJeu(tdj) * (j.age <= 23 ? 1.3 : j.age >= 32 ? 0.7 : 1), 'il y serait titulaire', role);
  if (o.tempsDeJeu === 'titulaire' && tdj !== 'remplacant') ajouter('promesse', 0.08, 'on lui promet une place de titulaire', '');
  if (actuel && j.tempsJeu > 0.6 && tdj !== 'titulaire') ajouter('place', -0.1, '', 'il perdrait sa place de titulaire');

  const europeIci = europeDe(etat, acheteur.id);
  const europeLaBas = actuel ? europeDe(etat, actuel.id) : null;
  const ecartEurope = (europeIci ? VALEUR_EUROPE[europeIci] : 0) - (europeLaBas ? VALEUR_EUROPE[europeLaBas] : 0);
  ajouter('europe', ecartEurope * (0.5 + j.traits.ambition) * (attendue >= 45 ? 1 : 0.4),
    `il jouerait ${europeIci ? NOM_EUROPE[europeIci] : ''}`, `il ne veut pas renoncer à ${europeLaBas ? NOM_EUROPE[europeLaBas] : ''}`);

  const divIci = divisionDe(etat, acheteur);
  const divLaBas = actuel ? divisionDe(etat, actuel) : null;
  if (divLaBas === 1 && divIci === 2) ajouter('division', -0.2, '', 'il refuse de descendre en deuxième division');
  if (divLaBas === 2 && divIci === 1) ajouter('division', 0.12, "c'est l'occasion de jouer en première division", '');

  if (actuel && etat.jour - j.arrivee > 730 && j.moral > 50) ajouter('fidelite', -0.25 * j.traits.loyaute, '', 'il est attaché à son club');
  if (actuel && j.moral < 40) ajouter('envie', 0.2, "il n'est pas heureux dans son club", '');
  else if (actuel && j.tempsJeu < 0.3 && tdj !== 'remplacant') ajouter('envie', 0.2, 'il veut jouer davantage', '');
  if (actuel && j.enVente) ajouter('vente', 0.25, 'son club cherche à le vendre', '');
  else if (actuel && j.contrat && j.contrat.fin <= etat.saison) ajouter('contrat', 0.08, 'son contrat se termine', '');
  if (!actuel) ajouter('libre', 0.15, 'il veut retrouver un club', '');
  // un joueur âgé cherche de la durée
  if (j.age >= 31) ajouter('duree', 0.05 * (o.duree - 2), 'la durée du contrat le rassure', 'le contrat est trop court pour lui');
  return res;
}

/** Utilité d'une offre pour le joueur (≥ 0 : il accepte). */
export function utiliteOffre(etat: EtatJeu, o: OffreExaminee): number {
  const somme = facteursOffre(etat, o).reduce((s, f) => s + f.poids, 0);
  // Une petite part d'humeur, la même toute la saison pour ce joueur et ce club : une meilleure offre ne peut pas déplaire davantage.
  return somme + rng(etat.graine, 'utilite', o.joueur, o.acheteur, etat.saison).normal(0, 0.05);
}

/** Les deux principales raisons dans un sens (favorables ou défavorables), ou null si rien ne pèse vraiment. */
export function motifs(facteurs: { poids: number; texte: string }[], favorable: boolean): string | null {
  const tri = facteurs.filter((f) => (favorable ? f.poids >= 0.05 : f.poids <= -0.05)).sort((a, b) => Math.abs(b.poids) - Math.abs(a.poids));
  return tri.length ? tri.slice(0, 2).map((f) => f.texte).join(' et ') : null;
}

/** Pourquoi le joueur accepte ou refuse, d'après les éléments qui ont réellement pesé. */
export function raisonChoix(etat: EtatJeu, o: OffreExaminee, accepte: boolean): string {
  return motifs(facteursOffre(etat, o), accepte)
    ?? (accepte ? "l'ensemble du projet lui convient" : 'les conditions ne sont pas assez convaincantes');
}

const AVANTAGE: Partial<Record<FacteurChoix['cle'], string>> = {
  salaire: 'un meilleur salaire', prestige: 'un club plus prestigieux', niveau: 'un club plus prestigieux', temps: 'plus de temps de jeu',
  place: 'plus de temps de jeu', promesse: 'un rôle plus important', europe: "une coupe d'Europe plus relevée", division: 'une meilleure division', duree: 'un contrat plus long',
};

/** Ce qui a fait pencher la balance entre l'offre retenue et une autre (null : presque rien). */
export function avantageDe(etat: EtatJeu, choisie: OffreExaminee, autre: OffreExaminee): string | null {
  const total = (fs: FacteurChoix[], cle: FacteurChoix['cle']) => fs.filter((f) => f.cle === cle).reduce((s, f) => s + f.poids, 0);
  const a = facteursOffre(etat, choisie), b = facteursOffre(etat, autre);
  const [mieux] = (Object.keys(AVANTAGE) as FacteurChoix['cle'][]).map((cle) => ({ cle, d: total(a, cle) - total(b, cle) }))
    .filter((x) => x.d > 0.04).sort((x, y) => y.d - x.d);
  return mieux ? AVANTAGE[mieux.cle]! : null;
}

/** Salaire qui rendrait l'offre acceptable pour le joueur. */
export function salairePourAccord(o: Offre, u: number): number {
  const partPrime = 1.15 * (o.primeSignature ?? 0) / Math.max(1, o.duree);
  const effectifVoulu = (o.salaire + partPrime) * Math.exp((0.05 - u) / 1.2);
  return arrondiMarche(Math.max(o.salaire, effectifVoulu - partPrime));
}

export type ReponseJoueur = { type: 'accepte'; raison?: string } | { type: 'contre'; salaire: number; raison?: string } | { type: 'refuse'; raison: string };

export function reponseJoueur(etat: EtatJeu, o: Offre): ReponseJoueur {
  const u = utiliteOffre(etat, o);
  if (u >= 0) return { type: 'accepte', raison: raisonChoix(etat, o, true) };
  const raison = raisonChoix(etat, o, false);
  if (o.type !== 'pret' && u >= -0.45 && o.echanges < 4) return { type: 'contre', salaire: salairePourAccord(o, u), raison };
  return { type: 'refuse', raison };
}

// ───────────────────────── Prolongation de contrat ─────────────────────────

/** Salaire de référence et envie de rester d'un joueur à qui l'on propose de prolonger (salaire mis à part). */
function enviesProlongation(etat: EtatJeu, j: Joueur, club: Club, duree: number) {
  let demande = salaireMarche(j, club) * (1 + 0.15 * j.traits.ambition) * difficulteClub(etat, club).salaire;
  if (j.moral < 40) demande *= 1.15;
  if (j.contrat && j.contrat.fin <= etat.saison) demande *= 1.1;
  demande = Math.max(demande, (j.contrat?.salaire ?? 0) * 0.95);
  const attendue = reputationAttendue(j);
  const europe = europeDe(etat, club.id);
  const facteurs: [number, string, string][] = [
    [(j.tempsJeu - 0.5) * 0.6, 'il a un rôle important ici', 'il veut plus de temps de jeu'],
    [(j.moral - 50) / 100, 'il se sent bien au club', "il n'est pas heureux au club"],
    [(club.reputation - attendue) / 40, 'le club correspond à ses ambitions', "il vise un club d'un meilleur niveau"],
    [j.traits.loyaute * 0.2, 'il est attaché au club', ''],
    [europe ? (europe === 'LDC' ? 0.08 : 0.04) : attendue >= 60 ? -0.08 : 0, "le club joue une coupe d'Europe", "il veut jouer une coupe d'Europe"],
    [j.age >= 31 ? 0.05 * (duree - 1) : j.age <= 23 && duree >= 4 && j.tempsJeu < 0.4 ? -0.15 : 0, 'la durée du contrat le rassure', "il ne veut pas s'engager aussi longtemps sans jouer"],
  ];
  // humeur stable sur toute la saison : revenir le lendemain ne change pas sa réponse
  const envie = facteurs.reduce((s, f) => s + f[0], 0) + rng(etat.graine, 'prolongation', j.id, etat.saison).normal(0, 0.05);
  return { demande, facteurs, envie };
}

/** Salaire que le joueur demande vraiment pour prolonger sur cette durée : le proposer suffit (s'il veut rester). */
export function demandeProlongation(etat: EtatJeu, j: Joueur, club: Club, duree: number): number {
  const { demande, envie } = enviesProlongation(etat, j, club, duree);
  return arrondiMarche(demande * Math.exp((0.05 - envie) / 1.2));
}

export function reponseProlongation(etat: EtatJeu, j: Joueur, club: Club, salaire: number, duree: number): ReponseJoueur {
  const { demande, facteurs, envie } = enviesProlongation(etat, j, club, duree);
  const argent = 1.2 * Math.log(Math.max(0.05, salaire / demande));
  const texte = (favorable: boolean) => motifs(facteurs.map(([poids, pour, contre]) => ({ poids, texte: poids > 0 ? pour : contre })), favorable);
  if (argent + envie >= 0) return { type: 'accepte', raison: texte(true) ?? 'la proposition lui convient' };
  // envie de rester, salaire mis à part : s'il faudrait plus du double, il est décidé à partir
  if (envie < -0.9) return { type: 'refuse', raison: `${texte(false) ?? 'il ne croit pas au projet du club'}.` };
  return { type: 'contre', salaire: arrondiMarche(demande * Math.exp((0.05 - envie) / 1.2)), raison: texte(false) ?? undefined };
}
