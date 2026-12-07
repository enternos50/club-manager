/** Carte de joueur façon carte à collectionner : buste, note, poste, attributs. */
import { attributsCarte, type EtatJeu, type Joueur } from '@club-manager/engine';
import { Buste } from './buste';
import { Barre, Ecusson, poste } from './commun';
import { iconesStatut } from './table-joueurs';

/** Rareté de la carte selon la note. */
export function rarete(note: number): 'legende' | 'or' | 'argent' | 'bronze' {
  return note >= 84 ? 'legende' : note >= 75 ? 'or' : note >= 65 ? 'argent' : 'bronze';
}

/** Couleurs de maillot du joueur (club actuel, sinon gris pour un joueur libre). */
export function couleursMaillot(etat: EtatJeu, j: Joueur): [string, string] {
  const c = j.clubId ? etat.clubs[j.clubId] : null;
  return c ? [c.couleurs[0], c.couleurs[1]] : ['#6b7280', '#d1d5db'];
}

export function CarteJoueur({ etat, j, monClub, onClick, energie = false, grande = false }: {
  etat: EtatJeu; j: Joueur; monClub: string | null; onClick?: () => void; energie?: boolean; grande?: boolean;
}) {
  const r = rarete(j.note);
  const club = j.clubId ? etat.clubs[j.clubId] : null;
  const attrs = attributsCarte(j);
  return (
    <div class={`carte-joueur ${r} ${grande ? 'grande' : ''} ${onClick ? 'cliquable' : ''}`} onClick={onClick}>
      <div class="cj-haut">
        <div class="cj-note"><strong>{Math.round(j.note)}</strong><span>{poste(j)}</span></div>
        <div class="cj-club">{club ? <Ecusson club={club} taille={grande ? 26 : 18} /> : <small>Libre</small>}</div>
      </div>
      <div class="cj-buste"><Buste joueur={j} couleurs={couleursMaillot(etat, j)} taille={grande ? 130 : 96} /></div>
      <div class="cj-nom">{j.nom}</div>
      <div class="cj-attrs">
        {attrs.valeurs.map(([c, v]) => <span key={c}><b>{v}</b> {c}</span>)}
      </div>
      <div class="cj-pied">
        <span class="cj-age">{j.age} ans</span>
        <span class="cj-icones">{iconesStatut(etat, j, monClub)}</span>
      </div>
      {energie && <Barre valeur={j.energie} />}
    </div>
  );
}

