/**
 * Négociations en direct : le manager propose, l'autre partie répond tout de suite.
 * Achat : d'abord le prix avec le club, puis le contrat avec le joueur. Vente : le prix avec l'acheteur.
 * Chaque interlocuteur a une patience limitée ; à zéro, il rompt les discussions.
 * Un club demande parfois quelques jours ; un joueur d'accord réfléchit, et d'autres clubs peuvent entrer dans la course.
 */
import { finMercato, mercatoOuvert } from '../dates';
import { budgetDisponible } from './offres';
import { borner, rng } from '../rng';
import { difficulte, difficulteClub } from '../reglages';
import { arrondiMarche, formaterMontant } from '../util';
import { facteursOffre, motifs, prixDemande, raisonChoix, rangDansEffectif, reponseClubPret, reputationAttendue, salaireDemande, salairePourAccord, utiliteOffre } from './negociation';
import { boiteDossier } from '../boite';
import { blocageRecrutement, libreDeRenom, primeManquante, salaireSansPrime } from './gardes';
import { conclure, offreActive, passerAuJoueur, vientDeLeVendre } from './offres';
import type { ClubId, EtatJeu, Joueur, Offre } from '../types';

/** Jour de réponse après `jours` d'attente, sans dépasser la fin du mercato (égal à aujourd'hui = pas d'attente). */
function echeance(etat: EtatJeu, jours: number): number {
  return Math.min(etat.jour + jours, finMercato(etat.jour) ?? etat.jour + jours);
}

export const PATIENCE_MAX = 4;

/** Patience des interlocuteurs du manager humain, selon la difficulté (4 en « moyen »). */
export function patienceMax(etat: EtatJeu): number {
  return difficulte(etat).patience;
}

export interface Proposition {
  action: 'proposer' | 'accepter' | 'abandonner';
  montant?: number;
  salaire?: number;
  duree?: number;
  primeSignature?: number;
}

function dire(etat: EtatJeu, o: Offre, qui: 'moi' | 'club' | 'joueur', texte: string): void {
  (o.dialogue ??= []).push({ qui, texte });
  o.journal.push({ jour: etat.jour, texte: qui === 'moi' ? `Vous : ${texte}` : texte });
}

/** À partir de cet enthousiasme, le joueur signe sans réfléchir. */
const ENVIE_IMMEDIATE = 0.3;

/** Le club veut s'en séparer : joueur mis en vente ou tout au fond de l'effectif. */
function indesirable(etat: EtatJeu, o: Offre): boolean {
  const j = etat.joueurs[o.joueur];
  return j.enVente || rangDansEffectif(etat, j, etat.clubs[o.vendeur!]) > 18;
}

/** Chances qu'un autre club s'intéresse à ce joueur en même temps que nous. */
function convoitise(j: Joueur): number {
  if (j.age >= 33) return 0.05;
  const jeune = j.age <= 23 ? 0.15 : j.age >= 30 ? -0.2 : 0;
  return borner(0.35 + (j.note - 76) * 0.04 + jeune, 0.05, 0.85);
}

/** Renvoie un message d'erreur, ou null si la discussion a avancé. */
export function discuter(etat: EtatJeu, clubId: ClubId, offreId: string, p: Proposition): string | null {
  const o = etat.offres.find((x) => x.id === offreId);
  if (!o || !offreActive(o)) return 'Cette négociation est terminée.';
  if (o.type !== 'libre' && !mercatoOuvert(etat.jour)) return 'Le mercato est fermé.';
  o.patience ??= patienceMax(etat);
  const phaseClub = o.statut === 'attente_club' || o.statut === 'contre_club';
  if (o.vendeur === clubId) return phaseClub ? vendre(etat, o, p) : "La balle est dans le camp du joueur.";
  if (o.acheteur !== clubId) return 'Cette négociation ne vous concerne pas.';
  if (p.action === 'abandonner') {
    o.statut = 'retiree';
    dire(etat, o, 'moi', 'Nous arrêtons les discussions.');
    return null;
  }
  if (phaseClub && o.reflexion) return 'Le club réfléchit encore : attends sa réponse.';
  return phaseClub ? acheterAuClub(etat, o, p) : convaincreJoueur(etat, o, p);
}

function accordClub(etat: EtatJeu, o: Offre): void {
  passerAuJoueur(etat, o, 3);
  o.patience = patienceMax(etat);
  o.contreSalaire = null;
  o.reflexion = false;
}

function acheterAuClub(etat: EtatJeu, o: Offre, p: Proposition): string | null {
  const vendeur = etat.clubs[o.vendeur!];
  const acheteur = etat.clubs[o.acheteur];
  const j = etat.joueurs[o.joueur];
  if (p.action === 'accepter') {
    if (o.contreMontant === null) return "Le club n'a pas encore fait de contre-proposition.";
    const b = blocageRecrutement(etat, { ...o, montant: o.contreMontant });
    if (b) return b;
    o.montant = o.contreMontant;
    dire(etat, o, 'moi', `D'accord pour ${formaterMontant(o.montant)}.`);
    dire(etat, o, 'club', `Marché conclu. Vous pouvez parler à ${j.nom}.`);
    accordClub(etat, o);
    return null;
  }
  const montant = Math.round(p.montant ?? o.montant);
  if (montant < 0) return 'Montant invalide.';
  const blocage = blocageRecrutement(etat, { ...o, montant });
  if (blocage) return blocage;
  o.montant = montant;
  o.echanges++;
  o.decision = etat.jour + 3;
  dire(etat, o, 'moi', o.type === 'pret'
    ? `Prêt avec ${Math.round(o.pret!.partSalaire * 100)} % du salaire pris en charge.`
    : `Nous proposons ${formaterMontant(montant)}.`);

  const r = rng(etat.graine, 'patienter', o.id, o.echanges);
  const retour = echeance(etat, r.entier(1, 3));
  if (retour > etat.jour && !indesirable(etat, o) && r.chance(o.echanges === 1 ? 0.35 : 0.12)) {
    o.reflexion = true;
    o.statut = 'attente_club';
    o.decision = retour;
    dire(etat, o, 'club', `Laissez-nous en discuter. Réponse dans ${retour - etat.jour} jour(s).`);
    return null;
  }
  return repondreClub(etat, o);
}

/** Le club vendeur répond à la dernière proposition (tout de suite, ou après réflexion). */
export function repondreClub(etat: EtatJeu, o: Offre): null {
  const vendeur = etat.clubs[o.vendeur!];
  const acheteur = etat.clubs[o.acheteur];
  const j = etat.joueurs[o.joueur];
  const montant = o.montant;
  o.reflexion = false;
  o.decision = etat.jour + 3;

  if (o.type === 'pret') {
    const rep = reponseClubPret(etat, o, vendeur);
    if (rep.type === 'refuse') { o.statut = 'refusee'; dire(etat, o, 'club', `Non : ${rep.raison}`); }
    else {
      if (rep.type === 'contre') o.pret!.partSalaire = 1;
      dire(etat, o, 'club', rep.type === 'contre' ? 'Oui, à condition que vous preniez tout son salaire.' : "D'accord pour le prêt.");
      accordClub(etat, o);
    }
    return null;
  }

  const prix = prixDemande(etat, j, vendeur, acheteur);
  // Un club qui veut se séparer du joueur ne chipote pas.
  if (montant >= prix * (indesirable(etat, o) ? 0.9 : 1) * difficulteClub(etat, acheteur).seuilClub || (o.contreMontant !== null && montant >= o.contreMontant)) {
    dire(etat, o, 'club', `Marché conclu. Vous pouvez parler à ${j.nom}.`);
    accordClub(etat, o);
    return null;
  }
  const ratio = prix > 0 ? montant / prix : 1;
  o.patience! -= ratio < 0.6 ? 2 : 1;
  if (o.patience! <= 0) {
    o.statut = 'refusee';
    dire(etat, o, 'club', 'Nous arrêtons là : nos positions sont trop éloignées.');
    return null;
  }
  // La demande du club baisse un peu à chaque tour sans jamais descendre sous son vrai prix.
  const demande = arrondiMarche(prix * (1 + 0.04 * (Math.min(o.patience!, PATIENCE_MAX) - 1)));
  o.contreMontant = Math.max(prix, o.contreMontant === null ? demande : Math.min(o.contreMontant, demande));
  o.statut = 'contre_club';
  dire(etat, o, 'club', ratio < 0.6
    ? `C'est beaucoup trop bas. Nous en voulons ${formaterMontant(o.contreMontant)}.`
    : ratio < 0.85 ? `Il faudra faire un effort : ${formaterMontant(o.contreMontant)}.`
    : `On se rapproche. À ${formaterMontant(o.contreMontant)}, c'est oui.`);
  return null;
}

function convaincreJoueur(etat: EtatJeu, o: Offre, p: Proposition): string | null {
  const acheteur = etat.clubs[o.acheteur];
  const j = etat.joueurs[o.joueur];
  if (p.action === 'accepter') {
    if (o.contreSalaire === null) return "Le joueur n'a pas encore fait de demande.";
    const b = blocageRecrutement(etat, { ...o, salaire: o.contreSalaire });
    if (b) return b;
    const manque = primeManquante(etat, { ...o, salaire: o.contreSalaire });
    if (manque) return `Il manque encore ${formaterMontant(manque)} de prime à la signature.`;
    o.salaire = o.contreSalaire;
    dire(etat, o, 'moi', `D'accord pour ${formaterMontant(o.salaire)} par an.`);
    accordJoueur(etat, o, utiliteOffre(etat, o));
    return null;
  }
  const salaire = Math.round(p.salaire ?? o.salaire);
  const duree = p.duree ?? o.duree;
  const prime = o.type === 'pret' ? 0 : Math.max(0, Math.round(p.primeSignature ?? o.primeSignature ?? 0));
  if (salaire <= 0 || duree < 1 || duree > 5) return 'Salaire ou durée de contrat invalide.';
  const blocage = blocageRecrutement(etat, { ...o, salaire, primeSignature: prime });
  if (blocage) return blocage;
  const enReflexion = !!o.reflexion;
  const ameliore = enReflexion && salaire >= o.salaire && prime >= (o.primeSignature ?? 0) && duree === o.duree;
  const atteintSaDemande = o.contreSalaire !== null && salaire >= o.contreSalaire && duree === o.duree && prime >= (o.primeSignature ?? 0);
  o.salaire = salaire;
  o.duree = duree;
  o.primeSignature = prime || undefined;
  o.echanges++;
  if (!enReflexion) o.decision = etat.jour + 3;
  dire(etat, o, 'moi', o.type === 'pret'
    ? 'Nous aimerions te prendre en prêt.'
    : `Nous te proposons ${formaterMontant(salaire)} par an sur ${duree} saison(s)${prime ? `, avec ${formaterMontant(prime)} de prime` : ''}.`);

  if (ameliore) {
    dire(etat, o, 'joueur', 'Bien noté, cela compte dans ma réflexion.');
    return null;
  }
  const u = utiliteOffre(etat, o);
  const manque = primeManquante(etat, o);
  if (!manque && (atteintSaDemande || u >= 0)) {
    accordJoueur(etat, o, u);
    return null;
  }
  o.reflexion = false;
  o.accordPrincipe = false;
  if (enReflexion) o.decision = etat.jour + 3;
  if (o.type === 'pret' || u < -1) {
    o.statut = 'refusee_joueur';
    j.refusNegociationJusqua = etat.jour + 14; delete j.refusRaison;
    o.raison = raisonChoix(etat, o, false);
    dire(etat, o, 'joueur', `Désolé, ce projet ne m'intéresse pas (${o.raison}).`);
    return null;
  }
  o.patience! -= u < -0.45 ? 2 : 1;
  if (o.patience! <= 0) {
    o.statut = 'refusee_joueur';
    j.refusNegociationJusqua = etat.jour + 14; delete j.refusRaison;
    o.raison = raisonChoix(etat, o, false);
    dire(etat, o, 'joueur', `On ne trouvera pas d'accord (${o.raison}). Je préfère en rester là.`);
    return null;
  }
  const voulu = manque ? Math.max(salaireSansPrime(etat, o), u < 0 ? salairePourAccord(o, u) : salaire) : salairePourAccord(o, u);
  o.contreSalaire = voulu;
  if (manque) {
    o.statut = 'contre_joueur';
    o.raison = 'libre, il attend une prime à la signature';
    dire(etat, o, 'joueur', `Je suis libre : il me faut une prime à la signature d'au moins ${formaterMontant((o.primeSignature ?? 0) + manque)}, ou ${formaterMontant(voulu)} par an.`);
    return null;
  }
  o.statut = 'contre_joueur';
  // ce qui le freine, salaire compris : la somme demandée compense le reste
  const frein = motifs(facteursOffre(etat, o), false);
  o.raison = frein ?? undefined;
  const demande = u < -0.45
    ? `Franchement, c'est loin de ce que j'attends. Il me faudrait ${formaterMontant(voulu)} par an.`
    : `C'est intéressant. À ${formaterMontant(voulu)} par an, je signe.`;
  dire(etat, o, 'joueur', frein ? `${demande} Ce qui me retient : ${frein}.` : demande);
  return null;
}

function accordJoueur(etat: EtatJeu, o: Offre, envie: number): void {
  o.contreSalaire = null;
  o.accordPrincipe = true;
  o.raison = raisonChoix(etat, o, true);
  const r = rng(etat.graine, 'reflexion', o.id);
  // un joueur libre de renom ne signe jamais sur-le-champ
  const renom = !!etat.clubs[o.acheteur].manager && libreDeRenom(etat.joueurs[o.joueur]);
  const retour = o.reflexion ? o.decision : renom ? etat.jour + r.entier(5, 10) : echeance(etat, r.entier(2, 4));
  const emballe = !renom && !o.reflexion && envie >= ENVIE_IMMEDIATE;
  if (o.type === 'pret' || emballe || retour <= etat.jour) {
    dire(etat, o, 'joueur', emballe ? "C'est exactement ce que je voulais, je signe tout de suite !" : 'Ça me va, je signe !');
    conclure(etat, o);
    return;
  }
  const nouveau = !o.reflexion;
  o.reflexion = true;
  o.statut = 'attente_joueur';
  o.decision = retour;
  dire(etat, o, 'joueur', `Les conditions me plaisent (${o.raison}). Laissez-moi réfléchir : je vous réponds dans ${retour - etat.jour} jour(s).`);
  if (nouveau) {
    const chances = convoitise(etat.joueurs[o.joueur]);
    const tirage = r.suivant();
    const rivaux = tirage < chances * 0.3 ? 2 : tirage < chances ? 1 : 0;
    for (let i = 0; i < Math.max(renom ? 1 : 0, rivaux); i++) ajouterConcurrent(etat, o);
  }
}

/** Un club de l'ordinateur entre dans la course pour un joueur qui réfléchit. */
function ajouterConcurrent(etat: EtatJeu, o: Offre): void {
  const j = etat.joueurs[o.joueur];
  const surLeDossier = new Set(etat.offres.filter((x) => x.joueur === j.id && offreActive(x)).map((x) => x.acheteur));
  if (surLeDossier.size >= 4) return;
  const vise = reputationAttendue(j);
  const candidats = Object.values(etat.clubs).filter((c) => !c.manager && c.id !== o.vendeur && c.id !== o.acheteur && !surLeDossier.has(c.id) && !vientDeLeVendre(etat, c.id, j)
    && c.reputation >= vise - 12 && c.reputation <= vise + 22 && c.effectif.length < 30 && budgetDisponible(etat, c) >= o.montant);
  if (!candidats.length) return;
  const r = rng(etat.graine, 'concurrent', o.id, etat.jour, surLeDossier.size);
  const club = r.choisir(candidats);
  etat.compteurs.offre += 1;
  etat.offres.push({
    id: `o${etat.compteurs.offre}`, joueur: j.id, acheteur: club.id, vendeur: o.vendeur, type: o.type, montant: o.montant,
    salaire: arrondiMarche(salaireDemande(etat, j, club) * r.reel(0.95, 1.2)), duree: o.duree, tempsDeJeu: 'rotation', pret: null,
    statut: 'attente_joueur', creee: etat.jour, decision: o.decision, contreMontant: null, contreSalaire: null, echanges: 0,
    journal: [{ jour: etat.jour, texte: `${club.nom} entre dans la course.` }],
  });
}

/** Chaque matin : réponses des clubs qui avaient demandé du temps, nouveaux clubs sur les dossiers en réflexion. */
export function traiterReflexions(etat: EtatJeu): void {
  for (const o of [...etat.offres]) {
    if (!o.reflexion || !offreActive(o)) continue;
    if (o.statut === 'attente_club' && o.decision <= etat.jour) {
      repondreClub(etat, o);
      boiteDossier(etat, o, etat.clubs[o.acheteur].manager!);
    } else if (o.statut === 'attente_joueur' && o.decision > etat.jour && rng(etat.graine, 'course', o.id, etat.jour).chance(0.22 * convoitise(etat.joueurs[o.joueur]))) {
      ajouterConcurrent(etat, o);
    }
  }
}

/** Plus haut prix que l'acheteur (géré par l'ordinateur) accepte de payer ; fixe pour une offre donnée. */
function plafondAcheteur(etat: EtatJeu, o: Offre, offreInitiale: number): number {
  const r = rng(etat.graine, 'plafond', o.id);
  const j = etat.joueurs[o.joueur];
  // en Débutant les acheteurs paient un peu plus cher le joueur de l'humain, en Difficile un peu moins
  const coef = difficulteClub(etat, o.vendeur ? etat.clubs[o.vendeur] : null).plafondAcheteur;
  const envie = Math.max(offreInitiale * r.reel(1.05, 1.3), j.valeur * r.reel(0.95, 1.3)) * coef;
  return Math.max(offreInitiale, Math.min(arrondiMarche(envie), etat.clubs[o.acheteur].finances.solde));
}

function vendre(etat: EtatJeu, o: Offre, p: Proposition): string | null {
  const acheteur = etat.clubs[o.acheteur];
  const j = etat.joueurs[o.joueur];
  o.offreInitiale ??= o.montant;
  if (p.action === 'abandonner') {
    o.statut = 'refusee';
    dire(etat, o, 'moi', `${j.nom} n'est pas à vendre à ces conditions.`);
    return null;
  }
  if (p.action === 'accepter') {
    dire(etat, o, 'moi', o.type === 'pret' ? "D'accord pour le prêt." : `D'accord pour ${formaterMontant(o.montant)}.`);
    dire(etat, o, 'club', `Parfait. Il nous reste à convaincre ${j.nom}.`);
    passerAuJoueur(etat, o, 1);
    return null;
  }
  if (o.type === 'pret') return 'Un prêt se discute par oui ou non.';
  const voulu = Math.round(p.montant ?? 0);
  if (voulu <= 0) return 'Montant invalide.';
  o.echanges++;
  o.decision = etat.jour + 3;
  dire(etat, o, 'moi', `Nous demandons ${formaterMontant(voulu)}.`);
  const plafond = plafondAcheteur(etat, o, o.offreInitiale);
  if (voulu <= plafond) {
    o.montant = voulu;
    dire(etat, o, 'club', `Marché conclu. Il nous reste à convaincre ${j.nom}.`);
    passerAuJoueur(etat, o, 1);
    return null;
  }
  o.patience! -= voulu > plafond * 1.5 ? 2 : 1;
  if (o.patience! <= 0) {
    o.statut = 'refusee';
    dire(etat, o, 'club', `${acheteur.nom} se retire du dossier : c'est trop cher.`);
    return null;
  }
  const relance = Math.min(plafond, arrondiMarche(o.montant + (plafond - o.montant) * 0.5));
  const monte = relance > o.montant;
  o.montant = Math.max(o.montant, relance);
  dire(etat, o, 'club', monte
    ? `C'est trop. Nous pouvons monter à ${formaterMontant(o.montant)}.`
    : `Nous ne pouvons pas aller au-delà de ${formaterMontant(o.montant)}.`);
  return null;
}
