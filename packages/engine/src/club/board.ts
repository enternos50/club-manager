/**
 * Direction du club (board) : objectif de saison, jauge de confiance, licenciement,
 * et offres d'emploi d'autres clubs.
 */
import { CHAMPIONNATS, clubsDuChampionnat } from '../competitions/creation';
import { rangDans } from '../competitions/competition';
import { formaterDate } from '../dates';
import { borner, rng } from '../rng';
import { boiteObjectif } from '../boite';
import { actualite, actuEntraineur } from '../util';
import { difficulte, perteConfiance } from '../reglages';
import { forceReference } from './compo';
import { ficheHumain, humainArrive, humainPart, quitterClub } from '../entraineurs/carriere';
import type { Club, ClubId, EtatJeu, Manager, Match, Objectif } from '../types';

export function rangAttendu(etat: EtatJeu, club: Club): { rang: number; taille: number } {
  if (!club.ligue) return { rang: 1, taille: 1 };
  const clubs = clubsDuChampionnat(etat, club.ligue).map((id) => etat.clubs[id]);
  const tri = clubs.map((c) => ({ id: c.id, f: forceReference(etat, c) })).sort((a, b) => b.f - a.f);
  let rang = tri.findIndex((x) => x.id === club.id) + 1;
  // Les résultats de la saison passée dans le même championnat comptent aussi : un club qui finit 4e
  // ne se voit pas fixer « le maintien » l'année suivante.
  const precedent = club.historique.find((h) => h.saison === etat.saison - 1 && h.comp === club.ligue);
  if (precedent) rang = Math.max(1, Math.round((2 * rang + precedent.rang) / 3));
  return { rang, taille: clubs.length };
}

/**
 * Objectif de saison. Pour un club humain, la difficulté le décale d'un cran (plus facile en Débutant,
 * plus dur en Difficile) ; `decalage` permet de forcer ce décalage (aperçu avant la création de la partie).
 * `attendu` : rang attendu déjà calculé (passe groupée sur tous les clubs, voir entraineurs/marche.ts).
 */
export function objectifPour(etat: EtatJeu, club: Club, decalage?: number, attendu?: { rang: number; taille: number }): Objectif {
  const { rang, taille } = attendu ?? rangAttendu(etat, club);
  const div = club.ligue ? CHAMPIONNATS[club.ligue].division : 1;
  let echelle: Objectif[];
  let niveau: number;
  if (div === 1) {
    const descentes = club.ligue === 'L1' || club.ligue === 'BL' ? 3 : 3;
    echelle = [
      { type: 'titre', rangCible: 1, libelle: 'Remporter le championnat' },
      { type: 'ldc', rangCible: 4, libelle: 'Se qualifier pour la Ligue des champions (top 4)' },
      { type: 'europe', rangCible: 7, libelle: 'Se qualifier pour une coupe d\'Europe (top 7)' },
      { type: 'milieu', rangCible: Math.ceil(taille / 2) + 2, libelle: `Finir dans la première moitié (top ${Math.ceil(taille / 2) + 2})` },
      { type: 'maintien', rangCible: taille - descentes, libelle: 'Assurer le maintien' },
    ];
    niveau = rang === 1 ? 0 : rang <= 4 ? 1 : rang <= 7 ? 2 : rang <= Math.ceil(taille / 2) ? 3 : 4;
  } else {
    echelle = [
      { type: 'montee', rangCible: 2, libelle: 'Monter en première division (top 2)' },
      { type: 'haut', rangCible: 6, libelle: 'Jouer le haut de tableau (top 6)' },
      { type: 'maintien', rangCible: taille - 4, libelle: 'Finir en milieu de tableau' },
    ];
    niveau = rang <= 3 ? 0 : rang <= 8 ? 1 : 2;
  }
  // l'échelle va du plus ambitieux au plus modeste : un objectif plus dur, c'est un cran vers le haut
  const d = decalage ?? (club.manager ? difficulte(etat).objectif : 0);
  return echelle[borner(niveau - d, 0, echelle.length - 1)];
}

function managerDuClub(etat: EtatJeu, clubId: ClubId): Manager | null {
  const id = etat.clubs[clubId]?.manager;
  return id ? etat.managers[id] : null;
}

/** Évolution de la confiance après un match d'un club humain. */
export function confianceApresMatch(etat: EtatJeu, m: Match): void {
  const comp = etat.competitions[m.comp];
  for (const [clubId, cote] of [[m.dom, 0], [m.ext, 1]] as [ClubId, number][]) {
    const man = managerDuClub(etat, clubId);
    if (!man || !m.score || !m.cotes) continue;
    const [v, n, d] = cote === 0 ? m.cotes : [m.cotes[2], m.cotes[1], m.cotes[0]];
    const bp = m.score[cote], bc = m.score[1 - cote];
    const pts = bp > bc ? 3 : bp === bc ? 1 : 0;
    const attendus = 3 * v + n;
    void d;
    const poids = comp?.type === 'championnat' ? 1.6 : 0.8;
    man.confiance = borner(man.confiance + perteConfiance(etat, (pts - attendus) * poids), 0, 100);
  }
}

export function confianceMensuelle(etat: EtatJeu, masse: (c: Club) => number): void {
  for (const man of Object.values(etat.managers)) {
    if (!man.club) continue;
    const club = etat.clubs[man.club];
    if (club.finances.solde < 0) man.confiance += perteConfiance(etat, -3);
    if (masse(club) > club.finances.budgetSalarial * 1.05) man.confiance += perteConfiance(etat, -2);
    man.confiance = borner(man.confiance, 0, 100);
    verifierLicenciement(etat, man);
  }
}

export function verifierLicenciement(etat: EtatJeu, man: Manager): void {
  if (!etat.config.licenciement || !man.club) return;
  const club = etat.clubs[man.club];
  const comp = club.ligue ? etat.competitions[club.ligue] : null;
  const joues = comp?.classement.find((l) => l.club === club.id)?.j ?? 0;
  if (man.confiance < 15 && joues >= 8) licencier(etat, man, 'La direction a perdu confiance.');
}

export function licencier(etat: EtatJeu, man: Manager, raison: string): void {
  if (!man.club) return;
  const club = etat.clubs[man.club];
  actualite(etat, 'licenciement', `${man.nom} est licencié par ${club.nom}. ${raison}`, [club.id]);
  humainPart(etat, man, 'licencie');
  club.manager = null;
  club.tactique.auto = true;
  // poste vacant : le marché des entraîneurs le pourvoit (club.entraineur reste null)
  if (etat.entraineurs) club.vacantDepuis = etat.jour;
  man.club = null;
  man.licencie = true;
  man.objectif = null;
  man.reputation = Math.max(5, man.reputation - 8);
}

/** Bilan de fin de saison du board (à appeler avant les montées et descentes). */
export function bilanSaison(etat: EtatJeu): void {
  for (const man of Object.values(etat.managers)) {
    if (!man.club || !man.objectif) continue;
    const club = etat.clubs[man.club];
    const comp = club.ligue ? etat.competitions[club.ligue] : null;
    const rang = comp ? rangDans(comp, club.id) : null;
    const atteint = rang !== null && rang <= man.objectif.rangCible;
    const trophees = Object.values(etat.competitions).filter((c) => c.vainqueur === club.id).length;
    if (atteint) man.confiance += 20; else if (rang !== null) man.confiance += perteConfiance(etat, -Math.min(30, (rang - man.objectif.rangCible) * 4));
    man.confiance += trophees * 10;
    man.confiance = borner(man.confiance, 0, 100);
    man.reputation = borner(man.reputation + (atteint ? 4 : -4) + trophees * 5, 1, 99);
    man.historique.push({ saison: etat.saison, club: club.id, comp: club.ligue, rang, objectif: man.objectif.libelle, atteint });
    actualite(etat, 'board', atteint
      ? `Objectif atteint pour ${club.nom} (${rang}e) : la direction est satisfaite.`
      : `Objectif manqué pour ${club.nom} (${rang}e, objectif : ${man.objectif.libelle.toLowerCase()}).`, [club.id], man.id);
    if (etat.config.licenciement && !atteint && man.confiance < 25) licencier(etat, man, 'Objectif de la saison non atteint.');
  }
}

export function fixerObjectifs(etat: EtatJeu): void {
  for (const man of Object.values(etat.managers)) {
    if (!man.club) continue;
    man.objectif = objectifPour(etat, etat.clubs[man.club]);
    man.confiance = Math.max(man.confiance, 45);
    actualite(etat, 'board', `Objectif de la direction : ${man.objectif.libelle}.`, [man.club], man.id);
    boiteObjectif(etat, man.id, etat.clubs[man.club].nom, man.objectif.libelle);
  }
}

// ───────────────────────── Offres d'emploi ─────────────────────────

/**
 * Niveau du plus gros club qui peut nous appeler pendant qu'on est en poste : les clubs ne misent que sur ce qu'on a
 * prouvé. Première saison : clubs modestes ; chaque objectif atteint en ouvre de plus grands (les géants après 3 ou 4).
 */
export function plafondOffres(man: Manager): number {
  const reussites = man.historique.filter((h) => h.atteint).length;
  return Math.min(man.reputation + 12, 60 + 10 * reussites);
}

export function genererOffresEmploi(etat: EtatJeu, hebdo: boolean): void {
  etat.offresEmploi = etat.offresEmploi.filter((o) => o.expire > etat.jour);
  for (const man of Object.values(etat.managers)) {
    const sansClub = !man.club;
    if (hebdo !== sansClub) continue;
    const r = rng(etat.graine, 'emploi', etat.jour, man.id);
    const confiance = sansClub ? 0 : man.confiance;
    // en poste : rare la première saison, ensuite un peu plus quand la direction est très contente de nous
    const p = sansClub ? 0.5 : man.historique.length === 0 ? 0.04 : 0.07 + Math.max(0, (confiance - 70) / 300);
    if (!r.chance(p)) continue;
    const plafond = plafondOffres(man);
    // la première saison ou après un renvoi, même les plus petits clubs peuvent appeler
    const ouvert = sansClub || man.historique.length === 0;
    const max = sansClub ? Math.max(25, Math.min(man.reputation - 2, plafond)) : plafond;
    const min = ouvert ? 0 : Math.min(man.reputation - 4, plafond - 15);
    const candidats = Object.values(etat.clubs).filter((c) => !c.manager && c.ligue && !c.cree
      && c.reputation >= min && c.reputation <= max && !etat.offresEmploi.some((o) => o.club === c.id && o.manager === man.id));
    if (!candidats.length) continue;
    // les clubs sans entraîneur, ou dont le coach est fragilisé ou moins réputé que nous, appellent plus souvent
    const club = r.choisirPondere(candidats, (c) => poidsOffreEmploi(etat, man, c));
    const expire = etat.jour + 10;
    etat.offresEmploi.push({
      id: `emploi-${etat.jour}-${man.id}-${club.id}`, manager: man.id, club: club.id, expire,
      texte: `${club.nom} (${club.ligue ? CHAMPIONNATS[club.ligue].nom : ''}) vous propose de devenir son entraîneur. Réponse avant le ${formaterDate(expire)}.`,
    });
    actualite(etat, 'emploi', `Offre d'emploi : ${club.nom} souhaite vous engager.`, [club.id], man.id);
  }
}

/** Poids d'un club dans le tirage des offres d'emploi. */
export function poidsOffreEmploi(etat: EtatJeu, man: Manager, c: Club): number {
  if (!etat.entraineurs) return 1;
  const e = c.entraineur ? etat.entraineurs[c.entraineur] : null;
  if (!e) return 4;
  if (e.poste && e.poste.confiance < 40) return 3;
  if (e.reputation < man.reputation) return 2;
  return 0.5;
}

export function accepterEmploi(etat: EtatJeu, man: Manager, clubId: ClubId): void {
  if (man.club) {
    const ancien = etat.clubs[man.club];
    humainPart(etat, man, 'depart');
    ancien.manager = null;
    ancien.tactique.auto = true;
    if (etat.entraineurs) ancien.vacantDepuis = etat.jour;
    actualite(etat, 'emploi', `${man.nom} quitte ${ancien.nom}.`, [ancien.id]);
  }
  const club = etat.clubs[clubId];
  // le coach de l'ordinateur en place laisse sa place au manager humain et devient libre
  const coach = club.entraineur ? etat.entraineurs?.[club.entraineur] : null;
  if (coach) {
    quitterClub(etat, coach, 'remplace-humain');
    if (club.reputation >= 75 || coach.reputation >= 80) actuEntraineur(etat, 'entraineur', `${coach.nomComplet} quitte ${club.nom}, qui confie l'équipe à ${man.nom}.`, [club.id], coach);
  }
  club.entraineur = null;
  delete club.vacantDepuis;
  if (etat.entraineurs) { ficheHumain(etat, man); humainArrive(etat, man, clubId); }
  club.manager = man.id;
  man.club = clubId;
  man.licencie = false;
  man.confiance = 60;
  man.objectif = objectifPour(etat, club);
  etat.offresEmploi = etat.offresEmploi.filter((o) => o.manager !== man.id);
  actualite(etat, 'emploi', `${man.nom} est le nouvel entraîneur de ${club.nom}.`, [club.id]);
}
