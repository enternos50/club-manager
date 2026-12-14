/**
 * Cycle de vie des offres (transferts, prêts, joueurs libres, clauses libératoires),
 * conclusion des transferts, fin des prêts, fin des contrats.
 */
import { debutSaison, mercatoOuvert } from '../dates';
import { rng } from '../rng';
import { actualite, actualiteSiHumain, ajouterALEffectif, enregistrerMouvement, estHumain, formaterMontant, retirerDeLEffectif } from '../util';
import { boiteDossier, boiteOffreRecue } from '../boite';
import { avantageDe, raisonChoix, reponseClubPret, reponseClubTransfert, reponseJoueur, utiliteOffre } from './negociation';
import { budgetTransferts, margeSalariale } from '../club/finances';
import { traiterReflexions } from './direct';
import { blocageRecrutement, indemniteLiberation, libreDeRenom, plancherOption, primeManquante, salaireSansPrime } from './gardes';
import { salaireDemande } from './negociation';
import type { Club, ClubId, EtatJeu, Joueur, Offre, StatutOffre, TempsDeJeu, TypeOffre } from '../types';

export const STATUTS_ACTIFS: StatutOffre[] = ['attente_club', 'contre_club', 'attente_joueur', 'contre_joueur'];

export function offreActive(o: Offre): boolean {
  return STATUTS_ACTIFS.includes(o.statut);
}

/** Club propriétaire du joueur (le club prêteur si le joueur est prêté). */
export function proprietaire(j: Joueur): ClubId | null {
  return j.pret ? j.pret.clubPreteur : j.clubId;
}

/** Un club de l'ordinateur ne rachète pas un joueur qu'il a vendu il y a moins de deux ans. */
export function vientDeLeVendre(etat: EtatJeu, clubId: ClubId, j: Joueur): boolean {
  return j.ancienClub?.club === clubId && etat.jour - j.ancienClub.jour < 730;
}

export interface ParamsOffre {
  joueur: string;
  type: TypeOffre;
  montant: number;
  salaire: number;
  /** Prime à la signature (versée au joueur). */
  primeSignature?: number;
  duree: number;
  tempsDeJeu?: TempsDeJeu;
  pret?: { partSalaire: number; optionAchat: number | null; obligationAchat: boolean };
}

function journal(etat: EtatJeu, o: Offre, texte: string): void {
  o.journal.push({ jour: etat.jour, texte });
}

/** Vérifie et enregistre une offre. Renvoie un message d'erreur en cas de refus immédiat. */
export function deposerOffre(etat: EtatJeu, acheteurId: ClubId, p: ParamsOffre): Offre | string {
  const j = etat.joueurs[p.joueur];
  const acheteur = etat.clubs[acheteurId];
  if (!j || !acheteur) return 'Joueur ou club inconnu.';
  if (j.clubId === acheteurId) return 'Ce joueur est déjà dans votre effectif.';
  if (j.pret) return 'Ce joueur est actuellement prêté : impossible de négocier avant la fin du prêt.';
  if (j.refusNegociationJusqua > etat.jour) return 'Le joueur refuse de négocier pour le moment.';
  if (!estHumain(etat, acheteurId) && vientDeLeVendre(etat, acheteurId, j)) return 'Ce club vient de vendre le joueur.';
  // Offre pour le joueur d'un manager : 3 clubs au plus en même temps, un nombre limité par mercato, et pas deux fois le même.
  const demarche = !estHumain(etat, acheteurId) && estHumain(etat, j.clubId);
  const fenetre = mercatoOuvert(etat.jour);
  const mercato = `${etat.saison}-${fenetre}`;
  const dejaVenus = j.courtisans?.mercato === mercato ? j.courtisans.clubs : [];
  if (demarche) {
    if (etat.offres.filter((o) => o.joueur === j.id && offreActive(o)).length >= 3) return 'Déjà trois clubs sur ce joueur.';
    if (dejaVenus.includes(acheteurId)) return 'Ce club a déjà fait une offre pendant ce mercato.';
    if (dejaVenus.length >= (fenetre === 'hiver' ? 4 : 6)) return 'Assez de clubs sur ce joueur pour ce mercato.';
  }
  const libre = !j.clubId;
  const type: TypeOffre = libre ? 'libre' : p.type;
  if (!libre && !mercatoOuvert(etat.jour)) return 'Le mercato est fermé (été : juillet-août, hiver : janvier).';
  if (type === 'clause' && !j.contrat?.clause) return "Ce joueur n'a pas de clause libératoire.";
  const montant = type === 'clause' ? j.contrat!.clause! : type === 'libre' ? 0 : Math.max(0, Math.round(p.montant));
  const prime = type === 'pret' ? 0 : Math.max(0, Math.round(p.primeSignature ?? 0));
  if (!estHumain(etat, acheteurId) && montant + prime > Math.max(0, acheteur.finances.solde)) return 'Fonds insuffisants pour cette offre.';
  if (p.salaire <= 0 || p.duree < 1 || p.duree > 5) return 'Salaire ou durée de contrat invalide.';
  if (acheteur.effectif.length >= 34) return 'Effectif complet (34 joueurs maximum).';
  if (etat.offres.some((o) => o.joueur === j.id && o.acheteur === acheteurId && offreActive(o))) return 'Vous avez déjà une offre en cours pour ce joueur.';
  const option = type === 'pret' ? p.pret?.optionAchat ?? null : null;
  if (option !== null && estHumain(etat, acheteurId) && !estHumain(etat, proprietaire(j)) && option < plancherOption(j)) {
    return `Option d'achat trop basse : le club demande au moins ${formaterMontant(plancherOption(j))}.`;
  }
  const blocage = blocageRecrutement(etat, {
    id: '', joueur: j.id, acheteur: acheteurId, type, montant, salaire: Math.round(p.salaire), primeSignature: prime,
    pret: type === 'pret' ? (p.pret ?? { partSalaire: 1, optionAchat: null, obligationAchat: false }) : null,
  });
  if (blocage) return blocage;
  etat.compteurs.offre += 1;
  const r = rng(etat.graine, 'offre', etat.compteurs.offre);
  const vendeur = proprietaire(j);
  const concurrente = etat.offres.find((o) => o.joueur === j.id && o.statut === 'attente_club');
  const o: Offre = {
    id: `o${etat.compteurs.offre}`, joueur: j.id, acheteur: acheteurId, vendeur, type, montant,
    salaire: Math.round(p.salaire), ...(prime > 0 ? { primeSignature: prime } : {}), duree: p.duree, tempsDeJeu: p.tempsDeJeu ?? 'rotation',
    pret: type === 'pret' ? (p.pret ?? { partSalaire: 1, optionAchat: null, obligationAchat: false }) : null,
    statut: type === 'clause' || type === 'libre' ? 'attente_joueur' : 'attente_club',
    creee: etat.jour,
    decision: 0, contreMontant: null, contreSalaire: null, echanges: 0, journal: [],
  };
  if (o.statut === 'attente_club') {
    // Les offres concurrentes sont étudiées ensemble.
    o.decision = concurrente ? Math.max(concurrente.decision, etat.jour + 1) : etat.jour + (estHumain(etat, vendeur) ? 3 : r.entier(1, 3));
    journal(etat, o, type === 'pret' ? `Proposition de prêt envoyée (${Math.round(o.pret!.partSalaire * 100)} % du salaire).` : `Offre de ${formaterMontant(montant)} envoyée.`);
    if (estHumain(etat, vendeur)) {
      actualite(etat, 'offre', `${acheteur.nom} fait une offre pour ${j.nom} : ${type === 'pret' ? 'prêt' : formaterMontant(montant)}.`, [vendeur!], etat.clubs[vendeur!].manager);
      boiteOffreRecue(etat, o);
    }
  } else {
    // un joueur libre de renom prend le temps de comparer
    o.decision = etat.jour + (estHumain(etat, acheteurId) && libreDeRenom(j) ? r.entier(5, 10) : r.entier(1, 2));
    journal(etat, o, type === 'clause' ? `Clause libératoire de ${formaterMontant(montant)} payée : le joueur doit donner son accord.` : `Proposition de contrat envoyée au joueur libre${prime > 0 ? ` (prime à la signature : ${formaterMontant(prime)})` : ''}.`);
  }
  if (demarche) j.courtisans = { mercato, clubs: [...dejaVenus, acheteurId] };
  etat.offres.push(o);
  return o;
}

/** Réponse d'un vendeur humain à une offre (ou d'un acheteur humain à une contre-proposition). */
export function repondreOffre(etat: EtatJeu, clubId: ClubId, offreId: string, reponse: 'accepter' | 'refuser' | 'contre', montant?: number, salaire?: number): string | null {
  const o = etat.offres.find((x) => x.id === offreId);
  if (!o || !offreActive(o)) return 'Offre introuvable ou terminée.';
  const r = rng(etat.graine, 'reponse', o.id, o.echanges);
  if (o.vendeur === clubId && o.statut === 'attente_club') {
    if (reponse === 'accepter') { passerAuJoueur(etat, o, r.entier(1, 2)); journal(etat, o, 'Le club vendeur accepte.'); }
    else if (reponse === 'refuser') { o.statut = 'refusee'; o.raison = 'le club vendeur ne veut pas le laisser partir'; journal(etat, o, 'Le club vendeur refuse.'); }
    else if (montant) { o.statut = 'contre_club'; o.contreMontant = Math.round(montant); o.decision = etat.jour + 3; o.echanges++; journal(etat, o, `Contre-proposition du vendeur : ${formaterMontant(montant)}.`); }
    return null;
  }
  if (o.acheteur === clubId) {
    if (o.statut === 'contre_club') {
      if (reponse === 'accepter' || (reponse === 'contre' && montant)) {
        const b = blocageRecrutement(etat, { ...o, montant: reponse === 'accepter' ? o.contreMontant! : Math.round(montant!) });
        if (b) return b;
      }
      if (reponse === 'accepter') { o.montant = o.contreMontant!; passerAuJoueur(etat, o, r.entier(1, 2)); journal(etat, o, 'Contre-proposition acceptée.'); }
      else if (reponse === 'refuser') { o.statut = 'retiree'; journal(etat, o, 'Négociation abandonnée.'); }
      else if (montant) {
        o.montant = Math.round(montant); o.statut = 'attente_club'; o.decision = etat.jour + 1; o.echanges++; journal(etat, o, `Nouvelle offre : ${formaterMontant(montant)}.`);
      }
      return null;
    }
    if (o.statut === 'contre_joueur') {
      if (reponse === 'accepter' || (reponse === 'contre' && salaire)) {
        const essai = { ...o, salaire: reponse === 'accepter' ? o.contreSalaire! : Math.round(salaire!) };
        const b = blocageRecrutement(etat, essai);
        if (b) return b;
        if (reponse === 'accepter' && primeManquante(etat, essai)) return 'Ce joueur libre attend aussi une prime à la signature.';
      }
      if (reponse === 'accepter') { o.salaire = o.contreSalaire!; conclure(etat, o); }
      else if (reponse === 'refuser') { o.statut = 'retiree'; journal(etat, o, 'Négociation abandonnée.'); }
      else if (salaire) { o.salaire = Math.round(salaire); o.statut = 'attente_joueur'; o.decision = etat.jour + 1; o.echanges++; journal(etat, o, `Nouveau salaire proposé : ${formaterMontant(salaire)}/an.`); }
      return null;
    }
  }
  return 'Aucune réponse attendue de votre part sur cette offre.';
}

export function retirerOffre(etat: EtatJeu, clubId: ClubId, offreId: string): string | null {
  const o = etat.offres.find((x) => x.id === offreId);
  if (!o || o.acheteur !== clubId || !offreActive(o)) return 'Offre introuvable.';
  o.statut = 'retiree';
  journal(etat, o, 'Offre retirée.');
  return null;
}

export function passerAuJoueur(etat: EtatJeu, o: Offre, delai: number): void {
  o.statut = 'attente_joueur';
  o.decision = etat.jour + delai;
}

/** Traitement quotidien des offres arrivées à échéance. */
export function traiterOffres(etat: EtatJeu): void {
  traiterReflexions(etat);
  // Club d'accord mais aucun contrat proposé à temps par le manager : le dossier tombe.
  for (const o of etat.offres) {
    if (o.statut === 'attente_joueur' && o.dialogue && !o.accordPrincipe && o.decision <= etat.jour && o.vendeur !== null && estHumain(etat, o.acheteur) && o.dialogue.at(-1)?.qui === 'club') {
      o.statut = 'expiree'; journal(etat, o, 'Aucun contrat proposé au joueur : il est passé à autre chose.'); notifierAcheteur(etat, o);
    }
  }
  const aujourdHui = etat.offres.filter((o) => offreActive(o) && o.decision <= etat.jour);
  // 1. Décisions des clubs vendeurs (gérés par l'ordinateur), offres concurrentes ensemble.
  const parJoueur = new Map<string, Offre[]>();
  for (const o of aujourdHui.filter((x) => x.statut === 'attente_club')) {
    if (estHumain(etat, o.vendeur)) { o.statut = 'expiree'; journal(etat, o, "Pas de réponse du club : l'offre expire."); continue; }
    if (!parJoueur.has(o.joueur)) parJoueur.set(o.joueur, []);
    parJoueur.get(o.joueur)!.push(o);
  }
  for (const offres of parJoueur.values()) decisionClub(etat, offres);

  // 2. Décisions des joueurs.
  const parJoueur2 = new Map<string, Offre[]>();
  for (const o of etat.offres.filter((x) => x.statut === 'attente_joueur' && x.decision <= etat.jour)) {
    if (!parJoueur2.has(o.joueur)) parJoueur2.set(o.joueur, []);
    parJoueur2.get(o.joueur)!.push(o);
  }
  for (const offres of parJoueur2.values()) decisionJoueur(etat, offres);

  // 3. Contre-propositions sans réponse.
  for (const o of etat.offres) {
    if ((o.statut === 'contre_club' || o.statut === 'contre_joueur') && o.decision <= etat.jour && estHumain(etat, o.acheteur)) {
      o.statut = 'expiree'; journal(etat, o, 'Délai de réponse dépassé.');
    }
  }
  // 4. Mercato fermé : les négociations de transfert s'arrêtent.
  if (!mercatoOuvert(etat.jour)) {
    for (const o of etat.offres) if (offreActive(o) && o.type !== 'libre') { o.statut = 'expiree'; journal(etat, o, 'Le mercato est fermé.'); }
  }
  // Nettoyage : on garde les offres récentes pour l'historique.
  etat.offres = etat.offres.filter((o) => offreActive(o) || etat.jour - o.creee < 60);
}

function decisionClub(etat: EtatJeu, offres: Offre[]): void {
  const vendeur = etat.clubs[offres[0].vendeur!];
  const reponses = offres.map((o) => ({ o, rep: o.type === 'pret' ? reponseClubPret(etat, o, vendeur) : reponseClubTransfert(etat, o, vendeur) }));
  const acceptees = reponses.filter((x) => x.rep.type === 'accepte');
  const meilleure = Math.max(0, ...acceptees.filter((x) => x.o.type !== 'pret').map((x) => x.o.montant));
  for (const { o, rep } of reponses) {
    const r = rng(etat.graine, 'delai', o.id, o.echanges);
    if (rep.type === 'accepte') {
      // en cas de concurrence, le club ne garde que les meilleures offres de transfert
      if (o.type !== 'pret' && o.montant < meilleure * 0.95) {
        o.statut = 'refusee'; journal(etat, o, 'Le club a accepté une offre plus élevée.'); continue;
      }
      journal(etat, o, `${vendeur.nom} accepte. Le joueur va donner sa réponse.`);
      passerAuJoueur(etat, o, r.entier(1, 2));
    } else if (rep.type === 'contre') {
      o.statut = 'contre_club'; o.contreMontant = rep.montant; o.echanges++; o.decision = etat.jour + 3;
      journal(etat, o, o.type === 'pret' ? `${vendeur.nom} demande que vous preniez tout le salaire.` : `${vendeur.nom} fait une contre-proposition : ${formaterMontant(rep.montant)}.`);
      if (o.type === 'pret') { o.pret!.partSalaire = 1; }
    } else {
      o.statut = 'refusee'; o.raison = `${vendeur.nom} : ${rep.raison}`; journal(etat, o, `${vendeur.nom} refuse : ${rep.raison}`);
    }
    notifierAcheteur(etat, o);
  }
}

function decisionJoueur(etat: EtatJeu, offres: Offre[]): void {
  const j = etat.joueurs[offres[0].joueur];
  if (offres.some((o) => o.type !== 'libre') && !mercatoOuvert(etat.jour)) return;
  // Le joueur compare toutes les offres que les clubs ont acceptées.
  const classees = offres.map((o) => ({ o, u: utiliteOffre(etat, o) })).sort((a, b) => b.u - a.u);
  // Un manager a trouvé un accord : le joueur choisit entre lui et les concurrents qui lui conviennent.
  if (offres.some((o) => o.accordPrincipe)) {
    const note = (x: { o: Offre; u: number }) => (x.o.accordPrincipe ? Math.max(0, x.u) : x.u);
    const [choix, ...perdants] = classees.filter((x) => note(x) >= 0).sort((a, b) => note(b) - note(a));
    for (const { o } of [...perdants, ...classees.filter((x) => note(x) < 0)]) {
      refuserPourUnAutre(etat, o, choix.o);
    }
    conclure(etat, choix.o);
    return;
  }
  const [premiere, ...autres] = classees;
  for (const { o } of autres) refuserPourUnAutre(etat, o, premiere.o);
  const o = premiere.o;
  let rep = reponseJoueur(etat, o);
  if (rep.type !== 'refuse' && primeManquante(etat, o)) {
    rep = o.echanges < 4
      ? { type: 'contre', salaire: Math.max(salaireSansPrime(etat, o), rep.type === 'contre' ? rep.salaire : salaireDemande(etat, j, etat.clubs[o.acheteur])), raison: 'libre, il attend une prime à la signature ou un salaire plus élevé' }
      : { type: 'refuse', raison: "libre, il n'a pas obtenu la prime attendue" };
  }
  o.raison = rep.raison;
  if (rep.type === 'accepte') { journal(etat, o, `${j.nom} accepte : ${rep.raison}.`); conclure(etat, o); }
  else if (rep.type === 'contre') {
    o.statut = 'contre_joueur'; o.contreSalaire = rep.salaire; o.echanges++; o.decision = etat.jour + 3;
    journal(etat, o, `${j.nom} demande un salaire de ${formaterMontant(rep.salaire)}/an (${rep.raison}).`);
  } else {
    o.statut = 'refusee_joueur'; journal(etat, o, `${j.nom} refuse : ${rep.raison}.`);
  }
  notifierAcheteur(etat, o);
}

/** Le joueur part avec un autre club : on dit ce qui a fait la différence. */
function refuserPourUnAutre(etat: EtatJeu, o: Offre, choisie: Offre): void {
  const avantage = avantageDe(etat, choisie, o);
  const nom = etat.clubs[choisie.acheteur].nom;
  o.statut = 'refusee_joueur';
  o.raison = `il a préféré ${nom}${avantage ? `, qui offre ${avantage}` : ''}`;
  journal(etat, o, `${etat.joueurs[o.joueur].nom} a choisi ${nom}${avantage ? ` (${avantage})` : ''}.`);
  notifierAcheteur(etat, o);
}

function notifierAcheteur(etat: EtatJeu, o: Offre): void {
  const acheteur = etat.clubs[o.acheteur];
  if (!acheteur.manager) return;
  boiteDossier(etat, o, acheteur.manager);
  const derniere = o.journal[o.journal.length - 1];
  if (derniere) actualite(etat, 'offre', `${etat.joueurs[o.joueur].nom} : ${derniere.texte}`, [acheteur.id], acheteur.manager);
}

/** Conclut un transfert, un prêt ou une signature de joueur libre. */
export function conclure(etat: EtatJeu, o: Offre): void {
  const j = etat.joueurs[o.joueur];
  const acheteur = etat.clubs[o.acheteur];
  const vendeur = o.vendeur ? etat.clubs[o.vendeur] : null;
  if (o.type !== 'libre' && !mercatoOuvert(etat.jour)) { o.statut = 'expiree'; return; }
  // dernier contrôle : la trésorerie, l'effectif ou les salaires ont pu changer depuis l'offre
  const blocage = blocageRecrutement(etat, o, true);
  if (blocage) {
    o.statut = 'refusee';
    o.raison = blocage;
    journal(etat, o, `Signature impossible. ${blocage}`);
    notifierAcheteur(etat, o);
    return;
  }
  // à calculer avant le transfert : les raisons se lisent depuis son club actuel
  const raisonAccord = raisonChoix(etat, o, true);
  if (o.montant > 0) {
    enregistrerMouvement(etat, acheteur, 'depenses', o.type === 'pret' ? 'prêts' : 'transferts', o.montant);
    if (vendeur) enregistrerMouvement(etat, vendeur, 'recettes', o.type === 'pret' ? 'prêts' : 'transferts', o.montant);
  }
  if ((o.primeSignature ?? 0) > 0) enregistrerMouvement(etat, acheteur, 'depenses', 'primes de signature', o.primeSignature!);
  o.statut = 'conclue';
  if (o.type === 'pret') {
    const fin = debutSaison(etat.saison + 1) - 1;
    j.pret = { clubPreteur: vendeur!.id, fin, partSalaire: o.pret!.partSalaire, optionAchat: o.pret!.optionAchat, obligationAchat: o.pret!.obligationAchat, optionRevue: true, minutesDebut: j.stats.minutes, noteDebut: j.note };
    ajouterALEffectif(etat, j, acheteur.id);
    etat.stats.prets++;
    actualiteSiHumain(etat, 'pret', `${j.nom} est prêté par ${vendeur!.nom} à ${acheteur.nom}.`, [acheteur.id, vendeur!.id]);
  } else {
    const saisonContrat = etat.saison;
    j.contrat = {
      salaire: o.salaire, fin: saisonContrat + o.duree - 1,
      clause: acheteur.ligue === 'LIGA' || acheteur.ligue === 'LIGA2' ? Math.round(j.valeur * 3 / 1e5) * 1e5 : null,
      primeBut: 0,
    };
    ajouterALEffectif(etat, j, acheteur.id);
    if (vendeur) j.ancienClub = { club: vendeur.id, jour: etat.jour };
    j.libreDepuis = null;
    j.moral = Math.min(100, j.moral + 10);
    if (o.type === 'libre') etat.stats.libres++; else etat.stats.transferts++;
    const texte = o.type === 'libre'
      ? `${j.nom} s'engage librement avec ${acheteur.nom}.`
      : `${j.nom} quitte ${vendeur?.nom} pour ${acheteur.nom} (${formaterMontant(o.montant)}${o.type === 'clause' ? ', clause libératoire' : ''}).`;
    if (o.montant >= 25e6 || estHumain(etat, acheteur.id) || estHumain(etat, vendeur?.id ?? null)) actualite(etat, 'transfert', texte, [acheteur.id, ...(vendeur ? [vendeur.id] : [])]);
  }
  o.raison ??= raisonAccord;
  journal(etat, o, 'Accord conclu !');
  notifierAcheteur(etat, o);
  if (vendeur?.manager) boiteDossier(etat, o, vendeur.manager);
  // Les autres offres pour ce joueur deviennent caduques.
  for (const x of etat.offres) if (x !== o && x.joueur === j.id && offreActive(x)) { x.statut = 'expiree'; journal(etat, x, 'Le joueur a signé ailleurs.'); notifierAcheteur(etat, x); }
}

/** Fin des prêts (30 juin) : retour, option ou obligation d'achat. */
export function finDesPrets(etat: EtatJeu, leverOption: (j: Joueur, accueil: Club) => boolean): void {
  for (const j of Object.values(etat.joueurs)) {
    if (!j.pret || j.pret.fin > etat.jour) continue;
    const accueil = etat.clubs[j.clubId!];
    const preteur = etat.clubs[j.pret.clubPreteur];
    const pret = j.pret;
    const achat = pret.optionAchat !== null && (pret.obligationAchat || leverOption(j, accueil));
    j.pret = null;
    if (achat && preteur) {
      enregistrerMouvement(etat, accueil, 'depenses', 'transferts', pret.optionAchat!);
      enregistrerMouvement(etat, preteur, 'recettes', 'transferts', pret.optionAchat!);
      actualiteSiHumain(etat, 'transfert', `${accueil.nom} ${pret.obligationAchat ? 'achète' : 'lève l\'option d\'achat de'} ${j.nom} (${formaterMontant(pret.optionAchat!)}).`, [accueil.id, preteur.id]);
      j.arrivee = etat.jour;
      j.ancienClub = { club: preteur.id, jour: etat.jour };
      // contrat terminé avec le prêt : l'achat en donne un nouveau, il ne repart jamais libre
      if (!j.contrat || j.contrat.fin <= etat.saison) {
        const salaire = Math.max(j.contrat?.salaire ?? 0, salaireDemande(etat, j, accueil));
        j.contrat = { clause: null, primeBut: 0, ...j.contrat, salaire, fin: etat.saison + 2 };
      }
    } else if (preteur) {
      ajouterALEffectif(etat, j, preteur.id);
      const progres = j.note - pret.noteDebut;
      actualiteSiHumain(etat, 'pret', `Retour de prêt : ${j.nom} revient à ${preteur.nom} (${progres >= 0 ? '+' : ''}${progres.toFixed(1)} de note).`, [preteur.id]);
    } else {
      retirerDeLEffectif(etat, j);
      j.clubId = null; j.contrat = null; j.libreDepuis = etat.jour;
    }
  }
}

/** Contrats arrivés à échéance au 1er juillet : les joueurs deviennent libres. */
export function finDesContrats(etat: EtatJeu): void {
  for (const j of Object.values(etat.joueurs)) {
    if (!j.contrat || j.contrat.fin >= etat.saison || j.pret) continue;
    const club = j.clubId ? etat.clubs[j.clubId] : null;
    if (club) actualiteSiHumain(etat, 'contrat', `${j.nom} quitte ${club.nom} libre (fin de contrat).`, [club.id]);
    retirerDeLEffectif(etat, j);
    j.clubId = null; j.contrat = null; j.libreDepuis = etat.jour;
  }
}

/** Libération d'un joueur sous contrat (indemnité : la moitié du salaire restant). */
export function libererJoueur(etat: EtatJeu, club: Club, j: Joueur): number {
  const restant = indemniteLiberation(etat, j);
  enregistrerMouvement(etat, club, 'depenses', 'indemnités', restant);
  retirerDeLEffectif(etat, j);
  j.clubId = null; j.contrat = null; j.libreDepuis = etat.jour; j.pret = null;
  return restant;
}

export function budgetDisponible(etat: EtatJeu, club: Club): number {
  const engage = etat.offres.filter((o) => o.acheteur === club.id && offreActive(o)).reduce((s, o) => s + o.montant, 0);
  return budgetTransferts(etat, club) - engage;
}

export { margeSalariale };
