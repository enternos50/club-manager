import { useEffect, useRef, useState } from 'preact/hooks';
import { Ambulance, Ban, Check, ChevronLeft, FolderOpen, Pencil, RefreshCw, Save, Trash2, TriangleAlert, X } from 'lucide-preact';
import {
  compoAuto, disponible, forceEquipe, joueursDuClub, lignesDesTitulaires, meilleureFormation, noteEffective, placesDuOnze,
  type CompoEnregistree, type Entrainement, type EtatJeu, type Formation, type Joueur, type Ligne, type PlaceOnze, type Style,
} from '@club-manager/engine';
import { afficherMessage, commande, MOI, useJeu } from '../jeu/session';
import { cote, poste, Vide } from '../ui/commun';
import { aller, lien, retour } from '../ui/routeur';
import { matchEnDirect } from '../ui/direct-en-cours';
import { coutPlace, horsPoste, raisonHorsPoste } from '../ui/postes';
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
 * Glisser un joueur sur un autre, à la souris seulement. En dessous de quelques pixels, ou au doigt, c'est un simple
 * toucher : il reste géré par le clic (sélection puis cible).
 */
function useGlisser(echanger: (a: string, b: string) => void) {
  const [glisse, setGlisse] = useState<Glissement | null>(null);
  const ignorerClic = useRef(false);
  const arreter = useRef<() => void>(() => {});
  const action = useRef(echanger);
  action.current = echanger;
  useEffect(() => () => arreter.current(), []);

  function appuyer(ev: PointerEvent, id: string) {
    // au doigt (téléphone, tablette) : pas de glisser-déposer, seulement « touche puis touche » (géré par le clic)
    if (ev.button !== 0 || !ev.isPrimary || ev.pointerType === 'touch' || ev.pointerType === 'pen') return;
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
  const [compos, setCompos] = useState(false);
  // onze d'avant le dernier changement de système, pour expliquer l'écart de note
  const [avant, setAvant] = useState<{ formation: Formation; titulaires: string[] } | null>(null);
  const { glisse, appuyer, ignorerClic } = useGlisser(echanger);
  const tactile = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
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

  const horsPlace = placesDuOnze(e, feuille.titulaires, t.formation).filter(horsPoste);
  const gene = new Set(horsPlace.map((p) => p.id));
  const compare = avant && avant.formation !== t.formation ? avant : null;

  function changerFormation(f: Formation) {
    // en revenant au système de départ, la comparaison disparaît
    setAvant(avant?.formation === f ? null : avant ?? { formation: t.formation, titulaires: [...feuille.titulaires] });
    commande({ type: 'tactique', formation: f }, true);
  }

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
      toucher={toucher} appuyer={appuyer} gene={!!ligne && gene.has(id)} />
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
            <select value={t.formation} onChange={(ev) => changerFormation((ev.target as HTMLSelectElement).value as Formation)}>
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
          <button class={`tac-pilule tac-compos ${compos ? 'actif' : ''}`} onClick={() => setCompos(!compos)} aria-expanded={compos}>
            <FolderOpen size={16} /><span>Compos</span>{t.compos?.length ? <b>{t.compos.length}</b> : null}
          </button>
          <p class="tac-chiffres">
            <span>Attaque <b>{force.att.toFixed(1)}</b></span>
            <span>Défense <b>{force.def.toFixed(1)}</b></span>
            <span>Moyenne <b>{force.moyenne.toFixed(1)}</b></span>
            <span>Forme <b>{condition} %</b></span>
          </p>
        </div>

        {compos && <PanneauCompos compos={t.compos ?? []} fermer={() => setCompos(false)} />}

        {compare ? (
          <EcartSysteme etat={e} clubId={clubId} avant={compare} titulaires={feuille.titulaires} fermer={() => setAvant(null)} />
        ) : horsPlace.length > 0 && (
          <details class="tac-ecart">
            <summary>{horsPlace.length} joueur{horsPlace.length > 1 ? 's' : ''} hors poste ou moins à l'aise</summary>
            <ListeHorsPoste etat={e} clubId={clubId} titulaires={feuille.titulaires} places={horsPlace} />
          </details>
        )}

        <div class="tac-terrain">
          <div class="tac-lignes" aria-hidden="true"><i class="tac-mediane" /><i class="tac-rond" /><i class="tac-surface notre" /><i class="tac-surface leur" /></div>
          {places.map(({ id, l, p, q }) => (
            <div key={id} class="tac-place" style={{ '--p': p, '--q': q }}>{pion(id, l)}</div>
          ))}
        </div>

        <div class="tac-banc">
          <p class="tac-consigne">{choisi ? `Touche un autre joueur pour l'échanger avec ${e.joueurs[choisi]?.nom}.` : tactile ? 'Touche un joueur, puis celui avec qui l\'échanger.' : 'Glisse un joueur sur un autre (ou clique-les l\'un après l\'autre).'}</p>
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

function ListeHorsPoste({ etat, clubId, titulaires, places }: { etat: EtatJeu; clubId: string; titulaires: string[]; places: PlaceOnze[] }) {
  return (
    <ul>
      {places.map((p) => (
        <li key={p.id}><b>{etat.joueurs[p.id].nom}</b> ({poste(etat.joueurs[p.id])}) {coutPlace(p)} <em>· {raisonHorsPoste(etat, clubId, p, titulaires)}</em></li>
      ))}
    </ul>
  );
}

/** Après un changement de système : ce qui fait bouger les chiffres. */
function EcartSysteme({ etat, clubId, avant, titulaires, fermer }: {
  etat: EtatJeu; clubId: string; avant: { formation: Formation; titulaires: string[] }; titulaires: string[]; fermer: () => void;
}) {
  const t = etat.clubs[clubId].tactique;
  const a = forceEquipe(etat, avant.titulaires, avant.formation, t.style);
  const b = forceEquipe(etat, titulaires, t.formation, t.style);
  const n = (x: number) => x.toFixed(1).replace('.', ',');
  const noms = (ids: string[]) => ids.map((id) => `${etat.joueurs[id]?.nom} (${Math.round(etat.joueurs[id]?.note ?? 0)})`).join(', ');
  const sortent = avant.titulaires.filter((id) => !titulaires.includes(id));
  const entrent = titulaires.filter((id) => !avant.titulaires.includes(id));
  const places = placesDuOnze(etat, titulaires, t.formation).filter(horsPoste);
  return (
    <section class="tac-ecart" role="status">
      <header>
        <strong>{avant.formation} → {t.formation}</strong>
        <button type="button" onClick={fermer} aria-label="Fermer l'explication"><X size={16} /></button>
      </header>
      <p>Moyenne {n(a.moyenne)} → <b>{n(b.moyenne)}</b> · Attaque {n(a.att)} → <b>{n(b.att)}</b> · Défense {n(a.def)} → <b>{n(b.def)}</b></p>
      {sortent.length > 0 && <p>Sortent : {noms(sortent)}. Entrent : {noms(entrent)}.</p>}
      {places.length > 0
        ? <ListeHorsPoste etat={etat} clubId={clubId} titulaires={titulaires} places={places} />
        : <p>Personne n'est hors poste : l'écart vient des joueurs alignés et de l'équilibre propre au {t.formation}.</p>}
    </section>
  );
}

function Pion({ etat, j, ligne, choisi, cible, source, toucher, appuyer, gene }: {
  etat: EtatJeu; j: Joueur | undefined; ligne?: Ligne; gene?: boolean; choisi: boolean; cible: boolean; source: boolean;
  toucher: (id: string) => void; appuyer: (ev: PointerEvent, id: string) => void;
}) {
  if (!j) return null;
  const absent = !disponible(j, etat.jour);
  const suspendu = !!j.suspension && j.suspension > 0;
  const malPlace = !!gene;
  const eff = noteEffective(j, ligne ?? j.ligne);
  const note = Math.round(j.note);
  const energie = Math.round(j.energie);
  const infos = `${j.nom} : note ${note}, en match ${eff.toFixed(1)}, forme ${energie} %${malPlace ? ' (hors poste)' : ''}${absent ? (suspendu ? ', suspendu' : ', blessé') : ''}`;
  return (
    <button type="button" data-joueur={j.id} title={infos} aria-label={infos} aria-pressed={choisi}
      class={`tac-j ${choisi ? 'choisi' : ''} ${cible ? 'cible' : ''} ${source ? 'source' : ''} ${absent ? 'absent' : ''}`}
      onPointerDown={(ev) => appuyer(ev, j.id)} onClick={() => toucher(j.id)}>
      <span class="tac-disque">
        {initiales(j.nom)}
        <b class={`tac-note ${note >= 84 ? 'or' : note >= 78 ? 'turquoise' : ''}`}>{note}</b>
        {absent && <i class="tac-alerte">{suspendu ? <Ban size={12} /> : <Ambulance size={12} />}</i>}
        {!absent && malPlace && <i class="tac-alerte orange"><TriangleAlert size={12} /></i>}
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

/** Compositions enregistrées : charger en un clic, enregistrer la composition actuelle, renommer, mettre à jour, supprimer. */
function PanneauCompos({ compos, fermer }: { compos: CompoEnregistree[]; fermer: () => void }) {
  const [nom, setNom] = useState('');
  const [edition, setEdition] = useState<{ id: string; nom: string } | null>(null);
  const enregistrer = (ev: Event) => {
    ev.preventDefault();
    if (commande({ type: 'compoEnregistrer', nom }).ok) setNom('');
  };
  const renommer = (ev: Event) => {
    ev.preventDefault();
    if (edition && commande({ type: 'compoRenommer', id: edition.id, nom: edition.nom }).ok) setEdition(null);
  };
  return (
    <section class="tac-panneau" aria-label="Compositions enregistrées">
      <div class="tac-panneau-titre">
        <h3>Mes compositions</h3>
        <button class="tac-icone" onClick={fermer} aria-label="Fermer"><X size={18} /></button>
      </div>
      {!compos.length && <p class="tac-consigne">Aucune composition enregistrée. Prépare ton onze, puis enregistre-le ici pour le retrouver en un clic.</p>}
      <ul class="tac-liste-compos">
        {compos.map((c) => (
          <li key={c.id}>
            {edition?.id === c.id ? (
              <form class="tac-compo-form" onSubmit={renommer}>
                <input value={edition.nom} maxLength={30} autoFocus aria-label="Nouveau nom" onInput={(ev) => setEdition({ id: c.id, nom: (ev.target as HTMLInputElement).value })} />
                <button class="tac-icone" type="submit" aria-label="Valider le nom"><Check size={18} /></button>
                <button class="tac-icone" type="button" onClick={() => setEdition(null)} aria-label="Annuler"><X size={18} /></button>
              </form>
            ) : (
              <>
                <button class="tac-charger" onClick={() => commande({ type: 'compoCharger', id: c.id })} title="Charger cette composition">
                  <strong>{c.nom}</strong><span>{c.formation} · {c.style === 'offensif' ? 'Offensif' : c.style === 'defensif' ? 'Défensif' : 'Équilibré'}</span>
                </button>
                <button class="tac-icone" onClick={() => commande({ type: 'compoEnregistrer', id: c.id, nom: c.nom })} title="Remplacer par la composition actuelle" aria-label={`Mettre à jour ${c.nom}`}><RefreshCw size={17} /></button>
                <button class="tac-icone" onClick={() => setEdition({ id: c.id, nom: c.nom })} title="Renommer" aria-label={`Renommer ${c.nom}`}><Pencil size={17} /></button>
                <button class="tac-icone rouge" onClick={() => { if (confirm(`Supprimer la composition « ${c.nom} » ?`)) commande({ type: 'compoSupprimer', id: c.id }); }} title="Supprimer" aria-label={`Supprimer ${c.nom}`}><Trash2 size={17} /></button>
              </>
            )}
          </li>
        ))}
      </ul>
      <form class="tac-compo-form" onSubmit={enregistrer}>
        <input value={nom} maxLength={30} placeholder="Nom (ex. Équipe type, Coupe…)" aria-label="Nom de la composition" onInput={(ev) => setNom((ev.target as HTMLInputElement).value)} />
        <button type="submit" class="jaune" disabled={!nom.trim()}><Save size={16} class="ic" /> Enregistrer</button>
      </form>
      <p class="tac-consigne">Un joueur blessé, suspendu ou parti est remplacé au chargement par le meilleur disponible au même poste.</p>
    </section>
  );
}
