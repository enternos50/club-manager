/**
 * Boîte mail du manager : joueurs, contrats, recrutement, offres reçues, blessures, direction.
 * Tout est déterministe (tirages via `rng`) et stocké dans `etat.boite`.
 */
import { dateDe, mercatoOuvert } from './dates';
import { prixDemande, salaireDemande } from './marche/negociation';
import { rng } from './rng';
import { formaterMontant, moyenne } from './util';
import type { CategorieBoite, Club, EtatJeu, Joueur, ManagerId, Match, MessageBoite, Offre } from './types';

const MAX_PAR_MANAGER = 150;
const DELAI_MEME_JOUEUR = 30;
const DELAI_PLAINTES = 10;
const DELAI_MERCI = 21;
const MATCHS_PROMESSE = 3;

export type NouveauMessage = Omit<MessageBoite, 'id' | 'jour' | 'lu'>;

function boite(etat: EtatJeu): MessageBoite[] {
  return (etat.boite ??= []);
}

/** Ajoute un message ; garde au plus MAX_PAR_MANAGER messages par manager (les plus anciens déjà lus partent d'abord). */
export function ajouterMessage(etat: EtatJeu, m: NouveauMessage): MessageBoite {
  const b = boite(etat);
  let k = 0;
  while (b.some((x) => x.id === `${m.manager}-${etat.jour}-${k}`)) k++;
  const msg: MessageBoite = { ...m, id: `${m.manager}-${etat.jour}-${k}`, jour: etat.jour, lu: false };
  b.push(msg);
  let nb = b.filter((x) => x.manager === m.manager).length;
  for (let i = 0; i < b.length && nb > MAX_PAR_MANAGER; ) {
    const x = b[i];
    const enAttente = x.suite !== undefined || (x.reponses && !x.reponseChoisie);
    if (x.manager === m.manager && x.lu && !enAttente) { b.splice(i, 1); nb--; } else i++;
  }
  // garde-fou : même non lus, on ne dépasse pas le double
  for (let i = 0; i < b.length && nb > 2 * MAX_PAR_MANAGER; ) { if (b[i].manager === m.manager) { b.splice(i, 1); nb--; } else i++; }
  return msg;
}

export function messagesPour(etat: EtatJeu, manager: ManagerId): MessageBoite[] {
  return boite(etat).filter((m) => m.manager === manager).reverse();
}

export function nbNonLus(etat: EtatJeu, manager: ManagerId): number {
  return boite(etat).filter((m) => m.manager === manager && !m.lu).length;
}

/**
 * Messages qui attendent vraiment une décision (offre, joueur, contrat, presse, jeunes) : un seul par sujet, et
 * plus rien quand le dossier est réglé. Les politesses et les propositions d'agents restent de simples informations.
 */
export function messagesADecider(etat: EtatJeu, manager: ManagerId): Set<string> {
  const res = new Set<string>();
  const clubId = etat.managers[manager]?.club;
  if (!clubId) return res;
  const vus = new Set<string>();
  const dossierOuvert = (joueur: string) => etat.offres.some((o) => o.joueur === joueur && (
    (o.vendeur === clubId && o.statut === 'attente_club')
    || (o.acheteur === clubId && (o.statut === 'contre_club' || o.statut === 'contre_joueur'
      || (o.statut === 'attente_joueur' && !o.reflexion && !o.accordPrincipe && o.dialogue?.at(-1)?.qui === 'club')))));

  for (const m of messagesPour(etat, manager)) { // du plus récent au plus ancien
    let sujet: string;
    let ouvert: boolean;
    if (m.categorie === 'transfert') {
      sujet = `transfert:${m.joueur}`;
      ouvert = !!m.joueur && dossierOuvert(m.joueur);
    } else if (m.categorie === 'formation' && m.sujet.endsWith('au bout de leur formation')) {
      sujet = 'jeunes';
      ouvert = !!etat.clubs[clubId]?.academie?.some((y) => y.echeance !== undefined);
    } else {
      if (!m.reponses?.length || m.categorie === 'recrutement' || m.reponses.some((r) => r.id === 'bravo')) continue;
      const j = m.joueur ? etat.joueurs[m.joueur] : undefined;
      const recent = etat.jour - m.jour <= (m.categorie === 'presse' ? 14 : 30);
      sujet = m.categorie === 'presse' ? 'presse' : `${m.categorie}:${m.joueur ?? m.id}`;
      ouvert = !m.reponseChoisie && (
        m.categorie === 'contrat' ? j?.clubId === clubId && j.contrat?.fin === etat.saison
          : recent && (m.categorie !== 'joueur' || j?.clubId === clubId));
    }
    if (vus.has(sujet)) continue;
    vus.add(sujet);
    if (ouvert) res.add(m.id);
  }
  return res;
}

function dejaRecu(etat: EtatJeu, manager: ManagerId, cle: string, depuis: number): boolean {
  return boite(etat).some((m) => m.manager === manager && m.cle === cle && m.jour >= depuis);
}

function managersHumains(etat: EtatJeu): { manager: ManagerId; club: Club }[] {
  const res: { manager: ManagerId; club: Club }[] = [];
  for (const man of Object.values(etat.managers)) if (man.club && etat.clubs[man.club]?.manager === man.id) res.push({ manager: man.id, club: etat.clubs[man.club] });
  return res;
}

const blesse = (etat: EtatJeu, j: Joueur) => !!j.blessure && j.blessure.jusqua > etat.jour;

// ───────────────────────── Après un match ─────────────────────────

export function boiteApresMatch(etat: EtatJeu, m: Match): void {
  boiteSuspensions(etat, m);
  if (!m.compos || !m.notes) return;
  for (const cote of ['dom', 'ext'] as const) {
    const club = etat.clubs[m[cote]];
    if (!club?.manager) continue;
    const manager = club.manager;
    const ont = new Set(m.compos[cote]);
    traiterPromesses(etat, manager, club, ont);

    // a) un bon joueur resté sur le banc réclame du temps de jeu
    const r = rng(etat.graine, 'boite-temps', m.id, manager);
    const top = club.effectif.map((id) => etat.joueurs[id]).filter(Boolean).sort((a, b) => b.note - a.note).slice(0, 15);
    const candidats = top.filter((j) => !ont.has(j.id) && !blesse(etat, j) && (j.moisBanc >= 1 || j.tempsJeu < 0.45) && j.moral < 75
      && !dejaRecu(etat, manager, `temps:${j.id}`, etat.jour - DELAI_MEME_JOUEUR));
    // pas plus d'une plainte tous les 10 jours, même venant de joueurs différents
    const plainteRecente = boite(etat).some((x) => x.manager === manager && x.cle?.startsWith('temps:') && x.jour > etat.jour - DELAI_PLAINTES);
    if (candidats.length && !plainteRecente && r.chance(0.6)) {
      const j = r.choisir(candidats);
      ajouterMessage(etat, {
        manager, categorie: 'joueur', expediteur: j.nom, joueur: j.id, cle: `temps:${j.id}`, lien: `joueur/${j.id}`,
        sujet: 'Je voudrais jouer davantage',
        corps: r.choisir([
          `Coach, je me sens prêt et je commence à trouver le temps long sur le banc. J'aimerais savoir quelle place tu me réserves dans ton équipe.`,
          `Je m'entraîne dur chaque jour, mais je ne joue pas assez. J'ai besoin de temps de jeu, sinon je vais devoir réfléchir à mon avenir.`,
        ]),
        reponses: [
          { id: 'chance', texte: 'Tu auras ta chance très bientôt' },
          { id: 'entrainement', texte: "Gagne ta place à l'entraînement" },
          { id: 'vente', texte: "Si tu n'es pas content, je te mets sur la liste des transferts" },
        ],
      });
    }

    // b) l'homme du match remercie le coach
    const r2 = rng(etat.graine, 'boite-homme', m.id, manager);
    let meilleur: Joueur | null = null;
    for (const id of ont) {
      const j = etat.joueurs[id];
      if (!j || j.clubId !== club.id) continue;
      if (!meilleur || (m.notes[id] ?? 0) > (m.notes[meilleur.id] ?? 0)) meilleur = j;
    }
    if (meilleur && (m.notes[meilleur.id] ?? 0) >= 7.8 && !dejaRecu(etat, manager, 'merci', etat.jour - DELAI_MERCI) && r2.chance(0.5)) {
      const adv = etat.clubs[m.dom === club.id ? m.ext : m.dom];
      ajouterMessage(etat, {
        manager, categorie: 'joueur', expediteur: meilleur.nom, joueur: meilleur.id, lien: `joueur/${meilleur.id}`, cle: 'merci',
        sujet: 'Merci pour ta confiance',
        corps: r2.choisir([
          `Quel match contre ${adv.court} ! Merci de m'avoir fait confiance, je suis fier de porter ce maillot.`,
          `Content de ma prestation contre ${adv.court}. Je continuerai à tout donner pour l'équipe.`,
        ]),
        reponses: [{ id: 'bravo', texte: 'Bravo, continue comme ça' }, { id: 'concentre', texte: 'Reste concentré' }],
      });
    }
  }
}

/** Un joueur d'un club humain est suspendu pour le prochain match (carton rouge ou cumul de jaunes). */
function boiteSuspensions(etat: EtatJeu, m: Match): void {
  if (!m.compos) return;
  for (const cote of ['dom', 'ext'] as const) {
    const club = etat.clubs[m[cote]];
    if (!club?.manager) continue;
    for (const id of m.compos[cote]) {
      const j = etat.joueurs[id];
      if (!j || j.clubId !== club.id || !j.suspension || j.suspension <= 0) continue;
      const rouge = m.evenements.some((e) => e.type === 'rouge' && e.joueur === id);
      const n = j.suspension;
      ajouterMessage(etat, {
        manager: club.manager, categorie: 'joueur', expediteur: 'Commission de discipline', joueur: j.id, lien: `joueur/${j.id}`,
        sujet: `Suspension : ${j.nom}`,
        corps: rouge
          ? `${j.nom} a été expulsé contre ${etat.clubs[m.dom === club.id ? m.ext : m.dom].court}. Il est suspendu pour ${n} match${n > 1 ? 's' : ''} et ne pourra pas être aligné.`
          : `${j.nom} a reçu son cinquième carton jaune de la saison. Il est suspendu pour le prochain match et ne pourra pas être aligné.`,
      });
    }
  }
}

/** Promesses de temps de jeu : le joueur doit jouer dans les 3 matchs qui suivent. */
function traiterPromesses(etat: EtatJeu, manager: ManagerId, club: Club, ont: Set<string>): void {
  for (const msg of boite(etat)) {
    if (msg.manager !== manager || msg.suite?.type !== 'promesse-temps') continue;
    const id = String(msg.suite.donnees?.joueur ?? msg.joueur);
    const j = etat.joueurs[id];
    if (!j || j.clubId !== club.id) { msg.suite = undefined; continue; }
    if (ont.has(id)) { msg.suite = undefined; continue; }
    const restants = Number(msg.suite.donnees?.restants ?? MATCHS_PROMESSE) - 1;
    if (restants > 0) { msg.suite.donnees = { ...msg.suite.donnees, restants }; continue; }
    msg.suite = undefined;
    j.moral = Math.max(5, j.moral - 15);
    ajouterMessage(etat, {
      manager, categorie: 'joueur', expediteur: j.nom, joueur: j.id, lien: `joueur/${j.id}`,
      sujet: "Tu m'avais promis…",
      corps: `Tu m'avais promis que j'aurais ma chance et je n'ai toujours pas joué. Je me sens trahi, coach. Je ne comprends pas.`,
    });
  }
}

// ───────────────────────── Jour par jour ─────────────────────────

/** À appeler une fois par jour (contrats, recrutement, direction, promesses périmées). */
export function boiteJour(etat: EtatJeu): void {
  const d = dateDe(etat.jour);
  for (const { manager, club } of managersHumains(etat)) {
    for (const msg of boite(etat)) {
      if (msg.manager === manager && msg.suite?.jusqua !== undefined && msg.suite.jusqua < etat.jour) msg.suite = undefined;
    }
    const joueurs = club.effectif.map((id) => etat.joueurs[id]).filter(Boolean);

    // Début de saison : un récapitulatif des contrats qui finissent, pour ne pas être surpris en juin
    const cleFins = `fins:${etat.saison}`;
    if (d.mois === 7 && !dejaRecu(etat, manager, cleFins, etat.jour - 40)) {
      const fins = joueurs.filter((j) => !j.pret && j.contrat?.fin === etat.saison).sort((a, b) => b.note - a.note);
      if (fins.length) {
        ajouterMessage(etat, {
          manager, categorie: 'contrat', expediteur: 'Direction sportive', cle: cleFins, lien: 'effectif/fin',
          sujet: `${fins.length} contrat${fins.length > 1 ? 's se terminent' : ' se termine'} en juin`,
          corps: `En fin de contrat à la fin de cette saison : ${fins.map((j) => `${j.nom} (${j.age} ans, ${Math.round(j.note)})`).join(', ')}. Sans prolongation, ils partiront libres.`,
        });
      }
    }

    // Contrats qui se terminent en juin
    if (d.jour === 1 && (d.mois === 1 || d.mois === 4)) {
      for (const j of joueurs) {
        if (j.pret || !j.contrat || j.contrat.fin !== etat.saison) continue;
        const cle = `contrat:${j.id}:${etat.saison}:${d.mois}`;
        if (dejaRecu(etat, manager, cle, etat.jour - 10)) continue;
        // on lui a déjà dit qu'il ne serait pas prolongé : pas de relance en avril
        if (boite(etat).some((x) => x.manager === manager && x.cle?.startsWith(`contrat:${j.id}:${etat.saison}:`) && x.reponseChoisie === 'nonprolong')) continue;
        const r = rng(etat.graine, 'boite-contrat', j.id, etat.jour);
        ajouterMessage(etat, {
          manager, categorie: 'contrat', expediteur: r.chance(0.5) ? j.nom : `Agent de ${j.nom}`, joueur: j.id, cle, lien: `joueur/${j.id}`,
          sujet: 'Mon contrat se termine en juin',
          corps: d.mois === 1
            ? `Mon contrat arrive à échéance en juin prochain. Je voudrais savoir quels sont tes projets me concernant avant que d'autres clubs ne s'intéressent à moi.`
            : `Il ne reste que quelques mois à mon contrat et nous n'avons toujours pas discuté. Il serait temps de parler de la suite.`,
          reponses: [{ id: 'bientot', texte: 'On en parle bientôt' }, { id: 'nonprolong', texte: 'Je ne compte pas te prolonger' }],
        });
      }
    }

    // Intérêt d'un joueur pendant le mercato (une fois par semaine)
    if (d.jourSemaine === 1 && mercatoOuvert(etat.jour)) recrutement(etat, manager, club, joueurs);

    // Direction : confiance en baisse (au plus une fois par mois)
    const man = etat.managers[manager];
    if (d.jour === 1 && man.confiance < 35 && !dejaRecu(etat, manager, 'confiance', etat.jour - 28)) {
      ajouterMessage(etat, {
        manager, categorie: 'direction', expediteur: 'Direction du club', cle: 'confiance',
        sujet: 'La direction est inquiète',
        corps: `La direction commence à douter de ta capacité à atteindre les objectifs fixés pour ${club.nom}. Il faut redresser la situation rapidement.`,
      });
    }
  }
}

function recrutement(etat: EtatJeu, manager: ManagerId, club: Club, joueurs: Joueur[]): void {
  const r = rng(etat.graine, 'boite-recrut', manager, etat.jour);
  if (!r.chance(0.6)) return;
  const moy = moyenne(joueurs.map((j) => j.note));
  const candidats = Object.values(etat.joueurs).filter((j) => j.clubId !== club.id && !j.pret && j.note >= moy - 3 && j.note <= moy + 4
    && !(j.clubId && etat.clubs[j.clubId]?.manager)
    && (j.clubId === null || j.enVente || j.contrat?.fin === etat.saison)
    && !dejaRecu(etat, manager, `recrut:${j.id}`, etat.jour - 60));
  if (!candidats.length) return;
  const j = r.choisir(candidats);
  const situation = j.clubId === null ? 'libre de tout contrat' : j.enVente ? 'sur la liste des transferts' : 'en fin de contrat';
  ajouterMessage(etat, {
    manager, categorie: 'recrutement', expediteur: `Agent de ${j.nom}`, joueur: j.id, cle: `recrut:${j.id}`, lien: `joueur/${j.id}`,
    sujet: `${j.nom} aimerait rejoindre ${club.court}`,
    corps: `Bonjour coach, mon client ${j.nom} (${j.age} ans, ${Math.round(j.note)} de note), ${situation}, serait très intéressé par ${club.nom}. Si tu veux en savoir plus, je suis à ta disposition.`,
    reponses: [{ id: 'conditions', texte: 'Envoie-moi ses conditions' }, { id: 'pas-interesse', texte: 'Pas intéressé' }],
  });
}

// ───────────────────────── Événements ─────────────────────────

/** Une offre vient d'être déposée pour un joueur d'un club humain. */
export function boiteOffreRecue(etat: EtatJeu, o: Offre): void {
  const vendeur = o.vendeur ? etat.clubs[o.vendeur] : null;
  const manager = vendeur?.manager;
  if (!manager) return;
  const acheteur = etat.clubs[o.acheteur];
  const j = etat.joueurs[o.joueur];
  ajouterMessage(etat, {
    manager, categorie: 'transfert', expediteur: acheteur.nom, joueur: j.id, lien: 'mercato/recues',
    sujet: o.type === 'pret' ? `Demande de prêt pour ${j.nom}` : `Offre pour ${j.nom}`,
    corps: o.type === 'pret'
      ? `${acheteur.nom} voudrait prendre ${j.nom} en prêt. Tu peux répondre depuis l'écran des offres reçues.`
      : `${acheteur.nom} a fait une offre pour ${j.nom}. Tu peux l'accepter, la refuser ou faire une contre-proposition depuis l'écran des offres reçues.`,
  });
}

/** Réponse ou conclusion d'un dossier de transfert, côté acheteur ou vendeur. */
export function boiteDossier(etat: EtatJeu, o: Offre, manager: ManagerId): void {
  const j = etat.joueurs[o.joueur];
  const vente = etat.managers[manager]?.club === o.vendeur;
  const sujet = o.statut === 'conclue' ? (vente ? `${j.nom} a quitté le club` : `${j.nom} a signé !`)
    : o.statut === 'contre_club' ? `Contre-proposition pour ${j.nom}`
    : o.statut === 'attente_joueur' && !vente ? `Accord du club pour ${j.nom}`
    : o.statut === 'contre_joueur' ? `${j.nom} attend une meilleure proposition`
    : o.statut === 'refusee' || o.statut === 'refusee_joueur' || o.statut === 'expiree' ? `Dossier ${j.nom} : c'est non` : null;
  if (!sujet) return;
  const dernier = o.journal[o.journal.length - 1]?.texte ?? '';
  ajouterMessage(etat, {
    manager, categorie: 'transfert', expediteur: 'Cellule recrutement', joueur: j.id,
    lien: o.statut === 'conclue' ? `joueur/${j.id}` : 'mercato/offres', sujet,
    corps: o.statut !== 'conclue' ? `${j.nom} : ${dernier}`
      : vente ? `L'accord entre ${j.nom} et ${etat.clubs[o.acheteur].nom} est officiel.` : `${j.nom} fait désormais partie de ton effectif.`,
  });
}

/** Un joueur d'un club humain vient de se blesser. */
export function boiteBlessure(etat: EtatJeu, j: Joueur, libelle: string, duree: string): void {
  const manager = j.clubId ? etat.clubs[j.clubId]?.manager : null;
  if (!manager) return;
  ajouterMessage(etat, {
    manager, categorie: 'medical', expediteur: 'Staff médical', joueur: j.id, lien: `joueur/${j.id}`,
    sujet: `${j.nom} est blessé`,
    corps: `${j.nom} souffre de ${libelle}. Durée d'indisponibilité estimée : ${duree}.`,
  });
}

/** Objectif de la direction (début de saison). */
export function boiteObjectif(etat: EtatJeu, manager: ManagerId, clubNom: string, libelle: string): void {
  ajouterMessage(etat, {
    manager, categorie: 'direction', expediteur: 'Direction du club',
    sujet: 'Objectif de la saison',
    corps: `Pour cette saison, la direction de ${clubNom} te fixe l'objectif suivant : ${libelle.toLowerCase()}. Nous comptons sur toi.`,
  });
}

// ───────────────────────── Réponses ─────────────────────────

export function lireMessage(etat: EtatJeu, manager: ManagerId, id: string): boolean {
  const m = boite(etat).find((x) => x.id === id && x.manager === manager);
  if (!m) return false;
  m.lu = true;
  return true;
}

export function toutLire(etat: EtatJeu, manager: ManagerId): void {
  for (const m of boite(etat)) if (m.manager === manager) m.lu = true;
}

/** L'agent détaille ce qu'il faut pour faire venir son joueur. */
function envoyerConditions(etat: EtatJeu, manager: ManagerId, j: Joueur | undefined, club: Club | undefined): void {
  if (!j || !club || j.clubId === club.id) return;
  const vendeur = j.clubId ? etat.clubs[j.clubId] : null;
  const indemnite = vendeur ? `environ ${formaterMontant(prixDemande(etat, j, vendeur, club))} à payer à ${vendeur.nom}` : 'aucune indemnité, il est libre';
  ajouterMessage(etat, {
    manager, categorie: 'recrutement', expediteur: `Agent de ${j.nom}`, joueur: j.id, lien: `joueur/${j.id}`,
    sujet: `Les conditions de ${j.nom}`,
    corps: `Voici ce qu'il faut : un salaire d'environ ${formaterMontant(salaireDemande(etat, j, club))} par an, et ${indemnite}. Fais ton offre depuis sa fiche.`,
  });
}

/** Applique la réponse du manager. Renvoie le message de retour, ou une erreur. */
export function repondre(etat: EtatJeu, manager: ManagerId, id: string, reponse: string): { ok: boolean; message: string } {
  const m = boite(etat).find((x) => x.id === id && x.manager === manager);
  if (!m) return { ok: false, message: 'Message introuvable.' };
  if (!m.reponses?.length) return { ok: false, message: 'Ce message ne demande pas de réponse.' };
  if (m.reponseChoisie) return { ok: false, message: 'Tu as déjà répondu à ce message.' };
  const choix = m.reponses.find((r) => r.id === reponse);
  if (!choix) return { ok: false, message: 'Réponse inconnue.' };
  m.reponseChoisie = choix.id;
  m.lu = true;
  const j = m.joueur ? etat.joueurs[m.joueur] : undefined;
  const clubId = etat.managers[manager]?.club;
  const monJoueur = !!j && !!clubId && j.clubId === clubId;
  const moral = (delta: number) => { if (monJoueur) j!.moral = Math.max(5, Math.min(100, j!.moral + delta)); };

  switch (choix.id) {
    case 'chance':
      moral(8);
      if (monJoueur) m.suite = { type: 'promesse-temps', jusqua: etat.jour + 90, donnees: { joueur: j!.id, restants: MATCHS_PROMESSE } };
      break;
    case 'entrainement': moral(-3); break;
    case 'vente':
      moral(-12);
      if (monJoueur && !j!.pret) { j!.enVente = true; j!.prixVente = Math.round(j!.valeur); }
      break;
    case 'bravo': moral(4); break;
    case 'concentre': moral(1); break;
    case 'bientot': moral(3); break;
    case 'nonprolong': moral(-10); break;
    case 'conditions': envoyerConditions(etat, manager, j, clubId ? etat.clubs[clubId] : undefined); break;
    default: break; // « pas intéressé » : simple réponse
  }
  return { ok: true, message: 'Réponse envoyée.' };
}

export const CATEGORIES_BOITE: CategorieBoite[] = ['joueur', 'contrat', 'recrutement', 'transfert', 'direction', 'medical', 'presse', 'scouting', 'formation'];
