/**
 * Archives de saison : une photo de chaque saison terminée, gardée dans la sauvegarde, pour la cérémonie de fin
 * de saison et l'historique. Créée à la fin du championnat (avant les retraites), complétée au 1er juillet
 * (arrivées, départs, finances), juste avant que la saison suivante n'efface matchs et compétitions.
 *
 * Lecture seule : rien ici ne tire au hasard ni ne modifie la partie, la simulation reste identique.
 */
import { CHAMPIONNATS } from './competitions/creation';
import { rangDans } from './competitions/competition';
import { classementsJoueurs } from './stats';
import { calculerBallonDor } from './ballon-dor';
import { FORMATIONS } from './reglages';
import type {
  ArchiveSaison, ClassementArchive, ClubArchive, ClubId, Competition, CoupeArchive, EtatJeu, Formation, JoueurId, Ligne, ManagerId,
  MouvementArchive, RecompensesClubArchive, RecompensesCompArchive, StatJoueurArchive, StatsCompArchive, SuiviSaison,
} from './types';

/** Nombre de joueurs retenus par classement (buteurs, passeurs, notes) d'une compétition. */
const TOP = 10;

// ───────────────────────── Suivi des clubs humains ─────────────────────────

function photo(etat: EtatJeu, clubId: ClubId, partiel: boolean): SuiviSaison {
  const club = etat.clubs[clubId];
  const effectif = club.effectif.map((id) => etat.joueurs[id]).filter(Boolean).map((j) => ({
    id: j.id, nom: j.nom, age: j.age, ligne: j.ligne, note: j.note, valeur: j.valeur,
    ...(j.pret && j.pret.clubPreteur !== clubId ? { pretDe: j.pret.clubPreteur } : {}),
  }));
  return { saison: etat.saison, jour: etat.jour, solde: club.finances.solde, effectif, ...(partiel ? { partiel: true } : {}) };
}

/**
 * Photo de début de saison des clubs humains qui n'en ont pas pour la saison en cours.
 * `partiel` : prise en cours de saison (ancienne partie, club repris en route).
 */
export function suivreClubsHumains(etat: EtatJeu, partiel: boolean): void {
  etat.suivis ??= {};
  for (const club of Object.values(etat.clubs)) {
    if (!club.manager) continue;
    if (etat.suivis[club.id]?.saison === etat.saison) continue;
    etat.suivis[club.id] = photo(etat, club.id, partiel);
  }
  // les clubs qui ne sont plus gérés par un humain n'ont plus besoin de suivi
  for (const id of Object.keys(etat.suivis)) if (!etat.clubs[id]?.manager && etat.suivis[id].saison !== etat.saison) delete etat.suivis[id];
}

// ───────────────────────── Création (fin du championnat) ─────────────────────────

function classementArchive(c: Competition): ClassementArchive {
  return {
    comp: c.id, nom: c.nom, type: c.type, pays: c.pays, division: c.division,
    lignes: c.classement.map(({ club, j, g, n, p, bp, bc, pts }) => ({ club, j, g, n, p, bp, bc, pts })),
    zones: c.zones.map((z) => ({ ...z })),
  };
}

function coupeArchive(etat: EtatJeu, c: Competition): CoupeArchive {
  const finale = c.tours.find((t) => t.final)?.confrontations[0];
  const finaliste = c.termine && finale && c.vainqueur ? (finale.a === c.vainqueur ? finale.b : finale.a) : null;
  return {
    comp: c.id, nom: c.nom, type: c.type, pays: c.pays, vainqueur: c.vainqueur, finaliste,
    tours: c.tours.filter((t) => t.confrontations.length).map((t) => ({
      nom: t.nom,
      confrontations: t.confrontations.map((x) => ({
        a: x.a, b: x.b, vainqueur: x.vainqueur,
        matchs: x.matchs.map((id) => etat.matchs[id]).filter(Boolean).map((m) => ({
          dom: m.dom, ext: m.ext, score: m.score ? [m.score[0], m.score[1]] : null, tab: m.tab ? [m.tab[0], m.tab[1]] : null, prolongation: !!m.prolongation,
        })),
      })),
    })),
  };
}

/** Statistiques de tous les joueurs ayant joué pour un club (matchs officiels de la saison). */
function joueursDuClubSaison(etat: EtatJeu, clubId: ClubId): StatJoueurArchive[] {
  const cumul = new Map<JoueurId, StatJoueurArchive & { somme: number }>();
  for (const m of Object.values(etat.matchs)) {
    if (!m.joue || (m.dom !== clubId && m.ext !== clubId)) continue;
    const cote = m.dom === clubId ? 'dom' : 'ext';
    for (const id of m.compos?.[cote] ?? []) {
      let s = cumul.get(id);
      if (!s) cumul.set(id, (s = { joueur: id, club: clubId, matchs: 0, buts: 0, passes: 0, note: 0, somme: 0 }));
      s.matchs += 1;
      s.somme += m.notes?.[id] ?? 0;
    }
    for (const ev of m.evenements) {
      if (ev.type !== 'but' || ev.club !== clubId) continue;
      const b = ev.joueur ? cumul.get(ev.joueur) : undefined;
      const p = ev.passeur ? cumul.get(ev.passeur) : undefined;
      if (b) b.buts += 1;
      if (p) p.passes += 1;
    }
  }
  return [...cumul.values()]
    .map(({ somme, ...s }) => ({ ...s, note: Math.round((somme / s.matchs) * 100) / 100 }))
    .sort((a, b) => b.matchs - a.matchs || b.buts - a.buts || a.joueur.localeCompare(b.joueur));
}

// ───────────────────────── Récompenses ─────────────────────────

const arrondi2 = (x: number) => Math.round(x * 100) / 100;

/** Minimum de matchs pour les récompenses à la note : la moitié des matchs du joueur le plus utilisé. */
function minimumMatchs(liste: StatJoueurArchive[]): number {
  return Math.max(1, Math.ceil(liste.reduce((max, s) => Math.max(max, s.matchs), 0) / 2));
}

/** Le meilleur à la note moyenne (à égalité : plus de matchs, puis ordre des identifiants). */
function meilleurNote(liste: StatJoueurArchive[]): StatJoueurArchive | null {
  return [...liste].sort((a, b) => b.note - a.note || b.matchs - a.matchs || a.joueur.localeCompare(b.joueur))[0] ?? null;
}

/** Onze type : la formation du jeu qui réunit la meilleure somme de notes (à égalité, la première de la liste). */
function onzeType(etat: EtatJeu, qualifies: StatJoueurArchive[]): RecompensesCompArchive['onze'] {
  const parLigne: Record<Ligne, StatJoueurArchive[]> = { G: [], D: [], M: [], A: [] };
  for (const s of qualifies) {
    const j = etat.joueurs[s.joueur];
    if (j) parLigne[j.ligne].push(s);
  }
  for (const l of Object.values(parLigne)) l.sort((a, b) => b.note - a.note || b.matchs - a.matchs || a.joueur.localeCompare(b.joueur));
  let meilleur: RecompensesCompArchive['onze'] = null;
  let somme = -1;
  for (const [formation, f] of Object.entries(FORMATIONS) as [Formation, (typeof FORMATIONS)[Formation]][]) {
    const besoin: Record<Ligne, number> = { G: 1, D: f.D, M: f.M, A: f.A };
    if ((Object.keys(besoin) as Ligne[]).some((l) => parLigne[l].length < besoin[l])) continue;
    const joueurs = (['G', 'D', 'M', 'A'] as Ligne[]).flatMap((l) => parLigne[l].slice(0, besoin[l]).map((s) => ({ ...s, ligne: l })));
    const total = joueurs.reduce((t, s) => t + s.note, 0);
    if (total > somme + 1e-9) { somme = total; meilleur = { formation, joueurs }; }
  }
  return meilleur;
}

function recompensesChampionnat(etat: EtatJeu, c: Competition): RecompensesCompArchive {
  const cl = classementsJoueurs(etat, { comp: c.id }, Infinity);
  const conv = (s: { joueur: string; club: string; matchs: number; buts: number; passes: number; note: number }): StatJoueurArchive =>
    ({ joueur: s.joueur, club: s.club, matchs: s.matchs, buts: s.buts, passes: s.passes, note: arrondi2(s.note) });
  // la liste « notes » contient tous les joueurs ayant au moins min(10, moitié du max) matchs : on resserre à la moitié du max
  const notes = cl.notes.map(conv);
  const matchsMin = minimumMatchs(notes);
  const qualifies = notes.filter((s) => s.matchs >= matchsMin);
  const ligne = (s: StatJoueurArchive) => etat.joueurs[s.joueur]?.ligne;
  return {
    comp: c.id, matchsMin,
    meilleurJoueur: meilleurNote(qualifies),
    meilleurJeune: meilleurNote(qualifies.filter((s) => (etat.joueurs[s.joueur]?.age ?? 99) <= 21)),
    meilleurButeur: cl.buteurs[0] ? conv(cl.buteurs[0]) : null,
    meilleurPasseur: cl.passeurs[0] ? conv(cl.passeurs[0]) : null,
    meilleurGardien: meilleurNote(qualifies.filter((s) => ligne(s) === 'G')),
    onze: CHAMPIONNATS[c.id]?.division === 1 ? onzeType(etat, qualifies) : null,
  };
}

function recompensesClub(joueurs: StatJoueurArchive[], jeunes: ClubArchive['jeunes'], debut: Set<JoueurId> | null): RecompensesClubArchive {
  const min = minimumMatchs(joueurs);
  const qualifies = joueurs.filter((s) => s.matchs >= min);
  const rev = [...jeunes].filter((x) => x.fin > x.debut)
    .sort((a, b) => (b.fin - b.debut) - (a.fin - a.debut) || b.fin - a.fin || a.joueur.localeCompare(b.joueur))[0];
  return {
    joueurSaison: meilleurNote(qualifies),
    revelation: rev ? { joueur: rev.joueur, debut: rev.debut, fin: rev.fin } : null,
    recrue: debut ? meilleurNote(qualifies.filter((s) => !debut.has(s.joueur))) : null,
  };
}

function niveauEffectif(notes: number[], valeurs: number[]): { note: number; valeur: number } {
  const meilleures = [...notes].sort((a, b) => b - a).slice(0, 16);
  const note = meilleures.length ? meilleures.reduce((s, x) => s + x, 0) / meilleures.length : 0;
  return { note: Math.round(note * 10) / 10, valeur: valeurs.reduce((s, x) => s + x, 0) };
}

function clubArchive(etat: EtatJeu, managerId: ManagerId, clubId: ClubId, montent: ClubId[], descendent: ClubId[]): ClubArchive {
  const club = etat.clubs[clubId];
  const man = etat.managers[managerId];
  const h = man.historique.find((x) => x.saison === etat.saison && x.club === clubId);
  const ligneClub = club.historique.filter((x) => x.saison === etat.saison && CHAMPIONNATS[x.comp]).at(-1);
  const comp = h?.comp ?? ligneClub?.comp ?? null;
  const c = comp ? etat.competitions[comp] : null;

  const matchs = { joues: 0, v: 0, n: 0, d: 0, bp: 0, bc: 0 };
  for (const m of Object.values(etat.matchs)) {
    if (!m.joue || !m.score || (m.dom !== clubId && m.ext !== clubId)) continue;
    const [a, b] = m.dom === clubId ? m.score : [m.score[1], m.score[0]];
    matchs.joues++; matchs.bp += a; matchs.bc += b;
    let r = a > b ? 1 : a < b ? -1 : 0;
    if (r === 0 && m.tab) r = (m.dom === clubId ? m.tab[0] > m.tab[1] : m.tab[1] > m.tab[0]) ? 1 : -1;
    if (r > 0) matchs.v++; else if (r < 0) matchs.d++; else matchs.n++;
  }

  const parcours: ClubArchive['parcours'] = [];
  for (const x of Object.values(etat.competitions)) {
    if (!x.clubs.includes(clubId)) continue;
    const dernier = [...x.tours].reverse().find((t) => t.confrontations.some((k) => k.a === clubId || k.b === clubId));
    const finale = x.tours.find((t) => t.final)?.confrontations[0];
    parcours.push({
      comp: x.id, nom: x.nom, type: x.type,
      rang: x.classement.length ? rangDans(x, clubId) || null : null,
      tour: dernier?.nom ?? null,
      vainqueur: x.vainqueur === clubId,
      finaliste: !!(x.termine && finale && x.vainqueur !== clubId && (finale.a === clubId || finale.b === clubId)),
    });
  }

  const suivi = etat.suivis?.[clubId];
  const complet = !!suivi && suivi.saison === etat.saison && !suivi.partiel;
  const presents = club.effectif.map((id) => etat.joueurs[id]).filter(Boolean);
  const jeunes = complet
    ? suivi!.effectif.filter((d) => d.age <= 21).flatMap((d) => {
      const j = etat.joueurs[d.id];
      return j && j.clubId === clubId ? [{ joueur: d.id, nom: d.nom, age: d.age, ligne: d.ligne, debut: Math.round(d.note * 10) / 10, fin: Math.round(j.note * 10) / 10 }] : [];
    })
    : [];

  const joueurs = joueursDuClubSaison(etat, clubId);
  return {
    club: clubId, nom: club.nom, court: club.court, couleurs: [club.couleurs[0], club.couleurs[1]], logo: club.cree?.logo ?? null,
    manager: managerId, licencie: man.club !== clubId,
    comp, rang: h?.rang ?? ligneClub?.rang ?? null, nbClubs: c?.classement.length ?? 0,
    mouvement: montent.includes(clubId) ? 'montee' : descendent.includes(clubId) ? 'descente' : null,
    prochaineLigue: club.ligue,
    europe: (['LDC', 'LE', 'LC'] as const).find((k) => etat.qualifiesEurope[k]?.includes(clubId)) ?? null,
    objectif: h?.objectif ?? null, atteint: h ? h.atteint : null,
    matchs, parcours,
    joueurs,
    effectif: {
      debut: complet ? niveauEffectif(suivi!.effectif.map((d) => d.note), suivi!.effectif.map((d) => d.valeur)) : null,
      fin: niveauEffectif(presents.map((j) => j.note), presents.map((j) => j.valeur)),
    },
    jeunes,
    arrivees: null, departs: null, finances: null,
    recompenses: recompensesClub(joueurs, jeunes, complet ? new Set(suivi!.effectif.map((d) => d.id)) : null),
    complet,
  };
}

/**
 * Crée l'archive de la saison qui s'achève. À appeler à la fin du championnat, après le bilan de la direction,
 * les qualifications européennes, les montées et descentes, et AVANT les retraites.
 * `humains` : les clubs humains au moment du bilan (un manager licencié garde la saison de son ancien club).
 */
export function creerArchive(etat: EtatJeu, humains: { manager: ManagerId; club: ClubId }[], montent: ClubId[], descendent: ClubId[]): void {
  etat.archives ??= [];
  if (etat.archives.some((a) => a.saison === etat.saison)) return;
  const comps = Object.values(etat.competitions).filter((c) => c.saison === etat.saison || c.type === 'barrage');
  const championnats = comps.filter((c) => CHAMPIONNATS[c.id]).map(classementArchive);
  const phasesLigue = comps.filter((c) => c.type === 'europe' && c.classement.length).map(classementArchive);
  const coupes = comps.filter((c) => c.type !== 'championnat').map((c) => coupeArchive(etat, c));

  const stats: StatsCompArchive[] = comps.filter((c) => c.type === 'championnat' || c.type === 'europe').map((c) => {
    const cl = classementsJoueurs(etat, { comp: c.id }, TOP);
    const conv = (s: { joueur: string; club: string; matchs: number; buts: number; passes: number; note: number }): StatJoueurArchive =>
      ({ joueur: s.joueur, club: s.club, matchs: s.matchs, buts: s.buts, passes: s.passes, note: Math.round(s.note * 100) / 100 });
    return { comp: c.id, buteurs: cl.buteurs.map(conv), passeurs: cl.passeurs.map(conv), notes: cl.notes.map(conv) };
  });

  const clubsHumains: ArchiveSaison['humains'] = {};
  for (const { manager, club } of humains) if (etat.clubs[club] && etat.managers[manager]) clubsHumains[club] = clubArchive(etat, manager, club, montent, descendent);

  const recompenses = comps.filter((c) => CHAMPIONNATS[c.id]).map((c) => recompensesChampionnat(etat, c));
  const archive: ArchiveSaison = {
    version: 1, saison: etat.saison, jour: etat.jour, close: false,
    championnats, phasesLigue, coupes, stats, recompenses,
    qualifiesEurope: { LDC: [...etat.qualifiesEurope.LDC], LE: [...etat.qualifiesEurope.LE], LC: [...etat.qualifiesEurope.LC] },
    montees: [...montent], descentes: [...descendent],
    joueurs: {}, clubs: {}, humains: clubsHumains,
  };
  const cites = new Set<JoueurId>();
  for (const r of recompenses) {
    for (const x of [r.meilleurJoueur, r.meilleurJeune, r.meilleurButeur, r.meilleurPasseur, r.meilleurGardien, ...(r.onze?.joueurs ?? [])]) if (x) cites.add(x.joueur);
  }
  for (const s of stats) for (const l of [s.buteurs, s.passeurs, s.notes]) for (const x of l) cites.add(x.joueur);
  for (const h of Object.values(clubsHumains)) {
    for (const x of h.joueurs) cites.add(x.joueur);
    for (const id of etat.clubs[h.club].effectif) cites.add(id);
  }
  for (const id of cites) {
    const j = etat.joueurs[id];
    if (j) archive.joueurs[id] = { nom: j.nom, club: j.clubId, ligne: j.ligne, age: j.age, note: Math.round(j.note * 10) / 10 };
  }
  for (const c of Object.values(etat.clubs)) archive.clubs[c.id] = { nom: c.nom, court: c.court, couleurs: [c.couleurs[0], c.couleurs[1]] };
  archive.ballonDor = calculerBallonDor(etat);
  for (const n of archive.ballonDor.nomines) {
    const j = etat.joueurs[n.joueur];
    if (j) archive.joueurs[n.joueur] ??= { nom: j.nom, club: j.clubId, ligne: j.ligne, age: j.age, note: Math.round(j.note * 10) / 10 };
  }
  etat.archives.push(archive);
}

// ───────────────────────── Clôture (1er juillet) ─────────────────────────

type MercatoClub = Pick<ClubArchive, 'arrivees' | 'departs' | 'finances'>;

/** Arrivées, départs et finances d'un club humain depuis la photo de début de saison (lecture seule). */
function mercatoClub(etat: EtatJeu, h: ClubArchive, saisonArchivee: number): MercatoClub | null {
  const club = etat.clubs[h.club];
  if (!club) return null;
  const conclues = etat.offres.filter((o) => o.statut === 'conclue');
  const s = club.finances.saison;
  const suivi = etat.suivis?.[h.club];
  const valide = !!suivi && suivi.saison === saisonArchivee;
  const finances = { soldeDebut: valide && !suivi!.partiel ? suivi!.solde : null, soldeFin: club.finances.solde, recettes: { ...s.recettes }, depenses: { ...s.depenses } };
  if (!valide) return { arrivees: null, departs: null, finances };
  const debut = new Map(suivi!.effectif.map((d) => [d.id, d]));
  const fin = new Set(club.effectif);
  const arrivees: MouvementArchive[] = [];
  for (const id of club.effectif) {
    if (debut.has(id)) continue;
    const j = etat.joueurs[id];
    if (!j) continue;
    const o = conclues.filter((x) => x.joueur === id && x.acheteur === h.club).at(-1);
    const retour = conclues.some((x) => x.joueur === id && x.vendeur === h.club && x.type === 'pret');
    arrivees.push(o
      ? { joueur: id, nom: j.nom, autre: o.vendeur, type: o.type, montant: o.montant }
      : { joueur: id, nom: j.nom, autre: null, type: retour ? 'retour-pret' : j.jeune ? 'formation' : 'autre', montant: 0 });
  }
  const departs: MouvementArchive[] = [];
  for (const d of suivi!.effectif) {
    if (fin.has(d.id)) continue;
    const j = etat.joueurs[d.id];
    const o = conclues.filter((x) => x.joueur === d.id && x.vendeur === h.club).at(-1);
    let m: MouvementArchive;
    if (!j) m = { joueur: d.id, nom: d.nom, autre: null, type: 'retraite', montant: 0 };
    else if (o) m = { joueur: d.id, nom: d.nom, autre: o.acheteur, type: o.type, montant: o.montant };
    else if (d.pretDe) m = { joueur: d.id, nom: d.nom, autre: d.pretDe, type: 'fin-pret', montant: 0 };
    else if (!j.clubId && j.libreDepuis === etat.jour) m = { joueur: d.id, nom: d.nom, autre: null, type: 'fin-contrat', montant: 0 };
    else m = { joueur: d.id, nom: d.nom, autre: j.clubId, type: 'autre', montant: 0 };
    departs.push(m);
  }
  return { arrivees, departs, finances };
}

/**
 * Complète l'archive de la saison précédente : arrivées, départs (fins de contrat et de prêt comprises) et finances.
 * À appeler au 1er juillet, après la fin des prêts et des contrats, AVANT la remise à zéro des finances et des offres.
 */
export function cloreArchive(etat: EtatJeu, saisonArchivee: number): void {
  const archive = etat.archives?.find((a) => a.saison === saisonArchivee);
  if (!archive || archive.close) return;
  for (const h of Object.values(archive.humains)) {
    const r = mercatoClub(etat, h, saisonArchivee);
    if (!r) continue;
    h.finances = r.finances;
    if (!r.arrivees || !r.departs) continue;
    h.arrivees = r.arrivees;
    h.departs = r.departs;
    const debut = new Map(etat.suivis![h.club].effectif.map((d) => [d.id, d]));
    for (const x of [...r.arrivees, ...r.departs]) {
      const j = etat.joueurs[x.joueur];
      if (!archive.joueurs[x.joueur]) {
        const d = debut.get(x.joueur);
        archive.joueurs[x.joueur] = j
          ? { nom: j.nom, club: j.clubId, ligne: j.ligne, age: j.age, note: Math.round(j.note * 10) / 10 }
          : { nom: x.nom, club: null, ligne: d!.ligne, age: d!.age, note: Math.round(d!.note * 10) / 10 };
      }
    }
  }
  archive.close = true;
}

/**
 * Mercato et finances d'un club humain pour la cérémonie : ceux de l'archive une fois close, sinon ceux du moment
 * (avant le 1er juillet, provisoires). Lecture seule.
 */
export function mercatoDeLaSaison(etat: EtatJeu, archive: ArchiveSaison, club: ClubId): MercatoClub & { provisoire: boolean } {
  const h = archive.humains[club];
  if (!h) return { arrivees: null, departs: null, finances: null, provisoire: false };
  if (archive.close) return { arrivees: h.arrivees, departs: h.departs, finances: h.finances, provisoire: false };
  const r = mercatoClub(etat, h, archive.saison);
  return { arrivees: r?.arrivees ?? null, departs: r?.departs ?? null, finances: r?.finances ?? null, provisoire: true };
}

/** Archive d'une saison (ou null si elle n'a pas été archivée). */
export function archiveDe(etat: EtatJeu, saison: number): ArchiveSaison | null {
  return etat.archives?.find((a) => a.saison === saison) ?? null;
}

/** Archive de la saison qui vient de finir, si le manager n'a pas fini sa cérémonie (sinon null). */
export function ceremonieAVoir(etat: EtatJeu, managerId: ManagerId): ArchiveSaison | null {
  const a = etat.archives?.at(-1);
  if (!a || a.saison !== etat.saison || a.ceremonie?.[managerId]?.finie) return null;
  return Object.values(a.humains).some((h) => h.manager === managerId) ? a : null;
}

/**
 * Enregistre la page atteinte par un manager (`finie` une fois la dernière page vue), dans la cérémonie de fin de
 * saison ou dans la soirée du Ballon d'Or.
 */
export function avancerCeremonie(etat: EtatJeu, managerId: ManagerId, saison: number, page: number, finie: boolean, soiree?: 'ballon'): boolean {
  const a = etat.archives?.find((x) => x.saison === saison);
  if (!a || !Number.isInteger(page) || page < 0) return false;
  const vu = soiree === 'ballon' ? (a.ballonDorVu ??= {}) : (a.ceremonie ??= {});
  vu[managerId] = { page, finie: finie || !!vu[managerId]?.finie };
  return true;
}
