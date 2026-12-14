/**
 * Recruteurs : le manager embauche des recruteurs (coût mensuel), leur confie des missions (pays, championnat
 * ou profil) pour quelques semaines ; chaque semaine ils font monter la connaissance des joueurs correspondants,
 * puis envoient un rapport dans la boîte avec les meilleures trouvailles (surtout les jeunes à fort potentiel).
 */
import { ajouterMessage } from './boite';
import { forceReference } from './club/compo';
import { estimation } from './joueurs/recrutement';
import { connaissanceDe } from './joueurs/evolution';
import { rng } from './rng';
import { enregistrerMouvement, formaterMontant } from './util';
import type { Club, EtatJeu, EtatScouting, Joueur, Ligne, ManagerId, MissionScouting, Recruteur, RapportScouting } from './types';

export interface NiveauRecruteur {
  niveau: number;
  nom: string;
  /** coût par mois */
  cout: number;
  /** joueurs examinés par semaine */
  examines: number;
  /** points de connaissance gagnés par joueur et par semaine */
  gain: number;
  /** écart-type du bruit sur le classement des pistes */
  bruit: number;
}

export const NIVEAUX_RECRUTEUR: NiveauRecruteur[] = [
  { niveau: 1, nom: 'Stagiaire', cout: 15_000, examines: 6, gain: 6, bruit: 10 },
  { niveau: 2, nom: 'Recruteur régional', cout: 40_000, examines: 10, gain: 10, bruit: 7 },
  { niveau: 3, nom: 'Recruteur expérimenté', cout: 90_000, examines: 16, gain: 15, bruit: 4 },
  { niveau: 4, nom: 'Chef du réseau international', cout: 180_000, examines: 24, gain: 22, bruit: 2 },
];

export const SEMAINES_MIN = 2;
export const SEMAINES_MAX = 12;

const PRENOMS = ['Marc', 'Julien', 'Antoine', 'Carlos', 'Luca', 'Hans', 'Pierre', 'Diego', 'Thomas', 'Samir', 'Joao', 'Mateo', 'Nicolas', 'Karim', 'Paolo', 'Stefan'];
const NOMS = ['Durand', 'Moreau', 'Silva', 'Rossi', 'Keller', 'Fernandez', 'Lambert', 'Costa', 'Martin', 'Haddad', 'Novak', 'Garcia', 'Bernard', 'Ferrari', 'Weber', 'Santos'];

export function infoNiveau(niveau: number): NiveauRecruteur {
  return NIVEAUX_RECRUTEUR[Math.max(0, Math.min(NIVEAUX_RECRUTEUR.length - 1, niveau - 1))];
}

export function etatScouting(etat: EtatJeu, manager: ManagerId): EtatScouting {
  etat.scouting ??= {};
  return (etat.scouting[manager] ??= { recruteurs: [], missions: [], rapports: [], suivis: [], compteur: 0 });
}

export function maxRecruteurs(club: Club): number {
  return 1 + club.installations.recrutement;
}

export function coutMensuel(sc: EtatScouting): number {
  return sc.recruteurs.reduce((s, x) => s + infoNiveau(x.niveau).cout, 0);
}

const clubDuManager = (etat: EtatJeu, manager: ManagerId): Club | null => {
  const id = etat.managers[manager]?.club;
  return id ? etat.clubs[id] ?? null : null;
};

// ───────────────────────── Commandes ─────────────────────────

export function embaucherRecruteur(etat: EtatJeu, manager: ManagerId, niveau: number): { ok: boolean; message: string } {
  const club = clubDuManager(etat, manager);
  if (!club) return { ok: false, message: "Vous n'avez pas de club." };
  if (!Number.isInteger(niveau) || niveau < 1 || niveau > NIVEAUX_RECRUTEUR.length) return { ok: false, message: 'Niveau de recruteur inconnu.' };
  const sc = etatScouting(etat, manager);
  if (sc.recruteurs.length >= maxRecruteurs(club)) return { ok: false, message: `Ton service de recrutement ne peut pas employer plus de ${maxRecruteurs(club)} recruteurs (améliore-le).` };
  const info = infoNiveau(niveau);
  const r = rng(etat.graine, 'recruteur', manager, sc.compteur);
  sc.compteur += 1;
  const rec: Recruteur = { id: `rec${sc.compteur}`, nom: `${r.choisir(PRENOMS)} ${r.choisir(NOMS)}`, niveau, embauche: etat.jour };
  sc.recruteurs.push(rec);
  return { ok: true, message: `${rec.nom} (${info.nom}) rejoint ta cellule de recrutement : ${formaterMontant(info.cout)} par mois.` };
}

export function licencierRecruteur(etat: EtatJeu, manager: ManagerId, id: string): { ok: boolean; message: string } {
  const sc = etatScouting(etat, manager);
  const rec = sc.recruteurs.find((x) => x.id === id);
  if (!rec) return { ok: false, message: 'Recruteur introuvable.' };
  sc.recruteurs = sc.recruteurs.filter((x) => x.id !== id);
  sc.missions = sc.missions.filter((m) => m.recruteur !== id);
  return { ok: true, message: `${rec.nom} quitte le club.` };
}

export interface ParamsMission {
  recruteur: string;
  cible: MissionScouting['cible'];
  semaines: number;
}

function libelleCible(etat: EtatJeu, c: MissionScouting['cible']): string {
  if (c.type === 'pays') return `Pays : ${c.valeur}`;
  if (c.type === 'ligue') return `Championnat : ${etat.competitions[c.valeur ?? '']?.nom ?? c.valeur}`;
  const pos = c.ligne ? { G: 'gardiens', D: 'défenseurs', M: 'milieux', A: 'attaquants' }[c.ligne] : 'tous postes';
  return `Profil : ${pos}${c.ageMax ? `, ${c.ageMax} ans max` : ''}${c.valeurMax ? `, ${formaterMontant(c.valeurMax)} max` : ''}`;
}

export function lancerMission(etat: EtatJeu, manager: ManagerId, p: ParamsMission): { ok: boolean; message: string; mission?: MissionScouting } {
  const sc = etatScouting(etat, manager);
  const rec = sc.recruteurs.find((x) => x.id === p.recruteur);
  if (!rec) return { ok: false, message: 'Recruteur introuvable.' };
  if (sc.missions.some((m) => m.recruteur === rec.id)) return { ok: false, message: `${rec.nom} est déjà en mission.` };
  if (!Number.isInteger(p.semaines) || p.semaines < SEMAINES_MIN || p.semaines > SEMAINES_MAX) return { ok: false, message: `Durée de mission : ${SEMAINES_MIN} à ${SEMAINES_MAX} semaines.` };
  const c = p.cible;
  if (c.type === 'pays' && !c.valeur) return { ok: false, message: 'Choisis un pays.' };
  if (c.type === 'ligue' && !etat.competitions[c.valeur ?? '']) return { ok: false, message: 'Championnat inconnu.' };
  if (c.type !== 'pays' && c.type !== 'ligue' && c.type !== 'profil') return { ok: false, message: 'Cible inconnue.' };
  sc.compteur += 1;
  const mission: MissionScouting = {
    id: `mis${sc.compteur}`, recruteur: rec.id, cible: { ...c }, libelle: libelleCible(etat, c),
    debut: etat.jour, semaines: p.semaines, restantes: p.semaines, trouvailles: [],
  };
  sc.missions.push(mission);
  return { ok: true, message: `${rec.nom} part en mission (${mission.libelle}, ${p.semaines} semaines).`, mission };
}

export function annulerMission(etat: EtatJeu, manager: ManagerId, id: string): { ok: boolean; message: string } {
  const sc = etatScouting(etat, manager);
  if (!sc.missions.some((m) => m.id === id)) return { ok: false, message: 'Mission introuvable.' };
  sc.missions = sc.missions.filter((m) => m.id !== id);
  return { ok: true, message: 'Mission annulée.' };
}

export function suivreJoueur(etat: EtatJeu, manager: ManagerId, joueur: string, suivre: boolean): { ok: boolean; message: string } {
  const j = etat.joueurs[joueur];
  if (!j) return { ok: false, message: 'Joueur introuvable.' };
  const sc = etatScouting(etat, manager);
  sc.suivis = sc.suivis.filter((x) => x !== joueur);
  if (suivre) sc.suivis.push(joueur);
  return { ok: true, message: suivre ? `${j.nom} est ajouté à tes joueurs suivis.` : `${j.nom} n'est plus suivi.` };
}

// ───────────────────────── Moteur ─────────────────────────

function correspond(etat: EtatJeu, j: Joueur, c: MissionScouting['cible']): boolean {
  if (c.type === 'pays') return j.nationalite === c.valeur;
  if (c.type === 'ligue') return !!j.clubId && etat.clubs[j.clubId]?.ligue === c.valeur;
  if (c.ligne && j.ligne !== c.ligne) return false;
  if (c.ageMax && j.age > c.ageMax) return false;
  if (c.valeurMax && j.valeur > c.valeurMax) return false;
  return true;
}

/** Intérêt réel d'un joueur pour un club : niveau potentiel par rapport au club, et marge de progression des jeunes. */
export function interet(j: Joueur, niveauClub: number): number {
  const apport = Math.max(0, j.plafond - (niveauClub - 3)) * 2;
  const marge = Math.max(0, j.plafond - j.note) * (j.age <= 21 ? 1.2 : j.age <= 24 ? 0.7 : 0.15);
  return apport + marge + (j.age >= 31 ? -10 : 0);
}

/** Pas de contrôle sur la durée : une semaine de mission (appelé chaque lundi). */
export function scoutingHebdo(etat: EtatJeu): void {
  if (!etat.scouting) return;
  for (const [manager, sc] of Object.entries(etat.scouting)) {
    const club = clubDuManager(etat, manager);
    if (!club || !sc.missions.length) continue;
    const niveau = forceReference(etat, club);
    for (const mission of [...sc.missions]) {
      const rec = sc.recruteurs.find((x) => x.id === mission.recruteur);
      if (!rec) { sc.missions = sc.missions.filter((m) => m !== mission); continue; }
      const info = infoNiveau(rec.niveau);
      const r = rng(etat.graine, 'scouting', manager, mission.id, mission.restantes);
      const candidats = Object.values(etat.joueurs)
        .filter((j) => j.clubId !== club.id && correspond(etat, j, mission.cible))
        .map((j) => ({ j, s: interet(j, niveau) + r.normal(0, info.bruit * 3) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, info.examines);
      const gain = info.gain + 2 * club.installations.recrutement;
      for (const { j } of candidats) {
        j.connaissance[club.id] = Math.min(100, connaissanceDe(etat, club.id, j) + gain);
        const reel = interet(j, niveau);
        const existant = mission.trouvailles.find((t) => t.joueur === j.id);
        if (existant) existant.score = reel; else mission.trouvailles.push({ joueur: j.id, score: reel });
        if (j.age <= 21 && j.plafond >= niveau + 8 && j.plafond - j.note >= 8 && !mission.chaude) {
          // piste chaude : un jeune au potentiel rare, signalée tout de suite (une seule fois par mission)
          mission.chaude = true;
          pisteChaude(etat, manager, club, rec, mission, j);
        }
      }
      mission.trouvailles = mission.trouvailles.sort((a, b) => b.score - a.score).slice(0, 15);
      mission.restantes -= 1;
      if (mission.restantes <= 0) {
        rapportFinal(etat, manager, club, rec, mission);
        sc.missions = sc.missions.filter((m) => m !== mission);
      }
    }
  }
}

/** Texte « note estimée ; potentiel estimé » selon la connaissance du joueur. */
export function ficheEstimee(etat: EtatJeu, clubId: string, j: Joueur): { noteMin: number; noteMax: number; potMin: number; potMax: number; connaissance: number } {
  const e = estimation(etat, clubId, j);
  const inc = 1 - e.connaissance / 100;
  const marge = Math.round(1 + 4 * inc);
  const biais = Math.max(-3, Math.min(3, rng(etat.graine, 'biais-note', clubId, j.id).normal(0, 2))) * inc;
  const c = j.note + biais;
  return { noteMin: Math.round(c - marge), noteMax: Math.round(c + marge), potMin: e.min, potMax: e.max, connaissance: e.connaissance };
}

function ligneJoueur(etat: EtatJeu, clubId: string, j: Joueur): string {
  const f = ficheEstimee(etat, clubId, j);
  const club = j.clubId ? etat.clubs[j.clubId]?.court : 'libre';
  return `${j.nom} (${j.age} ans, ${j.postes[0] ?? j.ligne}, ${club}) : note ${f.noteMin}-${f.noteMax}, potentiel ${f.potMin}-${f.potMax}`;
}

function pisteChaude(etat: EtatJeu, manager: ManagerId, club: Club, rec: Recruteur, mission: MissionScouting, j: Joueur): void {
  ajouterMessage(etat, {
    manager, categorie: 'scouting', expediteur: rec.nom, joueur: j.id, lien: `joueur/${j.id}`, cle: `scout-chaud:${j.id}`,
    sujet: `Piste chaude : ${j.nom}`,
    corps: `Coach, en travaillant sur ${mission.libelle.toLowerCase()}, j'ai repéré un jeune qui sort du lot. ${ligneJoueur(etat, club.id, j)}. Il faudrait l'observer de plus près avant de faire une offre.`,
  });
}

function rapportFinal(etat: EtatJeu, manager: ManagerId, club: Club, rec: Recruteur, mission: MissionScouting): void {
  const sc = etatScouting(etat, manager);
  const top = mission.trouvailles.slice(0, 5);
  const rapport: RapportScouting = {
    id: `rap${etat.jour}-${mission.id}`, mission: mission.id, libelle: mission.libelle, recruteur: rec.nom, jour: etat.jour, joueurs: top.map((t) => t.joueur),
  };
  sc.rapports.unshift(rapport);
  if (sc.rapports.length > 30) sc.rapports.length = 30;
  ajouterMessage(etat, {
    manager, categorie: 'scouting', expediteur: rec.nom, lien: 'mercato/recruteurs', cle: `scout-rapport:${mission.id}`,
    sujet: `Rapport de mission : ${mission.libelle}`,
    corps: top.length
      ? `Ma mission est terminée. Voici mes meilleures pistes :\n${top.map((t) => `• ${ligneJoueur(etat, club.id, etat.joueurs[t.joueur])}`).join('\n')}\nMes estimations sont plus précises sur les joueurs que j'ai pu observer longtemps.`
      : `Ma mission est terminée, mais je n'ai trouvé personne d'intéressant dans ce secteur.`,
  });
}

/** Salaires des recruteurs : prélevés chaque 1er du mois. */
export function scoutingMensuel(etat: EtatJeu): void {
  if (!etat.scouting) return;
  for (const [manager, sc] of Object.entries(etat.scouting)) {
    const club = clubDuManager(etat, manager);
    const cout = coutMensuel(sc);
    if (club && cout > 0) enregistrerMouvement(etat, club, 'depenses', 'recrutement', cout);
  }
}
