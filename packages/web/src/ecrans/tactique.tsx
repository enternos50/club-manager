import { useEffect, useRef, useState } from 'preact/hooks';
import { Ambulance, Ban, ChevronLeft, TriangleAlert } from 'lucide-preact';
import {
  compoAuto, disponible, forceEquipe, joueursDuClub, lignesDesTitulaires, meilleureFormation, noteEffective,
  type Entrainement, type EtatJeu, type Formation, type Joueur, type Ligne, type Style,
} from '@club-manager/engine';
import { afficherMessage, commande, MOI, useJeu } from '../jeu/session';
import { cote, poste, Vide } from '../ui/commun';
import { aller, lien, retour } from '../ui/routeur';
import { matchEnDirect } from '../ui/direct-en-cours';
import './tactique.css';

const FORMATIONS: Formation[] = ['4-4-2', '4-3-3', '3-5-2', '5-3-2', '4-5-1'];
/** Profondeur de chaque ligne sur le terrain : 0 = notre but, 1 = le but adverse. */
const PROFONDEUR: Record<Ligne, number> = { G: 0.09, D: 0.29, M: 0.54, A: 0.8 };

function initiales(nom: string): string {
  const mots = nom.replace(/\./g, ' ').split(/[\s-]+/).filter(Boolean);
  if (!mots.length) return '?';
  return (mots.length === 1 ? mots[0].slice(0, 2) : mots[0][0] + mots[mots.length - 1][0]).toUpperCase();
}

interface Glissement { id: string; x: number; y: number; cible: string | null }

/**
 * Glisser un joueur sur un autre (souris ou doigt). En dessous de quelques pixels, c'est un simple toucher :
 * il reste géré par le clic (sélection puis cible).
 */
function useGlisser(echanger: (a: string, b: string) => void) {
  const [glisse, setGlisse] = useState<Glissement | null>(null);
  const ignorerClic = useRef(false);
  const arreter = useRef<() => void>(() => {});
  const action = useRef(echanger);
  action.current = echanger;
  useEffect(() => () => arreter.current(), []);

  function appuyer(ev: PointerEvent, id: string) {
    if (ev.button !== 0 || !ev.isPrimary) return;
    arreter.current();
    const { clientX: x0, clientY: y0, pointerId } = ev;
    let actif = false;
    let cible: string | null = null;
    const bouger = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!actif && Math.hypot(e.clientX - x0, e.clientY - y0) < 8) return;
      actif = true;
      const dessous = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-joueur]')?.dataset.joueur ?? null;
      cible = dessous === id ? null : dessous;
      // près d'un bord de l'écran, la page suit le doigt
      const bandeau = document.querySelector('.barre-haut')?.getBoundingClientRect().bottom ?? 0;
      if (e.clientY < bandeau + 30) window.scrollBy(0, -12);
      else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12);
      setGlisse({ id, x: e.clientX, y: e.clientY, cible });
    };
    const finir = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      arreter.current();
      if (!actif) return;
      ignorerClic.current = true;
      setTimeout(() => { ignorerClic.current = false; }, 0);
      if (e.type === 'pointerup' && cible) action.current(id, cible);
    };
    window.addEventListener('pointermove', bouger);
    window.addEventListener('pointerup', finir);
    window.addEventListener('pointercancel', finir);
    arreter.current = () => {
      window.removeEventListener('pointermove', bouger);
      window.removeEventListener('pointerup', finir);
      window.removeEventListener('pointercancel', finir);
      setGlisse(null);
    };
  }

  return { glisse, appuyer, ignorerClic };
}

export function Tactique() {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  const [choisi, setChoisi] = useState<string | null>(null);
  const { glisse, appuyer, ignorerClic } = useGlisser(echanger);
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const live = matchEnDirect();
  if (live) {
    return (
      <div class="pile">
        <Vide>Un match est en cours : change ta tactique avec le bouton « Tactique » du direct.</Vide>
        <button onClick={() => aller(`match/${live}?direct=1`)}>Reprendre le match</button>
      </div>
    );
  }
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
  const onze = feuille.titulaires.map((id) => e.joueurs[id]).filter(Boolean);
  const condition = Math.round(onze.reduce((s, j) => s + j.energie, 0) / Math.max(1, onze.length));

  function echanger(a: string, b: string) {
    setChoisi(null);
    if (t.auto || !valide) commande({ type: 'compo', titulaires: feuille.titulaires, remplacants: feuille.remplacants }, true);
    const r = commande({ type: 'echanger', a, b }, true);
    if (!r.ok) afficherMessage(r.message, 'erreur');
  }

  function toucher(id: string) {
    if (ignorerClic.current) return;
    if (!choisi) setChoisi(id);
    else if (choisi === id) setChoisi(null);
    else echanger(choisi, id);
  }

  // places sur le terrain : une ligne par poste, de la gauche vers la droite de l'équipe
  const places = (['G', 'D', 'M', 'A'] as Ligne[]).flatMap((l) => {
    const ids = feuille.titulaires.map((id, i) => ({ id, i })).filter(({ i }) => lignes[i] === l)
      .sort((a, b) => (e.joueurs[a.id] ? cote(e.joueurs[a.id]) : 1) - (e.joueurs[b.id] ? cote(e.joueurs[b.id]) : 1) || a.i - b.i);
    return ids.map(({ id }, k) => ({
      id, l,
      // à cinq sur une ligne, on la décale en quinconce pour que les cartes ne se chevauchent pas
      p: PROFONDEUR[l] + (ids.length >= 5 ? (k % 2 ? 0.055 : -0.045) : 0),
      q: (k + 0.5) / ids.length,
    }));
  });

  const pion = (id: string, ligne?: Ligne) => (
    <Pion etat={e} j={e.joueurs[id]} ligne={ligne} choisi={choisi === id} cible={glisse?.cible === id} source={glisse?.id === id}
      toucher={toucher} appuyer={appuyer} />
  );
  const porte = glisse ? e.joueurs[glisse.id] : null;

  return (
    <div class="tac">
      <div class="tac-ecran">
        <div class="tac-haut">
          <button class="tac-retour" onClick={() => retour('tableau')} aria-label="Retour"><ChevronLeft size={22} /></button>
          <h2>Tactique</h2>
          <label class="tac-pilule" title={`Formation conseillée : ${conseil}`}>
            <span>Formation</span>
            <select value={t.formation} onChange={(ev) => commande({ type: 'tactique', formation: (ev.target as HTMLSelectElement).value as Formation }, true)}>
              {FORMATIONS.map((f) => <option key={f} value={f}>{f}{f === conseil ? ' (conseil)' : ''}</option>)}
            </select>
          </label>
          <label class="tac-pilule" title="Offensif : plus de buts marqués et encaissés, plus de fatigue.">
            <span>Style</span>
            <select value={t.style} onChange={(ev) => commande({ type: 'tactique', style: (ev.target as HTMLSelectElement).value as Style }, true)}>
              <option value="defensif">Défensif</option><option value="equilibre">Équilibré</option><option value="offensif">Offensif</option>
            </select>
          </label>
          <label class="tac-pilule" title="Intensif : meilleure progression, mais plus de fatigue et de blessures. Repos : récupération plus rapide.">
            <span>Entraînement</span>
            <select value={t.entrainement} onChange={(ev) => commande({ type: 'tactique', entrainement: (ev.target as HTMLSelectElement).value as Entrainement }, true)}>
              <option value="repos">Repos</option><option value="normal">Normal</option><option value="intensif">Intensif</option>
            </select>
          </label>
          <label class="tac-pilule tac-auto" title="Composition automatique : l'adjoint fait tourner l'effectif avant chaque match">
            <input type="checkbox" checked={t.auto} onChange={(ev) => commande({ type: 'tactique', auto: (ev.target as HTMLInputElement).checked }, true)} />
            <span>Compo auto</span>
          </label>
          <label class="tac-pilule tac-auto" title="Changements automatiques : l'adjoint remplace les joueurs fatigués pendant le match. Les blessés sont toujours remplacés.">
            <input type="checkbox" checked={t.changementsAuto !== false} onChange={(ev) => commande({ type: 'tactique', changementsAuto: (ev.target as HTMLInputElement).checked }, true)} />
            <span>Changements auto</span>
          </label>
          <p class="tac-chiffres">
            <span>Attaque <b>{force.att.toFixed(1)}</b></span>
            <span>Défense <b>{force.def.toFixed(1)}</b></span>
            <span>Moyenne <b>{force.moyenne.toFixed(1)}</b></span>
            <span>Forme <b>{condition} %</b></span>
          </p>
        </div>

        <div class="tac-terrain">
          <div class="tac-lignes" aria-hidden="true"><i class="tac-mediane" /><i class="tac-rond" /><i class="tac-surface notre" /><i class="tac-surface leur" /></div>
          {places.map(({ id, l, p, q }) => (
            <div key={id} class="tac-place" style={{ '--p': p, '--q': q }}>{pion(id, l)}</div>
          ))}
        </div>

        <div class="tac-banc">
          <p class="tac-consigne">{choisi ? `Touche un autre joueur pour l'échanger avec ${e.joueurs[choisi]?.nom}.` : 'Glisse un joueur sur un autre (ou touche-les l\'un après l\'autre).'}</p>
          <div class="tac-defile">
            <h4>Remplaçants</h4>
            {feuille.remplacants.map((id) => <div key={id} class="tac-case">{pion(id)}</div>)}
            {reste.length > 0 && <h4>Hors du groupe</h4>}
            {reste.map((j) => <div key={j.id} class="tac-case">{pion(j.id)}</div>)}
          </div>
        </div>
      </div>

      <p class="muet petit-texte tac-aide">
        Offensif : plus de buts marqués et encaissés, plus de fatigue. Intensif : meilleure progression, mais plus de fatigue et de blessures. Repos : récupération plus rapide.
        {' '}Composition automatique : l'adjoint fait tourner l'effectif avant chaque match. Changements automatiques : l'adjoint remplace les joueurs fatigués pendant le match (les blessés le sont toujours). Formation conseillée : {conseil}.
        {' '}<a href={lien('entrainement')}>Programme d'entraînement détaillé et travail individuel ›</a>
      </p>

      {glisse && porte && (
        <div class="tac-fantome" style={{ left: `${glisse.x}px`, top: `${glisse.y}px` }} aria-hidden="true">
          <span class="tac-disque">{initiales(porte.nom)}</span>
          <span class="tac-nom">{porte.nom}</span>
        </div>
      )}
    </div>
  );
}

function Pion({ etat, j, ligne, choisi, cible, source, toucher, appuyer }: {
  etat: EtatJeu; j: Joueur | undefined; ligne?: Ligne; choisi: boolean; cible: boolean; source: boolean;
  toucher: (id: string) => void; appuyer: (ev: PointerEvent, id: string) => void;
}) {
  if (!j) return null;
  const absent = !disponible(j, etat.jour);
  const suspendu = !!j.suspension && j.suspension > 0;
  const horsPoste = !!ligne && ligne !== j.ligne;
  const eff = noteEffective(j, ligne ?? j.ligne);
  const note = Math.round(j.note);
  const energie = Math.round(j.energie);
  const infos = `${j.nom} : note ${note}, en match ${eff.toFixed(1)}, forme ${energie} %${horsPoste ? ' (hors poste)' : ''}${absent ? (suspendu ? ', suspendu' : ', blessé') : ''}`;
  return (
    <button type="button" data-joueur={j.id} title={infos} aria-label={infos} aria-pressed={choisi}
      class={`tac-j ${choisi ? 'choisi' : ''} ${cible ? 'cible' : ''} ${source ? 'source' : ''} ${absent ? 'absent' : ''}`}
      onPointerDown={(ev) => appuyer(ev, j.id)} onClick={() => toucher(j.id)}>
      <span class="tac-disque">
        {initiales(j.nom)}
        <b class={`tac-note ${note >= 84 ? 'or' : note >= 78 ? 'turquoise' : ''}`}>{note}</b>
        {absent && <i class="tac-alerte">{suspendu ? <Ban size={12} /> : <Ambulance size={12} />}</i>}
        {!absent && horsPoste && <i class="tac-alerte orange"><TriangleAlert size={12} /></i>}
      </span>
      <span class="tac-nom">{j.nom}</span>
      <span class="tac-bas">
        <span class={`tac-poste l-${j.ligne}`}>{poste(j)}</span>
        {absent
          ? <em class="tac-motif">{suspendu ? 'Suspendu' : 'Blessé'}</em>
          : <span class="tac-jauge"><i class={energie > 80 ? '' : 'basse'} style={{ width: `${energie}%` }} /></span>}
      </span>
    </button>
  );
}
