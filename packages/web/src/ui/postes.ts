/** Textes sur les joueurs hors de leur poste (avant-match et tactique). */
import { aisance, disponible, joueursDuClub, LIBELLE_POSTE_COMPO, type EtatJeu, type PlaceOnze } from '@club-manager/engine';

export function horsPoste(p: PlaceOnze): boolean {
  // hors de son poste, ou à un poste secondaire qui lui coûte des points
  return p.aisance === 'ligne' || p.aisance === 'hors' || p.cout >= 0.5;
}

/** « en défenseur central : −5 pts en match » */
export function coutPlace(p: PlaceOnze): string {
  const cout = p.cout >= 0.05 ? `−${p.cout.toFixed(1).replace('.', ',')} pts en match` : p.aisance === 'ligne' ? 'même ligne, note inchangée' : 'note inchangée';
  return `en ${LIBELLE_POSTE_COMPO[p.poste]} : ${cout}`;
}

/** Pourquoi la place n'est pas tenue par un joueur du poste. */
export function raisonHorsPoste(etat: EtatJeu, clubId: string, p: PlaceOnze, onze: string[]): string {
  const libelle = LIBELLE_POSTE_COMPO[p.poste];
  const duPoste = joueursDuClub(etat, clubId).filter((j) => ['naturel', 'secondaire'].includes(aisance(j, p.poste)));
  if (!duPoste.length) return `aucun ${libelle} dans l'effectif`;
  const libre = duPoste.find((j) => disponible(j, etat.jour) && !onze.includes(j.id));
  if (libre) return `${libre.nom} est disponible hors du onze`;
  const absents = duPoste.filter((j) => !disponible(j, etat.jour));
  if (absents.length) return `${absents.map((j) => `${j.nom} ${j.suspension ? 'suspendu' : 'blessé'}`).join(', ')}`;
  return `les joueurs capables de jouer ${libelle} sont déjà alignés ailleurs`;
}
