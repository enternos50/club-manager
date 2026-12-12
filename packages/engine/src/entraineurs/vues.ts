/**
 * Vues des entraîneurs pour l'interface : fiche, classement historique, Panthéon, records, entraîneur d'un club.
 * Le potentiel (caché) n'est jamais renvoyé ; la compétence s'affiche en étoiles.
 */
import type { BilanVND, ClubId, CompId, EtatJeu, Entraineur, EntraineurId, PalierEntraineur, PeriodeEntraineur, StatutEntraineur } from '../types';
import { coachDuClub, comparerIds, entraineursTries, etoiles, palier, pctVictoires } from './carriere';
import { LIBELLE_PALIER } from './constantes';
import { nbExploits, partDuPasse, saisonsDeCarriere, scoreCarriere } from './pantheon';

export { palier, etoiles, LIBELLE_PALIER };

/** Entraîneur sans le potentiel caché. */
export type EntraineurPublic = Omit<Entraineur, 'potentiel'>;

function publique(e: Entraineur): EntraineurPublic {
  const { potentiel, ...reste } = e;
  void potentiel;
  return reste;
}

export interface LigneClubEntraineur {
  club: ClubId;
  saisonDebut: number;
  saisonFin: number | null;
  debut: number;
  fin: number | null;
  bilan: BilanVND;
  pctV: number;
  titres: number;
  motifFin?: PeriodeEntraineur['motifFin'];
}

export interface FicheEntraineur {
  entraineur: EntraineurPublic;
  palier: PalierEntraineur;
  libellePalier: string;
  /** compétence en étoiles (1-5), null pour un humain */
  etoiles: number | null;
  score: number;
  /** part du score venant de la carrière d'avant 2025 (0 si elle n'est pas comptée) */
  scorePasse: number;
  pctV: number;
  exploits: number;
  /** saisons de carrière dans la partie */
  saisons: number;
  /** une ligne par période (la plus récente en premier) */
  clubs: LigneClubEntraineur[];
  /** saison par saison : club dirigé et classement final (null si saison en cours ou club invité) */
  parSaison: {
    saison: number; club: ClubId; comp: CompId | null; rang: number | null;
    /** changement de club pendant cette saison : « depart » (premier club), « arrivee » (club suivant) */
    partielle?: 'depart' | 'arrivee';
  }[];
  /** titres groupés par compétition */
  palmares: { comp: CompId; nom: string; saisons: number[] }[];
}

export function ficheEntraineur(etat: EtatJeu, id: EntraineurId): FicheEntraineur | null {
  const e = etat.entraineurs?.[id];
  if (!e) return null;
  const parSaison: FicheEntraineur['parSaison'] = [];
  for (const p of e.periodes) {
    const club = etat.clubs[p.club];
    for (let s = p.saisonDebut; s <= (p.saisonFin ?? etat.saison); s++) {
      const h = club?.historique.filter((x) => x.saison === s) ?? [];
      const ligne = h[h.length - 1];
      const prec = parSaison[parSaison.length - 1];
      const partage = prec?.saison === s;
      if (partage) prec.partielle = prec.partielle === 'arrivee' ? 'arrivee' : 'depart';
      parSaison.push({ saison: s, club: p.club, comp: ligne?.comp ?? null, rang: ligne?.rang ?? null, ...(partage ? { partielle: 'arrivee' as const } : {}) });
    }
  }
  // la plus récente en premier ; dans une même saison, le dernier club en premier
  parSaison.reverse();
  const palmares = new Map<CompId, { comp: CompId; nom: string; saisons: number[] }>();
  for (const t of e.titres) {
    if (!palmares.has(t.comp)) palmares.set(t.comp, { comp: t.comp, nom: t.nom, saisons: [] });
    palmares.get(t.comp)!.saisons.push(t.saison);
  }
  return {
    entraineur: publique(e),
    palier: palier(e),
    libellePalier: LIBELLE_PALIER[palier(e)],
    etoiles: etoiles(e),
    score: scoreCarriere(e),
    scorePasse: Math.round(partDuPasse(e) * 10) / 10,
    pctV: pctVictoires(e.carriere),
    exploits: nbExploits(e),
    saisons: saisonsDeCarriere(etat, e),
    clubs: [...e.periodes].reverse().map((p) => ({
      club: p.club, saisonDebut: p.saisonDebut, saisonFin: p.saisonFin, debut: p.debut, fin: p.fin, bilan: p.bilan,
      pctV: pctVictoires(p.bilan), titres: p.titres, motifFin: p.motifFin,
    })),
    parSaison,
    palmares: [...palmares.values()].sort((a, b) => b.saisons.length - a.saisons.length),
  };
}

export interface LigneClassementEntraineur {
  rang: number;
  id: EntraineurId;
  nom: string;
  nomComplet: string;
  nationalite: string;
  palier: PalierEntraineur;
  statut: StatutEntraineur;
  club: ClubId | null;
  /** manager humain */
  humain: boolean;
  matchs: number;
  pctV: number;
  titres: number;
  distinctions: number;
  score: number;
  /** le score inclut une part de la carrière d'avant 2025 */
  passe: boolean;
  pantheon: boolean;
}

/** Classement historique : tous les entraîneurs ayant dirigé au moins un match, par score de carrière. */
export function classementHistorique(etat: EtatJeu, opts: { actifs?: boolean; limite?: number } = {}): LigneClassementEntraineur[] {
  const limite = opts.limite ?? 50;
  return entraineursTries(etat)
    .filter((e) => e.carriere.j > 0 && (!opts.actifs || e.statut !== 'retraite'))
    .map((e) => ({ e, score: scoreCarriere(e) }))
    .sort((a, b) => b.score - a.score || b.e.carriere.j - a.e.carriere.j || comparerIds(a.e.id, b.e.id))
    .slice(0, limite)
    .map(({ e, score }, i) => ({
      rang: i + 1, id: e.id, nom: e.nom, nomComplet: e.nomComplet, nationalite: e.nationalite, palier: palier(e), statut: e.statut,
      club: e.club, humain: !!e.manager, matchs: e.carriere.j, pctV: pctVictoires(e.carriere), titres: e.titres.length,
      distinctions: e.distinctions.length, score, passe: partDuPasse(e) > 0, pantheon: !!e.pantheon,
    }));
}

export interface MembrePantheon {
  id: EntraineurId;
  nomComplet: string;
  nationalite: string;
  /** saison d'entrée */
  saison: number;
  score: number;
  titres: number;
  exploits: number;
  matchs: number;
  pctV: number;
  statut: StatutEntraineur;
  humain: boolean;
  /** le score inclut une part de la carrière d'avant 2025 */
  passe: boolean;
}

/** Membres du Panthéon, dans l'ordre d'intronisation. */
export function pantheon(etat: EtatJeu): MembrePantheon[] {
  return (etat.pantheon ?? []).map((id) => etat.entraineurs?.[id]).filter((e): e is Entraineur => !!e).map((e) => ({
    id: e.id, nomComplet: e.nomComplet, nationalite: e.nationalite, saison: e.pantheon?.saison ?? 0, score: e.pantheon?.score ?? scoreCarriere(e),
    titres: e.titres.length, exploits: nbExploits(e), matchs: e.carriere.j, pctV: pctVictoires(e.carriere), statut: e.statut, humain: !!e.manager,
    passe: partDuPasse(e) > 0,
  }));
}

export interface RecordEntraineur { entraineur: EntraineurId; nomComplet: string; valeur: number; detail?: string }

export interface RecordsGlobauxEntraineurs {
  plusDeMatchs: RecordEntraineur | null;
  plusDeTitres: RecordEntraineur | null;
  /** au moins 200 matchs ; valeur en % */
  meilleurPctV: RecordEntraineur | null;
  plusLongueSerie: RecordEntraineur | null;
  plusLargeVictoire: (RecordEntraineur & { score: [number, number]; adversaire: ClubId; saison: number }) | null;
  /** âge au titre (humains exclus : âge inconnu) */
  plusJeuneChampion: (RecordEntraineur & { comp: CompId; saison: number; club: ClubId }) | null;
}

/** Records globaux, calculés à la demande. */
export function recordsEntraineurs(etat: EtatJeu): RecordsGlobauxEntraineurs {
  const tous = entraineursTries(etat);
  const max = (f: (e: Entraineur) => number, filtre: (e: Entraineur) => boolean = () => true) => {
    let best: Entraineur | null = null, v = 0;
    for (const e of tous) if (filtre(e) && f(e) > v) { best = e; v = f(e); }
    return best ? { entraineur: best.id, nomComplet: best.nomComplet, valeur: v } : null;
  };
  let large: RecordsGlobauxEntraineurs['plusLargeVictoire'] = null;
  for (const e of tous) {
    const r = e.records.plusLargeVictoire;
    if (r && (!large || r.ecart > large.valeur)) large = { entraineur: e.id, nomComplet: e.nomComplet, valeur: r.ecart, score: r.score, adversaire: r.adversaire, saison: r.saison };
  }
  let jeune: RecordsGlobauxEntraineurs['plusJeuneChampion'] = null;
  for (const e of tous) {
    if (e.manager) continue;
    for (const t of e.titres) {
      if (t.comp !== 'L1' && t.comp !== 'PL' && t.comp !== 'LIGA' && t.comp !== 'SA' && t.comp !== 'BL') continue;
      if (!jeune || t.age < jeune.valeur) jeune = { entraineur: e.id, nomComplet: e.nomComplet, valeur: t.age, comp: t.comp, saison: t.saison, club: t.club };
    }
  }
  const pct = max((e) => Math.round(pctVictoires(e.carriere) * 1000) / 10, (e) => e.carriere.j >= 200);
  return {
    plusDeMatchs: max((e) => e.carriere.j),
    plusDeTitres: max((e) => e.titres.length),
    meilleurPctV: pct,
    plusLongueSerie: max((e) => e.records.serieSansDefaite),
    plusLargeVictoire: large,
    plusJeuneChampion: jeune,
  };
}

/** Entraîneur qui dirige le club : coach de l'ordinateur, fiche du manager humain, ou null si le poste est vacant. */
export function entraineurDuClub(etat: EtatJeu, clubId: ClubId): EntraineurPublic | null {
  const e = coachDuClub(etat, clubId);
  return e ? publique(e) : null;
}

/** Le club n'a pas d'entraîneur (club de l'ordinateur au poste vacant) : jour depuis lequel il est vacant. */
export function posteVacant(etat: EtatJeu, clubId: ClubId): { depuis: number | null } | null {
  const c = etat.clubs[clubId];
  if (!c || c.manager || !etat.entraineurs || c.entraineur) return null;
  return { depuis: c.vacantDepuis ?? null };
}

/** Anciens entraîneurs du club (périodes terminées), du plus récent au plus ancien. */
export function anciensEntraineurs(etat: EtatJeu, clubId: ClubId, limite = 5): { entraineur: EntraineurId; nomComplet: string; periode: PeriodeEntraineur }[] {
  const res: { entraineur: EntraineurId; nomComplet: string; periode: PeriodeEntraineur }[] = [];
  for (const e of entraineursTries(etat)) for (const p of e.periodes) if (p.club === clubId && p.fin !== null) res.push({ entraineur: e.id, nomComplet: e.nomComplet, periode: p });
  return res.sort((a, b) => b.periode.fin! - a.periode.fin! || comparerIds(a.entraineur, b.entraineur)).slice(0, limite);
}
