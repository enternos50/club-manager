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

/** Utilité d'une offre pour le joueur (≥ 0 : il accepte). */
export function utiliteOffre(etat: EtatJeu, o: Offre): number {
  const j = etat.joueurs[o.joueur];
  const acheteur = etat.clubs[o.acheteur];
  const actuel = j.clubId ? etat.clubs[j.clubId] : null;
  const r = rng(etat.graine, 'utilite', o.id, o.echanges);
  const tdj = tempsDeJeuProbable(etat, j, acheteur);
  if (o.type === 'pret') {
    const gain = scoreTempsDeJeu(tdj) - (j.tempsJeu - 0.5);
    return gain + (acheteur.reputation - (actuel?.reputation ?? 30)) / 100 + r.normal(0, 0.1);
  }
  const demande = salaireDemande(etat, j, acheteur);
  // La prime à la signature compte comme du salaire étalé sur le contrat (un peu plus, car versée tout de suite).
  const salaireEffectif = o.salaire + 1.15 * (o.primeSignature ?? 0) / Math.max(1, o.duree);
  let u = 1.2 * Math.log(Math.max(0.05, salaireEffectif / demande));
  const repActuelle = actuel?.reputation ?? Math.min(40, reputationAttendue(j) - 15);
  u += j.traits.ambition * (acheteur.reputation - repActuelle) / 25;
  u += (acheteur.reputation - reputationAttendue(j)) / 60;
  u += scoreTempsDeJeu(tdj);
  if (o.tempsDeJeu === 'titulaire' && tdj !== 'remplacant') u += 0.08;
  if (actuel && etat.jour - j.arrivee > 730 && j.moral > 50) u -= 0.25 * j.traits.loyaute;
  if (actuel && (j.moral < 40 || (j.tempsJeu < 0.3 && tdj !== 'remplacant'))) u += 0.2;
  if (!actuel) u += 0.15; // un joueur libre veut retrouver un club
  return u + r.normal(0, 0.12);
}

/** Salaire qui rendrait l'offre acceptable pour le joueur. */
export function salairePourAccord(o: Offre, u: number): number {
  const partPrime = 1.15 * (o.primeSignature ?? 0) / Math.max(1, o.duree);
  const effectifVoulu = (o.salaire + partPrime) * Math.exp((0.05 - u) / 1.2);
  return arrondiMarche(Math.max(o.salaire, effectifVoulu - partPrime));
}

export type ReponseJoueur = { type: 'accepte' } | { type: 'contre'; salaire: number } | { type: 'refuse'; raison: string };

export function reponseJoueur(etat: EtatJeu, o: Offre): ReponseJoueur {
  const u = utiliteOffre(etat, o);
  if (u >= 0) return { type: 'accepte' };
  if (o.type === 'pret') return { type: 'refuse', raison: 'Le joueur ne veut pas être prêté là-bas.' };
  if (u >= -0.45 && o.echanges < 4) return { type: 'contre', salaire: salairePourAccord(o, u) };
  const acheteur = etat.clubs[o.acheteur];
  const raison = acheteur.reputation < reputationAttendue(etat.joueurs[o.joueur]) - 15
    ? "Le joueur vise un club plus ambitieux." : 'Le joueur ne souhaite pas venir.';
  return { type: 'refuse', raison };
}

// ───────────────────────── Prolongation de contrat ─────────────────────────

export function reponseProlongation(etat: EtatJeu, j: Joueur, club: Club, salaire: number, duree: number): ReponseJoueur {
  // même humeur toute la journée : accepter sa contre-demande suffit toujours
  const r = rng(etat.graine, 'prolongation', j.id, etat.jour);
  let demande = salaireMarche(j, club) * (1 + 0.15 * j.traits.ambition) * difficulteClub(etat, club).salaire;
  if (j.moral < 40) demande *= 1.15;
  if (j.contrat && j.contrat.fin <= etat.saison) demande *= 1.1;
  demande = Math.max(demande, (j.contrat?.salaire ?? 0) * 0.95);
  let u = 1.2 * Math.log(Math.max(0.05, salaire / demande));
  u += (j.tempsJeu - 0.5) * 0.6 + (j.moral - 50) / 100;
  u += (club.reputation - reputationAttendue(j)) / 40;
  u += j.traits.loyaute * 0.2;
  if (j.age >= 31) u += 0.05 * (duree - 1);
  if (j.age <= 23 && duree >= 4 && j.tempsJeu < 0.4) u -= 0.15;
  u += r.normal(0, 0.1);
  if (u >= 0) return { type: 'accepte' };
  // envie de rester, salaire mis à part : s'il faudrait plus du double, il est décidé à partir
  const envie = u - 1.2 * Math.log(Math.max(0.05, salaire / demande));
  if (envie < -0.9) return { type: 'refuse', raison: j.tempsJeu < 0.35 ? 'Il veut plus de temps de jeu ailleurs.' : "Il ne croit pas au projet du club." };
  return { type: 'contre', salaire: arrondiMarche(demande * Math.exp((0.05 - envie) / 1.2)) };
}
