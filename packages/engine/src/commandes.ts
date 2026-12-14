/**
 * Commandes des managers humains. Le client n'envoie que des intentions ; le moteur
 * les valide et les applique (c'est ce que fera le serveur en multijoueur).
 */
import { ajouterMessage, lireMessage, repondre, toutLire } from './boite';
import { avancerCeremonie } from './archive';
import { academieDe, libererJeune, preterJeune, promouvoirJeune, superviserJeune } from './club/academie';
import { definirFocus, definirProgramme } from './club/entrainement';
import { accepterPretJeune, chercherPretJeune, fermerMessagePretJeune, rappelerPretJeune, refuserPretsJeune, repondrePretJeune } from './club/pret-jeunes';
import { repondrePresse } from './presse';
import { annulerMission, embaucherRecruteur, lancerMission, licencierRecruteur, suivreJoueur, type ParamsMission } from './scouting';
import { accepterEmploi } from './club/board';
import { gererCompos, rangerOnze } from './club/compo';
import { ameliorerInstallation, coutAmelioration } from './club/finances';
import { mercatoOuvert } from './dates';
import { discuter, type Proposition, patienceMax } from './marche/direct';
import { connaissanceDe } from './joueurs/evolution';
import { superviser } from './joueurs/recrutement';
import { reponseProlongation } from './marche/negociation';
import { blocageLevee, blocageLiberation, blocageProlongation } from './marche/gardes';
import { deposerOffre, libererJoueur, repondreOffre, retirerOffre, type ParamsOffre } from './marche/offres';
import { FORMATIONS } from './reglages';
import { actualite, enregistrerMouvement, formaterMontant } from './util';
import type { Club, ClubId, Entrainement, EtatJeu, Formation, Installations, JoueurId, ManagerId, ProgrammeEntrainement, Style } from './types';

export type Commande =
  | { type: 'tactique'; formation?: Formation; style?: Style; entrainement?: Entrainement; auto?: boolean; changementsAuto?: boolean }
  | { type: 'compo'; titulaires: JoueurId[]; remplacants: JoueurId[] }
  | { type: 'echanger'; a: JoueurId; b: JoueurId }
  /** compositions enregistrées : sans id, en crée une ; avec id, la remplace par la composition actuelle */
  | { type: 'compoEnregistrer'; nom: string; id?: string }
  | { type: 'compoRenommer'; id: string; nom: string }
  | { type: 'compoSupprimer'; id: string }
  | { type: 'compoCharger'; id: string }
  | { type: 'offre'; offre: ParamsOffre }
  | { type: 'repondreOffre'; offre: string; reponse: 'accepter' | 'refuser' | 'contre'; montant?: number; salaire?: number }
  | { type: 'retirerOffre'; offre: string }
  | ({ type: 'discuter'; offre: string } & Proposition)
  | { type: 'prolonger'; joueur: JoueurId; salaire: number; duree: number }
  | { type: 'mettreEnVente'; joueur: JoueurId; enVente: boolean; prix?: number | null }
  | { type: 'mettreEnPret'; joueur: JoueurId; enPret: boolean }
  | { type: 'liberer'; joueur: JoueurId }
  | { type: 'superviser'; joueur: JoueurId }
  | { type: 'installation'; installation: keyof Installations }
  | { type: 'leverOption'; joueur: JoueurId; lever: boolean }
  | { type: 'emploi'; offre: string; accepter: boolean }
  | { type: 'lireMessage'; message: string }
  | { type: 'toutLire' }
  | { type: 'repondreMessage'; message: string; reponse: string }
  | { type: 'programme'; programme: ProgrammeEntrainement }
  | { type: 'focus'; joueur: JoueurId; attribut: string | null }
  | { type: 'embaucherRecruteur'; niveau: number }
  | { type: 'licencierRecruteur'; recruteur: string }
  | { type: 'missionScouting'; mission: ParamsMission }
  | { type: 'annulerMission'; mission: string }
  | { type: 'suivreJoueur'; joueur: JoueurId; suivre: boolean }
  | { type: 'jeuneAcademie'; jeune: string; action: 'promouvoir' | 'liberer' | 'preter' | 'rappeler' | 'superviser' | 'chercherPret' | 'refuserPret' }
  /** vrai prêt d'un jeune de l'académie : accepter la proposition d'un club */
  | { type: 'jeuneAcademie'; jeune: string; action: 'accepterPret'; club: ClubId }
  /** rappel d'un jeune de l'académie prêté (pendant un mercato) */
  | { type: 'rappelerPretJeune'; joueur: JoueurId }
  /** cérémonie de fin de saison : page atteinte */
  | { type: 'ceremonie'; saison: number; page: number; finie: boolean; soiree?: 'ballon' };

export interface ResultatCommande {
  ok: boolean;
  message: string;
  donnees?: unknown;
}

const ok = (message: string, donnees?: unknown): ResultatCommande => ({ ok: true, message, donnees });
const erreur = (message: string): ResultatCommande => ({ ok: false, message });


export function appliquerCommande(etat: EtatJeu, managerId: ManagerId, cmd: Commande): ResultatCommande {
  const man = etat.managers[managerId];
  if (!man) return erreur('Manager inconnu.');
  if (cmd.type === 'emploi') {
    const o = etat.offresEmploi.find((x) => x.id === cmd.offre && x.manager === managerId);
    if (!o) return erreur("Offre d'emploi introuvable ou expirée.");
    if (etat.clubs[o.club].manager) return erreur('Ce club a déjà un entraîneur.');
    if (!cmd.accepter) { etat.offresEmploi = etat.offresEmploi.filter((x) => x !== o); return ok('Offre déclinée.'); }
    accepterEmploi(etat, man, o.club);
    return ok(`Vous êtes le nouvel entraîneur de ${etat.clubs[o.club].nom}.`);
  }
  if (cmd.type === 'lireMessage') return lireMessage(etat, managerId, cmd.message) ? ok('Message lu.') : erreur('Message introuvable.');
  if (cmd.type === 'toutLire') { toutLire(etat, managerId); return ok('Tous les messages sont lus.'); }
  if (cmd.type === 'ceremonie') return avancerCeremonie(etat, managerId, cmd.saison, cmd.page, cmd.finie, cmd.soiree) ? ok('') : erreur('Saison introuvable.');
  if (cmd.type === 'repondreMessage') {
    const m = etat.boite?.find((x) => x.id === cmd.message && x.manager === managerId);
    const pretJeune = m && man.club ? repondrePretJeune(etat, etat.clubs[man.club], m, cmd.reponse) : null;
    return pretJeune ?? repondrePresse(etat, managerId, cmd.message, cmd.reponse) ?? repondre(etat, managerId, cmd.message, cmd.reponse);
  }
  if (cmd.type === 'embaucherRecruteur') return embaucherRecruteur(etat, managerId, cmd.niveau);
  if (cmd.type === 'licencierRecruteur') return licencierRecruteur(etat, managerId, cmd.recruteur);
  if (cmd.type === 'missionScouting') return lancerMission(etat, managerId, cmd.mission);
  if (cmd.type === 'annulerMission') return annulerMission(etat, managerId, cmd.mission);
  if (cmd.type === 'suivreJoueur') return suivreJoueur(etat, managerId, cmd.joueur, cmd.suivre);
  if (!man.club) return erreur("Vous n'avez pas de club pour le moment.");
  const club = etat.clubs[man.club];
  const monJoueur = (id: JoueurId) => {
    const j = etat.joueurs[id];
    return j && (j.clubId === club.id || j.pret?.clubPreteur === club.id) ? j : null;
  };

  switch (cmd.type) {
    case 'tactique': {
      const t = club.tactique;
      if (cmd.formation && cmd.formation !== t.formation) {
        if (!FORMATIONS[cmd.formation]) return erreur('Formation inconnue.');
        t.formation = cmd.formation;
        reordonnerTitulaires(etat, club);
      }
      if (cmd.style) t.style = cmd.style;
      if (cmd.entrainement) t.entrainement = cmd.entrainement;
      if (cmd.auto !== undefined) t.auto = cmd.auto;
      if (cmd.changementsAuto !== undefined) t.changementsAuto = cmd.changementsAuto;
      return ok('Tactique mise à jour.');
    }
    case 'compo': {
      const ids = [...cmd.titulaires, ...cmd.remplacants];
      if (cmd.titulaires.length !== 11) return erreur('Il faut exactement 11 titulaires.');
      if (new Set(ids).size !== ids.length) return erreur('Un joueur apparaît deux fois.');
      if (ids.some((id) => etat.joueurs[id]?.clubId !== club.id)) return erreur("Un joueur ne fait pas partie de l'effectif.");
      if (cmd.remplacants.length > 9) return erreur('9 remplaçants au maximum.');
      club.tactique.titulaires = [...cmd.titulaires];
      club.tactique.remplacants = [...cmd.remplacants];
      club.tactique.auto = false;
      return ok('Composition enregistrée.');
    }
    case 'echanger': {
      // Échange de deux joueurs (titulaire ↔ remplaçant, ou deux titulaires) : glisser-déposer ou « touche puis touche ».
      const t = club.tactique;
      if (!monJoueur(cmd.a) || !monJoueur(cmd.b)) return erreur('Joueur inconnu.');
      const listes = [t.titulaires, t.remplacants];
      const pos = (id: JoueurId) => listes.map((l, i) => [i, l.indexOf(id)] as const).find(([, k]) => k >= 0);
      const pa = pos(cmd.a), pb = pos(cmd.b);
      if (!pa && !pb) return erreur('Aucun des deux joueurs n\'est dans la feuille de match.');
      if (pa && pb) { listes[pa[0]][pa[1]] = cmd.b; listes[pb[0]][pb[1]] = cmd.a; }
      else if (pa) listes[pa[0]][pa[1]] = cmd.b;
      else if (pb) listes[pb[0]][pb[1]] = cmd.a;
      t.auto = false;
      return ok('Échange effectué.');
    }
    case 'compoEnregistrer': case 'compoRenommer': case 'compoSupprimer': case 'compoCharger': {
      const r = gererCompos(etat, club, cmd);
      return r.ok ? ok(r.message) : erreur(r.message);
    }
    case 'offre': {
      const res = deposerOffre(etat, club.id, cmd.offre);
      return typeof res === 'string' ? erreur(res) : ok('Offre envoyée.', { offre: res.id });
    }
    case 'repondreOffre': {
      const e = repondreOffre(etat, club.id, cmd.offre, cmd.reponse, cmd.montant, cmd.salaire);
      return e ? erreur(e) : ok('Réponse envoyée.');
    }
    case 'discuter': {
      const e = discuter(etat, club.id, cmd.offre, { ...cmd });
      if (e) return erreur(e);
      const o = etat.offres.find((x) => x.id === cmd.offre)!;
      return ok(o.dialogue?.at(-1)?.texte ?? 'Réponse envoyée.', { offre: o.id, statut: o.statut });
    }
    case 'retirerOffre': {
      const e = retirerOffre(etat, club.id, cmd.offre);
      return e ? erreur(e) : ok('Offre retirée.');
    }
    case 'prolonger': {
      const j = monJoueur(cmd.joueur);
      if (!j || !j.contrat || j.pret) return erreur('Impossible de prolonger ce joueur.');
      if (j.refusNegociationJusqua > etat.jour) return erreur(`${j.nom} refuse de discuter pour le moment.`);
      if (cmd.duree < 1 || cmd.duree > 5) return erreur('Durée invalide (1 à 5 saisons).');
      if (etat.saison + cmd.duree < j.contrat.fin) return erreur(`Son contrat court déjà jusqu'en ${j.contrat.fin + 1} : propose une durée au moins aussi longue.`);
      const tropCher = blocageProlongation(etat, j, club, cmd.salaire);
      if (tropCher) return erreur(tropCher);
      const rep = reponseProlongation(etat, j, club, cmd.salaire, cmd.duree);
      if (rep.type === 'accepte') {
        j.contrat = { ...j.contrat, salaire: Math.round(cmd.salaire), fin: etat.saison + cmd.duree };
        j.moral = Math.min(100, j.moral + 5);
        delete j.patienceProlongation;
        actualite(etat, 'contrat', `${j.nom} prolonge jusqu'en ${j.contrat.fin + 1} (${formaterMontant(cmd.salaire)}/an).`, [club.id]);
        ajouterMessage(etat, {
          manager: managerId, categorie: 'contrat', expediteur: j.nom, joueur: j.id, lien: `joueur/${j.id}`,
          sujet: `${j.nom} a prolongé !`,
          corps: `Heureux de continuer ici, coach. Me voilà lié au club jusqu'en ${j.contrat.fin + 1}.`,
        });
        return ok(`${j.nom} accepte la prolongation : ${rep.raison}.`, rep);
      }
      const rompre = (raison: string): ResultatCommande => {
        j.refusNegociationJusqua = etat.jour + 14; j.refusRaison = raison;
        delete j.patienceProlongation;
        return { ok: false, message: `${j.nom} refuse : ${raison}`, donnees: { type: 'refuse', raison } };
      };
      if (rep.type === 'refuse') return rompre(rep.raison);
      // offre trop basse : il fait sa demande, mais sa patience baisse (deux fois plus si l'offre est dérisoire)
      const avant = j.patienceProlongation && j.patienceProlongation.jusqua > etat.jour ? j.patienceProlongation.reste : patienceMax(etat);
      const reste = avant - (cmd.salaire < rep.salaire * 0.7 ? 2 : 1);
      if (reste <= 0) return rompre("Vos offres sont trop loin de ses attentes, il en reste là.");
      j.patienceProlongation = { jusqua: etat.jour + 14, reste };
      return { ok: false, message: `${j.nom} demande ${formaterMontant(rep.salaire)}/an${rep.raison ? ` (${rep.raison})` : ''}.`, donnees: { ...rep, patience: reste } };
    }
    case 'mettreEnVente': {
      const j = monJoueur(cmd.joueur);
      if (!j || j.pret) return erreur('Joueur introuvable.');
      j.enVente = cmd.enVente;
      j.prixVente = cmd.enVente ? cmd.prix ?? null : null;
      return ok(cmd.enVente ? `${j.nom} est sur la liste des transferts.` : `${j.nom} est retiré de la liste des transferts.`);
    }
    case 'mettreEnPret': {
      const j = monJoueur(cmd.joueur);
      if (!j || j.pret) return erreur('Joueur introuvable.');
      j.enPret = cmd.enPret;
      return ok(cmd.enPret ? `${j.nom} est proposé au prêt.` : `${j.nom} n'est plus proposé au prêt.`);
    }
    case 'liberer': {
      const j = monJoueur(cmd.joueur);
      if (!j || j.pret) return erreur('Joueur introuvable.');
      const blocage = blocageLiberation(etat, club, j);
      if (blocage) return erreur(blocage);
      const cout = libererJoueur(etat, club, j);
      return ok(`${j.nom} est libéré (indemnité : ${formaterMontant(cout)}).`);
    }
    case 'superviser': {
      const j = etat.joueurs[cmd.joueur];
      if (!j) return erreur('Joueur introuvable.');
      if (Math.round(connaissanceDe(etat, club.id, j)) >= 100) return erreur(`Tu sais déjà tout sur ${j.nom}.`);
      const cout = 20_000 + 10_000 * club.installations.recrutement;
      if (club.finances.solde < cout) return erreur('Fonds insuffisants.');
      enregistrerMouvement(etat, club, 'depenses', 'recrutement', cout);
      const conn = superviser(etat, club.id, j);
      return ok(`Rapport du recruteur sur ${j.nom} (connaissance ${conn} %) : la fourchette se resserre, son potentiel réel ne change pas.`);
    }
    case 'programme': {
      const e = definirProgramme(club, cmd.programme);
      return e ? erreur(e) : ok("Programme d'entraînement mis à jour.");
    }
    case 'focus': {
      const j = monJoueur(cmd.joueur);
      if (!j) return erreur('Joueur introuvable.');
      const e = definirFocus(j, cmd.attribut);
      return e ? erreur(e) : ok(cmd.attribut ? `${j.nom} travaillera en priorité : ${cmd.attribut}.` : `${j.nom} reprend le programme commun.`);
    }
    case 'jeuneAcademie': {
      const y = academieDe(club).find((x) => x.id === cmd.jeune);
      if (!y) return erreur('Jeune introuvable.');
      if (cmd.action === 'promouvoir') {
        const recherche = y.recherchePret?.message;
        const res = promouvoirJeune(etat, club, y.id);
        if (typeof res !== 'string') fermerMessagePretJeune(etat, recherche, 'pretjeune-non');
        return typeof res === 'string' ? erreur(res) : ok(`${res.nom} rejoint l'équipe première.`, { joueur: res.id });
      }
      if (cmd.action === 'liberer') {
        fermerMessagePretJeune(etat, y.recherchePret?.message, 'pretjeune-non');
        const e = libererJeune(club, y.id);
        return e ? erreur(e) : ok(`${y.nom} quitte le centre de formation.`);
      }
      if (cmd.action === 'preter' || cmd.action === 'rappeler') { const e = preterJeune(club, y.id, cmd.action === 'preter'); return e ? erreur(e) : ok(cmd.action === 'preter' ? `${y.nom} joue avec la réserve jusqu'au 1er juillet : il progresse plus vite, mais ne peut pas être promu avant d'être rappelé.` : `${y.nom} revient au centre de formation.`); }
      if (cmd.action === 'chercherPret') { const e = chercherPretJeune(etat, club, y.id); return e ? erreur(e) : ok(`Le club cherche un prêt pour ${y.nom} : les réponses arrivent d'ici quelques jours dans ta boîte mail.`); }
      if (cmd.action === 'refuserPret') { const e = refuserPretsJeune(etat, club, y.id); return e ? erreur(e) : ok(`${y.nom} reste au centre de formation.`); }
      if (cmd.action === 'accepterPret') {
        const res = accepterPretJeune(etat, club, y.id, cmd.club);
        return typeof res === 'string' ? erreur(res) : ok(`${res.nom} est prêté à ${etat.clubs[res.clubId!].nom} jusqu'au 30 juin.`, { joueur: res.id });
      }
      if (Math.round(y.connaissance) >= 100) return erreur(`Tu sais déjà tout sur ${y.nom}.`);
      const cout = 20_000 + 10_000 * club.installations.recrutement;
      if (club.finances.solde < cout) return erreur('Fonds insuffisants.');
      enregistrerMouvement(etat, club, 'depenses', 'recrutement', cout);
      return ok(`Rapport du recruteur sur ${y.nom} (connaissance ${superviserJeune(club, y)} %).`);
    }
    case 'installation': {
      const cout = coutAmelioration(club, cmd.installation);
      if (cout === null) return erreur('Niveau maximum atteint.');
      if (!ameliorerInstallation(etat, club, cmd.installation)) return erreur(`Fonds insuffisants (${formaterMontant(cout)}).`);
      return ok(`Installation améliorée (niveau ${club.installations[cmd.installation]}).`);
    }
    case 'rappelerPretJeune': {
      const j = etat.joueurs[cmd.joueur];
      if (!j) return erreur('Joueur introuvable.');
      const e = rappelerPretJeune(etat, club, j);
      return e ? erreur(e) : ok(`${j.nom} revient dans ton effectif.`);
    }
    case 'leverOption': {
      const j = etat.joueurs[cmd.joueur];
      if (!j?.pret || j.clubId !== club.id || j.pret.optionAchat === null) return erreur("Pas d'option d'achat sur ce joueur.");
      const refus = cmd.lever ? blocageLevee(etat, j) : null;
      if (refus) return erreur(refus);
      j.pret.optionLevee = cmd.lever;
      return ok(cmd.lever ? `L'option d'achat de ${j.nom} sera levée à la fin du prêt.` : 'Option non levée.');
    }
  }
}

/** Après un changement de formation, replace les titulaires dans le bon ordre (G, D, M, A). */
function reordonnerTitulaires(etat: EtatJeu, club: Club): void {
  // mêmes onze joueurs, chacun à la place du nouveau système où il est le plus à l'aise
  club.tactique.titulaires = rangerOnze(etat, club.tactique.titulaires, club.tactique.formation);
}
