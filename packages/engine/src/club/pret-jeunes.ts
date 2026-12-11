/**
 * Vrai prêt des jeunes du centre de formation (clubs humains seulement).
 *
 * 1. « Chercher un prêt » (pendant un mercato, jeune de 17 ans ou plus et noté 50 ou plus) : 2 à 5 jours plus tard,
 *    des clubs de D2 ou du bas de D1 du même pays répondent par la boîte mail (0 à 4 propositions selon son niveau),
 *    avec le temps de jeu promis (d'après son rang à son poste dans leur effectif) et la part du salaire payée.
 * 2. En acceptant, le jeune devient un vrai joueur (premier contrat comme une promotion) prêté jusqu'au 30 juin :
 *    mécanisme ordinaire `j.pret` (+ `pret.academie`), il joue réellement avec le club d'accueil.
 * 3. Sa progression dépend de son vrai temps de jeu (voir `facteurPretJeune`), un rapport arrive chaque mois,
 *    le retour se fait le 1er juillet dans l'effectif professionnel ; rappel possible pendant un mercato.
 */
import { ajouterMessage } from '../boite';
import { dateDe, debutSaison, finMercato, mercatoOuvert } from '../dates';
import { EFFECTIF } from '../reglages';
import { borner, rng } from '../rng';
import { actualite, ajouterALEffectif, joueursDuClub } from '../util';
import type { Club, ClubId, EtatJeu, JeuneAcademie, Joueur, Ligne, MessageBoite, PropositionPretJeune, RolePret } from '../types';
import { academieDe, joueurDepuisJeune } from './academie';
import { besoinsFormation, forceReference } from './compo';

/** Âge et note minimum pour chercher un prêt : en dessous, il n'a pas le niveau d'un championnat professionnel. */
export const PRET_JEUNE = { ageMin: 17, noteMin: 50, delaiMin: 2, delaiMax: 5 };

export const LIBELLE_ROLE: Record<RolePret, string> = { titulaire: 'titulaire', rotation: 'temps de jeu partagé', remplacant: 'remplaçant' };

/** Peut-on chercher un prêt pour ce jeune ? null si oui, sinon la raison. */
export function pretJeunePossible(y: JeuneAcademie): string | null {
  if (y.age < PRET_JEUNE.ageMin) return `Trop jeune : un prêt est possible à partir de ${PRET_JEUNE.ageMin} ans.`;
  if (Math.round(y.note) < PRET_JEUNE.noteMin) return `Niveau trop faible (note ${PRET_JEUNE.noteMin} minimum) : laisse-le progresser au centre.`;
  return null;
}

const ROLES: RolePret[] = ['titulaire', 'rotation', 'remplacant'];

/**
 * Rôle qu'un club peut promettre ; null = pas intéressé. Deux critères, le plus prudent l'emporte :
 * - son rang à son poste d'après la formation du club (un joueur noté jusqu'à 1,5 point de moins passe encore devant) ;
 * - l'écart avec le niveau du club (titulaire à 5 points au plus sous son niveau, temps partagé à 8, remplaçant à 11),
 *   pour qu'une ligne peu fournie ne fasse pas promettre une place à un jeune trop faible.
 */
export function rolePourClub(etat: EtatJeu, club: Club, ligne: Ligne, note: number, niveau = forceReference(etat, club)): RolePret | null {
  const devant = joueursDuClub(etat, club.id).filter((j) => j.ligne === ligne && j.note > note - 1.5).length;
  const t = besoinsFormation(club.tactique.formation)[ligne];
  const parRang = devant < t ? 0 : devant < t + (ligne === 'G' ? 0 : 2) ? 1 : devant < t + (ligne === 'G' ? 1 : 4) ? 2 : 3;
  const ecart = niveau - note;
  const parNiveau = ecart <= 5 ? 0 : ecart <= 8 ? 1 : ecart <= 11 ? 2 : 3;
  return ROLES[Math.max(parRang, parNiveau)] ?? null;
}

/** Clubs susceptibles d'accueillir un jeune : D2 et moitié basse de D1 du pays, gérés par l'ordinateur. */
function clubsAccueil(etat: EtatJeu, proprietaire: Club): { club: Club; division: 1 | 2 }[] {
  const res: { club: Club; division: 1 | 2 }[] = [];
  for (const comp of Object.values(etat.competitions)) {
    if (comp.type !== 'championnat' || comp.pays !== proprietaire.pays || !comp.division) continue;
    let clubs = comp.clubs.map((id) => etat.clubs[id]).filter((c) => c && !c.manager && !c.reserve && c.id !== proprietaire.id);
    if (comp.division === 1) {
      const tri = clubs.map((c) => ({ c, f: forceReference(etat, c) })).sort((a, b) => a.f - b.f);
      clubs = tri.slice(0, Math.ceil(tri.length / 2)).map((x) => x.c);
    }
    for (const c of clubs) res.push({ club: c, division: comp.division });
  }
  return res;
}

/** Réponses des clubs (déterministe). Le plus souvent 2 à 4 ; 0 ou 1 si le jeune est trop juste. */
export function propositionsPretJeune(etat: EtatJeu, proprietaire: Club, y: JeuneAcademie): PropositionPretJeune[] {
  const r = rng(etat.graine, 'pret-jeune', y.id, y.recherchePret?.demande ?? etat.jour);
  const poids: Record<RolePret, number> = { titulaire: 3, rotation: 2, remplacant: 1 };
  const candidats = clubsAccueil(etat, proprietaire)
    .map((x) => ({ ...x, role: rolePourClub(etat, x.club, y.ligne, y.note) }))
    .filter((x): x is typeof x & { role: RolePret } => x.role !== null)
    .map((x) => ({ ...x, score: poids[x.role] * (x.division === 2 ? 1.3 : 1) * r.reel(0.6, 1.4) }))
    .sort((a, b) => b.score - a.score);
  const utiles = candidats.filter((x) => x.role !== 'remplacant').length;
  let n: number;
  if (utiles >= 2) n = r.entier(2, 4);
  else if (utiles === 1) n = r.entier(1, 2);
  else n = candidats.length && r.chance(0.6) ? 1 : 0;
  return candidats.slice(0, Math.min(n, candidats.length)).map((x) => ({
    club: x.club.id, role: x.role,
    partSalaire: x.role === 'titulaire' ? r.choisir([0.75, 1, 1]) : x.role === 'rotation' ? r.choisir([0.5, 0.75, 1]) : r.choisir([0.5, 0.5, 0.75]),
  }));
}

function nomDivision(etat: EtatJeu, c: Club): string {
  return c.ligue ? etat.competitions[c.ligue]?.nom ?? '' : '';
}

// ───────────────────────── Actions du manager ─────────────────────────

/** « Chercher un prêt » : les réponses arrivent 2 à 5 jours plus tard, avant la fin du mercato. */
export function chercherPretJeune(etat: EtatJeu, club: Club, id: string): string | null {
  const y = academieDe(club).find((x) => x.id === id);
  if (!y) return 'Jeune introuvable.';
  const raison = pretJeunePossible(y);
  if (raison) return raison;
  if (!mercatoOuvert(etat.jour)) return 'Les prêts se font pendant le mercato (juillet-août et janvier). Reviens à ce moment-là.';
  const fin = finMercato(etat.jour)!;
  if (fin - etat.jour < PRET_JEUNE.delaiMin) return 'Le mercato ferme dans moins de 2 jours : trop tard pour trouver un club.';
  if (y.recherchePret) return y.recherchePret.propositions ? 'Des clubs ont déjà répondu : choisis une proposition ou refuse-les.' : 'Une recherche est déjà en cours.';
  const r = rng(etat.graine, 'pret-jeune-delai', y.id, etat.jour);
  const delai = Math.min(r.entier(PRET_JEUNE.delaiMin, PRET_JEUNE.delaiMax), fin - etat.jour);
  y.recherchePret = { demande: etat.jour, reponse: etat.jour + delai, expire: fin };
  return null;
}

/** Accepte la proposition d'un club : le jeune devient joueur professionnel prêté jusqu'au 30 juin. */
export function accepterPretJeune(etat: EtatJeu, club: Club, id: string, accueilId: ClubId): Joueur | string {
  const y = academieDe(club).find((x) => x.id === id);
  if (!y) return 'Jeune introuvable.';
  const p = y.recherchePret?.propositions?.find((x) => x.club === accueilId);
  if (!p) return "Ce club n'a pas fait de proposition.";
  if (!mercatoOuvert(etat.jour)) return 'Le mercato est fermé : cette proposition a expiré.';
  const accueil = etat.clubs[accueilId];
  if (!accueil || accueil.manager) return "Ce club n'est plus en mesure de l'accueillir.";
  const message = y.recherchePret!.message;
  const j = joueurDepuisJeune(etat, club, y);
  j.pret = {
    clubPreteur: club.id, fin: finDuPret(etat), partSalaire: p.partSalaire, optionAchat: null, obligationAchat: false,
    minutesDebut: 0, noteDebut: j.note, academie: { debut: etat.jour, role: p.role },
  };
  j.tempsJeu = 0.4;
  ajouterALEffectif(etat, j, accueil.id);
  etat.stats.prets++;
  fermerMessagePretJeune(etat, message, `pretjeune:${accueilId}`);
  actualite(etat, 'pret', `${club.nom} prête ${j.nom} (${j.age} ans), issu de son centre de formation, à ${accueil.nom}.`, [club.id, accueil.id], club.manager);
  return j;
}

/** 30 juin de la saison en cours (le prêt finit avec la saison, comme les prêts ordinaires). */
function finDuPret(etat: EtatJeu): number {
  return debutSaison(etat.saison + 1) - 1;
}

/** Refuse toutes les propositions : le jeune reste au centre. */
export function refuserPretsJeune(etat: EtatJeu, club: Club, id: string): string | null {
  const y = academieDe(club).find((x) => x.id === id);
  if (!y?.recherchePret) return 'Aucune recherche de prêt en cours.';
  fermerMessagePretJeune(etat, y.recherchePret.message, 'pretjeune-non');
  delete y.recherchePret;
  return null;
}

/** Rappel d'un jeune prêté (pendant un mercato) : il rejoint l'effectif professionnel. */
export function rappelerPretJeune(etat: EtatJeu, club: Club, j: Joueur): string | null {
  if (!j.pret?.academie || j.pret.clubPreteur !== club.id) return "Ce joueur n'est pas un jeune prêté par ton club.";
  if (!mercatoOuvert(etat.jour)) return 'Un rappel de prêt ne peut se faire que pendant le mercato (janvier ou juillet-août).';
  if (club.effectif.length >= EFFECTIF.max) return `Effectif complet (${EFFECTIF.max} joueurs) : libère un joueur avant.`;
  const accueil = j.clubId ? etat.clubs[j.clubId] : null;
  j.pret = null;
  ajouterALEffectif(etat, j, club.id);
  actualite(etat, 'pret', `${club.nom} rappelle ${j.nom}${accueil ? `, prêté à ${accueil.nom}` : ''}.`, [club.id], club.manager);
  return null;
}

export function fermerMessagePretJeune(etat: EtatJeu, id: string | undefined, reponse: string): void {
  const m = id ? etat.boite?.find((x) => x.id === id) : undefined;
  if (m && !m.reponseChoisie) { m.reponseChoisie = reponse; m.lu = true; }
}

/** Réponse au message des propositions, depuis la boîte mail. null si le message ne concerne pas un prêt de jeune. */
export function repondrePretJeune(etat: EtatJeu, club: Club, m: MessageBoite, reponse: string): { ok: boolean; message: string } | null {
  if (!m.cle?.startsWith('pret-jeune:')) return null;
  if (m.reponseChoisie) return { ok: false, message: 'Tu as déjà répondu à ce message.' };
  const id = m.cle.slice('pret-jeune:'.length).split('@')[0];
  const y = academieDe(club).find((x) => x.id === id);
  if (!y?.recherchePret?.propositions) return { ok: false, message: 'Ces propositions ne sont plus valables.' };
  if (reponse === 'pretjeune-non') {
    refuserPretsJeune(etat, club, id);
    return { ok: true, message: `${y.nom} reste au centre de formation.` };
  }
  const res = accepterPretJeune(etat, club, id, reponse.replace(/^pretjeune:/, ''));
  if (typeof res === 'string') return { ok: false, message: res };
  return { ok: true, message: `${res.nom} est prêté à ${etat.clubs[res.clubId!].nom} jusqu'au 30 juin.` };
}

// ───────────────────────── Chaque jour ─────────────────────────

/** Réponses des clubs, expiration des propositions, rapports mensuels des clubs d'accueil. */
export function pretsJeunesJour(etat: EtatJeu): void {
  for (const club of Object.values(etat.clubs)) {
    if (!club.manager || !club.academie?.length) continue;
    for (const y of club.academie) {
      const rp = y.recherchePret;
      if (!rp) continue;
      if (rp.expire !== undefined && etat.jour > rp.expire) {
        const m = rp.message ? etat.boite?.find((x) => x.id === rp.message) : undefined;
        if (m && !m.reponseChoisie) { m.reponseChoisie = 'expire'; m.corps += '\n\nLe mercato est fermé : ces propositions ont expiré.'; }
        delete y.recherchePret;
        continue;
      }
      if (!rp.propositions && etat.jour >= rp.reponse) envoyerPropositions(etat, club, y);
    }
  }
  if (dateDe(etat.jour).jour === 1) rapportsMensuels(etat);
}

function envoyerPropositions(etat: EtatJeu, club: Club, y: JeuneAcademie): void {
  const rp = y.recherchePret!;
  const props = propositionsPretJeune(etat, club, y);
  const manager = club.manager!;
  if (!props.length) {
    delete y.recherchePret;
    const niveaux = clubsAccueil(etat, club).map((x) => forceReference(etat, x.club)).sort((a, b) => a - b);
    const plusFaible = Math.round(niveaux[0] ?? 60);
    ajouterMessage(etat, {
      manager, categorie: 'formation', expediteur: 'Directeur du centre de formation', lien: 'formation', cle: `pret-jeune-aucun:${y.id}:${etat.jour}`,
      sujet: `Pas de club pour ${y.nom}`,
      corps: `Aucun club n'a donné suite pour ${y.nom}. Avec une note de ${Math.round(y.note)}, il serait trop loin dans la hiérarchie à son poste, même dans les équipes les plus modestes (niveau ${plusFaible} environ). Laisse-le progresser au centre ou en réserve, et retente au prochain mercato.`,
    });
    return;
  }
  rp.propositions = props;
  const lignes = props.map((p, i) => {
    const c = etat.clubs[p.club];
    return `${i + 1}. ${c.nom} (${nomDivision(etat, c)}) : ${LIBELLE_ROLE[p.role]} promis, ${Math.round(p.partSalaire * 100)} % du salaire pris en charge.`;
  });
  const m = ajouterMessage(etat, {
    manager, categorie: 'formation', expediteur: 'Directeur du centre de formation', lien: 'formation', cle: `pret-jeune:${y.id}@${rp.demande}`,
    sujet: `${props.length > 1 ? `${props.length} clubs veulent` : 'Un club veut'} ${y.nom} en prêt`,
    corps: [
      `${props.length > 1 ? 'Voici les clubs intéressés' : 'Voici le club intéressé'} par un prêt de ${y.nom} (${y.age} ans, note ${Math.round(y.note)}) jusqu'au 30 juin :`,
      ...lignes,
      props.length === 1 && props[0].role === 'remplacant' ? 'Il est encore un peu juste : un seul club répond, et pour un rôle de remplaçant.' : '',
      `En acceptant, il signe son premier contrat professionnel (3 saisons) et part jouer là-bas. Plus il joue, plus il progresse ; s'il joue peu, il progressera moins qu'en restant chez nous. Propositions valables jusqu'à la fin du mercato.`,
    ].filter(Boolean).join('\n'),
    reponses: [
      ...props.map((p) => ({ id: `pretjeune:${p.club}`, texte: `Accepter ${etat.clubs[p.club].nom}` })),
      { id: 'pretjeune-non', texte: 'Refuser, il reste au centre' },
    ],
  });
  rp.message = m.id;
}

/** Bilan d'un jeune prêté depuis le début du prêt : matchs, minutes, buts, passes, note, part du temps de jeu. */
export function bilanPretJeune(etat: EtatJeu, j: Joueur): { matchs: number; minutes: number; buts: number; passes: number; note: number | null; part: number; matchsClub: number } {
  const s = j.stats;
  const debut = j.pret?.academie?.debut ?? j.arrivee;
  const club = j.clubId;
  let matchsClub = 0;
  if (club) for (const m of Object.values(etat.matchs)) if (m.joue && m.jour >= debut && (m.dom === club || m.ext === club)) matchsClub++;
  const memeClub = s.clubId === club;
  const matchs = memeClub ? s.matchs : 0, minutes = memeClub ? s.minutes : 0;
  return {
    matchs, minutes, buts: memeClub ? s.buts : 0, passes: memeClub ? s.passes : 0,
    note: matchs ? s.sommeNotes / matchs : null,
    part: matchsClub ? borner(minutes / (90 * matchsClub), 0, 1) : 0, matchsClub,
  };
}

function texteBilan(b: ReturnType<typeof bilanPretJeune>): string {
  const stats = `${b.matchs} match${b.matchs > 1 ? 's' : ''} sur ${b.matchsClub}, ${b.minutes} minutes, ${b.buts} but${b.buts > 1 ? 's' : ''}, ${b.passes} passe${b.passes > 1 ? 's' : ''} décisive${b.passes > 1 ? 's' : ''}`;
  return b.note !== null ? `${stats}, note moyenne ${b.note.toFixed(1)}` : stats;
}

function rapportsMensuels(etat: EtatJeu): void {
  for (const j of Object.values(etat.joueurs)) {
    const pa = j.pret?.academie;
    if (!pa || !j.clubId) continue;
    const proprio = etat.clubs[j.pret!.clubPreteur];
    if (!proprio?.manager || etat.jour - pa.debut < 20) continue;
    const accueil = etat.clubs[j.clubId];
    const b = bilanPretJeune(etat, j);
    let ton: string;
    if (b.part >= 0.6) ton = `${j.nom} s'est imposé chez nous : il joue presque tous les matchs et progresse vite.`;
    else if (b.part >= 0.3) ton = `${j.nom} gagne peu à peu sa place : il alterne entre le terrain et le banc.`;
    else if (b.matchs > 0) ton = `${j.nom} joue peu pour le moment. La concurrence est rude à son poste ; s'il reste sur le banc, il progressera moins que chez vous.`;
    else ton = `${j.nom} n'a pas encore joué. La concurrence est rude à son poste : un rappel au prochain mercato est à envisager.`;
    pa.dernierSuivi = etat.jour;
    ajouterMessage(etat, {
      manager: proprio.manager, categorie: 'formation', expediteur: accueil.nom, joueur: j.id, lien: `joueur/${j.id}`, cle: `pret-jeune-suivi:${j.id}:${etat.jour}`,
      sujet: `Nouvelles de ${j.nom}, prêté à ${accueil.nom}`,
      corps: `${ton}\nDepuis son arrivée : ${texteBilan(b)}. Note actuelle : ${Math.round(j.note)} (${Math.round(j.note) - Math.round(j.pret!.noteDebut) >= 0 ? '+' : ''}${Math.round(j.note) - Math.round(j.pret!.noteDebut)} depuis le début du prêt).`,
    });
  }
}

/** 1er juillet, juste avant la fin des prêts : message de retour pour chaque jeune prêté. */
export function annoncerRetoursPretsJeunes(etat: EtatJeu): void {
  for (const j of Object.values(etat.joueurs)) {
    if (!j.pret?.academie || j.pret.fin > etat.jour || !j.clubId) continue;
    const proprio = etat.clubs[j.pret.clubPreteur];
    if (!proprio?.manager) continue;
    const accueil = etat.clubs[j.clubId];
    const b = bilanPretJeune(etat, j);
    const progres = Math.round(j.note) - Math.round(j.pret.noteDebut);
    ajouterMessage(etat, {
      manager: proprio.manager, categorie: 'formation', expediteur: 'Directeur du centre de formation', joueur: j.id, lien: `joueur/${j.id}`, cle: `pret-jeune-retour:${j.id}:${etat.saison}`,
      sujet: `Retour de prêt : ${j.nom}`,
      corps: `${j.nom} revient de ${accueil.nom} et rejoint l'effectif professionnel. Sa saison : ${texteBilan(b)}. Note ${Math.round(j.pret.noteDebut)} → ${Math.round(j.note)} (${progres >= 0 ? '+' : ''}${progres}).`,
    });
  }
}

/**
 * Facteur de progression d'un jeune prêté selon sa part de temps de jeu (moyenne glissante `tempsJeu`), à comparer
 * à 1 pour le centre de formation et 1,2 pour la réserve. Mesuré sur une saison (60, potentiel 80, 17 ans) :
 * titulaire ≈ +7,4, temps partagé ≈ +5,5 (comme le centre), remplaçant peu utilisé ≈ +1,8 ; réserve ≈ +6, centre ≈ +5,2.
 */
const COURBE_PRET: [number, number][] = [[0, 0.25], [0.15, 0.4], [0.5, 1.25], [0.9, 1.8], [1, 1.85]];
export function facteurPretJeune(tempsJeu: number): number {
  const t = borner(tempsJeu, 0, 1);
  for (let i = 1; i < COURBE_PRET.length; i++) {
    const [x0, y0] = COURBE_PRET[i - 1], [x1, y1] = COURBE_PRET[i];
    if (t <= x1) return y0 + (y1 - y0) * (t - x0) / (x1 - x0);
  }
  return COURBE_PRET[COURBE_PRET.length - 1][1];
}
