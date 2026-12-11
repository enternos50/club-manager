/**
 * Cycle de vie : jeunes des centres de formation, jeunes libres, retraites.
 */
import { NATIONALITE_PAYS } from '../donnees/nationalites';
import { rng } from '../rng';
import { actualite, actualiteSiHumain, retirerDeLEffectif } from '../util';
import { creerJoueurInvente, lignAleatoire, nationaliteJeune, profilJeune } from './generation';
import type { EtatJeu, Joueur } from '../types';

/** Arrivée des jeunes du centre de formation (mi-mars). */
export function promotionJeunes(etat: EtatJeu): void {
  for (const club of Object.values(etat.clubs)) {
    if (club.manager) continue; // les clubs humains ont une académie (club/academie.ts)
    const r = rng(etat.graine, 'jeunes', etat.saison, club.id);
    const n = 1 + (r.chance(0.55) ? 1 : 0) + (club.installations.formation >= 4 && r.chance(0.5) ? 1 : 0);
    const noms: string[] = [];
    for (let i = 0; i < n; i++) {
      const p = profilJeune(r, club.installations.formation, club.reputation);
      const j = creerJoueurInvente(etat, r, {
        age: p.age, ligne: lignAleatoire(r), note: p.note, plafond: p.plafond,
        nationalite: nationaliteJeune(r, club.pays), clubId: club.id, jeune: true,
      });
      etat.stats.jeunes++;
      noms.push(`${j.nom} (${j.ligne}, ${Math.round(j.note)})`);
    }
    if (club.manager) actualite(etat, 'jeunes', `Centre de formation : ${noms.join(', ')} rejoignent l'effectif professionnel.`, [club.id], club.manager);
  }
  // Quelques jeunes sans club, découverts par les recruteurs.
  const r = rng(etat.graine, 'jeunes-libres', etat.saison);
  const pays = Object.keys(NATIONALITE_PAYS);
  for (let i = 0; i < 70; i++) {
    const p = profilJeune(r, 2, 40);
    creerJoueurInvente(etat, r, { age: p.age + 1, ligne: lignAleatoire(r), note: p.note + 2, plafond: p.plafond, nationalite: nationaliteJeune(r, r.choisir(pays)), clubId: null, jeune: true });
    etat.stats.jeunes++;
  }
}

export function probaRetraite(j: Joueur): number {
  const a = j.ligne === 'G' ? j.age - 2 : j.age;
  if (j.age >= 41) return 1;
  const table: Record<number, number> = { 32: 0.02, 33: 0.07, 34: 0.15, 35: 0.3, 36: 0.48, 37: 0.7, 38: 0.88 };
  let p = a >= 39 ? 0.97 : table[a] ?? 0;
  if (j.note >= 80) p *= 0.6;
  if (!j.clubId) p = Math.min(1, p * 1.6 + (a >= 31 ? 0.1 : 0));
  return p;
}

/**
 * Retraites de fin de saison. Renvoie les joueurs retraités (objets intacts, retirés de `etat.joueurs`) :
 * certains deviennent entraîneurs (entraineurs/generation.ts).
 */
export function retraites(etat: EtatJeu): Joueur[] {
  const partis: Joueur[] = [];
  for (const j of Object.values(etat.joueurs)) {
    const r = rng(etat.graine, 'retraite', etat.saison, j.id);
    if (!r.chance(probaRetraite(j))) continue;
    if (j.clubId) {
      const club = etat.clubs[j.clubId];
      if (j.note >= 82) actualite(etat, 'retraite', `${j.nom} (${club.nom}) met fin à sa carrière à ${j.age} ans.`, [club.id]);
      else actualiteSiHumain(etat, 'retraite', `${j.nom} prend sa retraite à ${j.age} ans.`, [club.id]);
      if (j.pret) {
        const preteur = etat.clubs[j.pret.clubPreteur];
        if (preteur) preteur.effectif = preteur.effectif.filter((id) => id !== j.id);
      }
      retirerDeLEffectif(etat, j);
    }
    for (const o of etat.offres) if (o.joueur === j.id && ['attente_club', 'contre_club', 'attente_joueur', 'contre_joueur'].includes(o.statut)) o.statut = 'expiree';
    delete etat.joueurs[j.id];
    etat.stats.retraites++;
    partis.push(j);
  }
  return partis;
}
