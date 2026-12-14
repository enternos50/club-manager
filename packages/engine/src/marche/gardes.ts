/**
 * Garde-fous du mercato des managers humains : trésorerie, effectif et budget salarial engagés par toutes les offres
 * en cours ; prix plancher d'une option d'achat ; prime attendue par un joueur libre de renom.
 * Les clubs de l'ordinateur ne sont pas concernés.
 */
import { margeSalariale } from '../club/finances';
import { MERCATO_GARDES } from '../reglages';
import { arrondiMarche, formaterMontant } from '../util';
import { salaireDemande } from './negociation';
import { offreActive } from './offres';
import type { Club, ClubId, EtatJeu, Joueur, Offre } from '../types';

type OffreChiffree = Pick<Offre, 'id' | 'joueur' | 'acheteur' | 'type' | 'montant' | 'salaire' | 'primeSignature' | 'pret'>;

/** Salaire du contrat après l'achat d'un joueur prêté : un nouveau contrat si le sien finit avec le prêt. */
export function salaireApresAchat(etat: EtatJeu, j: Joueur, club: Club): number {
  const actuel = j.contrat?.salaire ?? 0;
  return !j.contrat || j.contrat.fin <= etat.saison + 1 ? Math.max(actuel, salaireDemande(etat, j, club)) : actuel;
}

/** Ce que l'achat d'un joueur déjà prêté ajoutera à la masse salariale. */
const surcoutAchat = (etat: EtatJeu, j: Joueur, club: Club) =>
  Math.max(0, salaireApresAchat(etat, j, club) - (j.contrat?.salaire ?? 0) * (j.pret?.partSalaire ?? 1));

/** Indemnité, prime et, si elle est obligatoire, option d'achat à payer en fin de saison. */
const coutDe = (o: OffreChiffree) => o.montant + (o.primeSignature ?? 0) + (o.pret?.obligationAchat ? o.pret.optionAchat ?? 0 : 0);
const salaireDe = (etat: EtatJeu, o: OffreChiffree) => {
  if (o.type !== 'pret') return o.salaire;
  const j = etat.joueurs[o.joueur];
  // avec une obligation d'achat, le salaire entier est promis dès le prêt
  return o.pret?.obligationAchat ? salaireApresAchat(etat, j, etat.clubs[o.acheteur]) : (j.contrat?.salaire ?? 0) * (o.pret?.partSalaire ?? 1);
};

/** Ce que le club a déjà promis : achats de joueurs prêtés (obligation ou option levée) et, sauf à la signature, les autres offres. */
export function engagements(etat: EtatJeu, clubId: ClubId, sauf: string | null, avecOffres = true, saufJoueur: string | null = null) {
  let argent = 0, salaires = 0, places = 0;
  const club = etat.clubs[clubId];
  for (const id of club.effectif) {
    const j = etat.joueurs[id];
    if (!j?.pret || id === saufJoueur || j.pret.optionAchat === null || !(j.pret.obligationAchat || j.pret.optionLevee)) continue;
    argent += j.pret.optionAchat;
    salaires += surcoutAchat(etat, j, club);
  }
  if (avecOffres) for (const o of etat.offres) {
    if (o.acheteur !== clubId || o.id === sauf || !offreActive(o)) continue;
    argent += coutDe(o);
    salaires += salaireDe(etat, o);
    places++;
  }
  return { argent, salaires, places };
}

/** Pourquoi cette opération ne peut pas se faire (null : elle passe). `signature` : au moment de conclure. */
export function blocageRecrutement(etat: EtatJeu, o: OffreChiffree, signature = false): string | null {
  const club = etat.clubs[o.acheteur];
  if (!club.manager) return null;
  const e = engagements(etat, club.id, o.id, !signature);
  const deja = (n: number) => (n > 0 ? ` (dont ${formaterMontant(n)} déjà engagés ailleurs)` : '');
  const cout = coutDe(o);
  const libre = club.finances.solde - e.argent;
  if (cout > 0 && cout > libre) return `Trésorerie insuffisante : il faut ${formaterMontant(cout)}, il reste ${formaterMontant(Math.max(0, libre))} disponibles${deja(e.argent)}.`;
  if (club.effectif.length + e.places >= MERCATO_GARDES.effectifMax) return `Effectif complet : ${MERCATO_GARDES.effectifMax} joueurs au maximum, arrivées en cours comprises.`;
  const salaire = salaireDe(etat, o);
  const marge = margeSalariale(etat, club) - e.salaires;
  if (salaire > 0 && salaire > marge) return `Budget salarial dépassé : ce salaire coûte ${formaterMontant(salaire)}/an, il reste ${formaterMontant(Math.max(0, marge))}/an de marge${deja(e.salaires)}.`;
  return null;
}

/** Marge salariale, sans compter les contrats terminés qui quittent le club au 1er juillet. */
function margeReelle(etat: EtatJeu, club: Club): number {
  return club.effectif.reduce((m, id) => {
    const j = etat.joueurs[id];
    return m + (j?.contrat && !j.pret && j.contrat.fin < etat.saison ? j.contrat.salaire : 0);
  }, margeSalariale(etat, club));
}

/** Pourquoi l'option d'achat d'un joueur prêté ne peut pas être levée (null : elle peut l'être). */
export function blocageLevee(etat: EtatJeu, j: Joueur): string | null {
  const club = etat.clubs[j.clubId!];
  if (!club?.manager || !j.pret || j.pret.optionAchat === null) return null;
  const e = engagements(etat, club.id, null, true, j.id);
  const libre = club.finances.solde - e.argent;
  if (j.pret.optionAchat > libre) return `Trésorerie insuffisante : l'option coûte ${formaterMontant(j.pret.optionAchat)}, il reste ${formaterMontant(Math.max(0, libre))} disponibles.`;
  const surcout = surcoutAchat(etat, j, club);
  const marge = margeReelle(etat, club) - e.salaires;
  if (surcout > 0 && surcout > marge) return `Budget salarial dépassé : son achat ajoute ${formaterMontant(surcout)}/an, il reste ${formaterMontant(Math.max(0, marge))}/an de marge.`;
  return null;
}

/** Pourquoi cette prolongation ne peut pas être proposée : seule une hausse de salaire doit tenir dans le budget. */
export function blocageProlongation(etat: EtatJeu, j: Joueur, club: Club, salaire: number): string | null {
  if (!club.manager) return null;
  const hausse = salaire - (j.contrat?.salaire ?? 0);
  const marge = margeSalariale(etat, club) - engagements(etat, club.id, null).salaires;
  if (hausse > 0 && hausse > marge) return `Budget salarial dépassé : cette hausse coûte ${formaterMontant(hausse)}/an, il reste ${formaterMontant(Math.max(0, marge))}/an de marge.`;
  return null;
}

/** Indemnité de libération : la moitié du salaire restant dû. */
export function indemniteLiberation(etat: EtatJeu, j: Joueur): number {
  return j.contrat ? (j.contrat.fin - etat.saison + 1) * j.contrat.salaire * 0.5 : 0;
}

export function blocageLiberation(etat: EtatJeu, club: Club, j: Joueur): string | null {
  if (!club.manager) return null;
  const cout = indemniteLiberation(etat, j);
  const libre = club.finances.solde - engagements(etat, club.id, null).argent;
  if (cout > 0 && cout > libre) return `Trésorerie insuffisante : le libérer coûte ${formaterMontant(cout)}, il reste ${formaterMontant(Math.max(0, libre))} disponibles. Vends-le ou attends la fin de son contrat.`;
  return null;
}

/** Option d'achat la plus basse qu'un club de l'ordinateur accepte d'inscrire dans un prêt. */
export function plancherOption(j: Joueur): number {
  return arrondiMarche(j.valeur * (j.age <= 23 ? MERCATO_GARDES.optionJeune : MERCATO_GARDES.option));
}

/** Joueur libre de renom : il ne signe ni sans contrepartie ni sur-le-champ. */
export function libreDeRenom(j: Joueur): boolean {
  return !j.clubId && j.note >= MERCATO_GARDES.noteRenom;
}

/** Prime attendue : une part de la valeur ; un vétéran, qui vaut peu, veut au moins un an de salaire. */
export function primeAttendue(etat: EtatJeu, j: Joueur, club: Club): number {
  if (!libreDeRenom(j)) return 0;
  const part = arrondiMarche(j.valeur * (j.note >= MERCATO_GARDES.noteStar ? MERCATO_GARDES.primeStar : MERCATO_GARDES.primeRenom));
  if (j.age < MERCATO_GARDES.ageVeteran) return part;
  return Math.max(part, Math.ceil(salaireDemande(etat, j, club) / 1e4) * 1e4);
}

/** Ce qui manque pour contenter un joueur libre de renom : la prime, ou autant en salaire majoré sur le contrat. */
export function primeManquante(etat: EtatJeu, o: Pick<Offre, 'joueur' | 'acheteur' | 'salaire' | 'primeSignature' | 'duree'>): number {
  const j = etat.joueurs[o.joueur];
  const club = etat.clubs[o.acheteur];
  if (!club.manager) return 0;
  const attendue = primeAttendue(etat, j, club);
  if (!attendue) return 0;
  const offert = (o.primeSignature ?? 0) + Math.max(0, o.salaire - salaireDemande(etat, j, club)) * o.duree;
  return offert >= attendue ? 0 : attendue - offert;
}

/** Salaire annuel qui remplace la prime manquante (arrondi au-dessus). */
export function salaireSansPrime(etat: EtatJeu, o: Pick<Offre, 'joueur' | 'acheteur' | 'primeSignature' | 'duree'>): number {
  const j = etat.joueurs[o.joueur];
  const reste = Math.max(0, primeAttendue(etat, j, etat.clubs[o.acheteur]) - (o.primeSignature ?? 0));
  return Math.ceil((salaireDemande(etat, j, etat.clubs[o.acheteur]) + reste / o.duree) / 1e4) * 1e4;
}
