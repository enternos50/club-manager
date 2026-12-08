import { useState } from 'preact/hooks';
import {
  compoAuto, disponible, forceEquipe, joueursDuClub, lignesDesTitulaires, meilleureFormation, noteEffective,
  type Entrainement, type EtatJeu, type Formation, type Joueur, type Ligne, type Style,
} from '@club-manager/engine';
import { afficherMessage, commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, cote, Onglets, poste, Vide } from '../ui/commun';
import { Buste } from '../ui/buste';
import { couleursMaillot, rarete } from '../ui/carte-joueur';
import { lien } from '../ui/routeur';

const FORMATIONS: Formation[] = ['4-4-2', '4-3-3', '3-5-2', '5-3-2', '4-5-1'];

export function Tactique() {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  const [choisi, setChoisi] = useState<string | null>(null);
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const club = e.clubs[clubId];
  const t = club.tactique;
  const valide = t.titulaires.length === 11 && t.titulaires.every((id) => e.joueurs[id]?.clubId === clubId);
  const feuille = t.auto || !valide ? compoAuto(e, club) : { titulaires: t.titulaires, remplacants: t.remplacants };
  const lignes = lignesDesTitulaires(t.formation);
  const tous = joueursDuClub(e, clubId);
  const dansFeuille = new Set([...feuille.titulaires, ...feuille.remplacants]);
  const reste = tous.filter((j) => !dansFeuille.has(j.id)).sort((a, b) => b.note - a.note);
  const force = forceEquipe(e, feuille.titulaires, t.formation, t.style);
  const conseil = meilleureFormation(e, club);

  function toucher(id: string) {
    if (!choisi) { setChoisi(id); return; }
    if (choisi === id) { setChoisi(null); return; }
    if (t.auto || !valide) commande({ type: 'compo', titulaires: feuille.titulaires, remplacants: feuille.remplacants }, true);
    const r = commande({ type: 'echanger', a: choisi, b: id }, true);
    if (!r.ok) afficherMessage(r.message, 'erreur');
    setChoisi(null);
  }

  // Terrain : attaquants en haut, gardien en bas.
  const rangees: { l: Ligne; ids: { id: string; i: number }[] }[] = (['A', 'M', 'D', 'G'] as Ligne[]).map((l) => ({
    l, ids: feuille.titulaires.map((id, i) => ({ id, i })).filter(({ i }) => lignes[i] === l)
      // de gauche à droite : latéraux et ailiers gauches, puis l'axe, puis la droite
      .sort((a, b) => (e.joueurs[a.id] ? cote(e.joueurs[a.id]) : 1) - (e.joueurs[b.id] ? cote(e.joueurs[b.id]) : 1) || a.i - b.i),
  }));

  return (
    <div class="pile">
      <Carte titre="Organisation">
        <div class="reglages-tactique">
          <div class="champ"><span>Formation {conseil !== t.formation && <small class="muet">(conseil : {conseil})</small>}</span>
            <Onglets valeur={t.formation} changer={(f) => commande({ type: 'tactique', formation: f }, true)} choix={FORMATIONS.map((f) => [f, f] as [Formation, string])} />
          </div>
          <div class="champ"><span>Style de jeu</span>
            <Onglets valeur={t.style} changer={(s: Style) => commande({ type: 'tactique', style: s }, true)} choix={[['defensif', 'Défensif'], ['equilibre', 'Équilibré'], ['offensif', 'Offensif']]} />
          </div>
          <div class="champ"><span>Entraînement</span>
            <Onglets valeur={t.entrainement} changer={(x: Entrainement) => commande({ type: 'tactique', entrainement: x }, true)} choix={[['repos', 'Repos'], ['normal', 'Normal'], ['intensif', 'Intensif']]} />
          </div>
          <label class="case">
            <input type="checkbox" checked={t.auto} onChange={(ev) => commande({ type: 'tactique', auto: (ev.target as HTMLInputElement).checked }, true)} />
            Composition automatique (l'adjoint fait tourner l'effectif avant chaque match)
          </label>
        </div>
        <p><a href={lien('entrainement')}>Programme d'entraînement détaillé et travail individuel ›</a></p>
        <p class="muet petit-texte">Offensif : plus de buts marqués et encaissés, plus de fatigue. Intensif : meilleure progression, mais plus de fatigue et de blessures. Repos : récupération plus rapide.</p>
        <div class="resume-chiffres compact">
          <div><strong>{force.att.toFixed(1)}</strong><small>attaque</small></div>
          <div><strong>{force.def.toFixed(1)}</strong><small>défense</small></div>
          <div><strong>{force.moyenne.toFixed(1)}</strong><small>moyenne</small></div>
        </div>
      </Carte>

      <Carte titre={t.auto ? 'Composition (automatique)' : 'Composition'} action={!t.auto && <button class="petit secondaire" onClick={() => commande({ type: 'tactique', auto: true }, true)}>Laisser l'adjoint choisir</button>}>
        <p class="muet petit-texte">{choisi ? 'Touche un autre joueur pour échanger leurs places.' : 'Touche un joueur, puis un autre, pour les échanger (titulaire ↔ remplaçant ↔ réserve).'}</p>
        <div class="terrain">
          {rangees.map(({ l, ids }) => (
            <div class="rangee" key={l}>
              {ids.map(({ id, i }) => <Pion key={id} etat={e} j={e.joueurs[id]} ligne={lignes[i]} choisi={choisi === id} toucher={toucher} />)}
            </div>
          ))}
        </div>
        <h4>Remplaçants</h4>
        <div class="banc">
          {feuille.remplacants.map((id) => <Pion key={id} etat={e} j={e.joueurs[id]} choisi={choisi === id} toucher={toucher} />)}
        </div>
        <h4>Hors du groupe</h4>
        <div class="banc">
          {reste.map((j) => <Pion key={j.id} etat={e} j={j} choisi={choisi === j.id} toucher={toucher} />)}
        </div>
      </Carte>
    </div>
  );
}

function Pion({ etat, j, ligne, choisi, toucher }: { etat: EtatJeu; j: Joueur | undefined; ligne?: Ligne; choisi: boolean; toucher: (id: string) => void }) {
  if (!j) return null;
  const absent = !disponible(j, etat.jour);
  const horsPoste = ligne && ligne !== j.ligne;
  const eff = noteEffective(j, ligne ?? j.ligne);
  return (
    <button class={`mini-carte ${rarete(j.note)} ${choisi ? 'choisi' : ''} ${absent ? 'absent' : ''} ${horsPoste ? 'hors-poste' : ''}`} onClick={() => toucher(j.id)}
      title={`${j.nom} — note ${Math.round(j.note)}, en match ${eff.toFixed(1)}${horsPoste ? ' (hors poste)' : ''}`}>
      <span class="mc-note">{Math.round(j.note)}</span>
      <Buste joueur={j} couleurs={couleursMaillot(etat, j)} taille={44} />
      <span class="mc-nom">{j.nom}</span>
      <span class="mc-poste">{poste(j)}{absent ? (j.suspension && j.suspension > 0 ? ' · suspendu' : ' · blessé') : ''}{horsPoste ? ' · hors poste' : ''}</span>
      <Barre valeur={j.energie} />
    </button>
  );
}
