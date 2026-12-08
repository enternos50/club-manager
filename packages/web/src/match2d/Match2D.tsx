/**
 * Match en 2D vu de dessus, façon « radar » : des pastilles (un rond par joueur) rejouées depuis la simulation
 * du scénario, le ballon, un score façon télé, la domination du match, les statistiques en direct de mes joueurs
 * et un panneau pour changer la tactique ou faire des remplacements en direct.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Ambulance, ChartColumn, Check, CircleDot, ClipboardList, FastForward, Pause, Play, RefreshCw, Scale, Shield, Swords, Volume2, VolumeX } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { ordonnerOnze, type EtatJeu, type Formation, type Match, type Style } from '@club-manager/engine';
import {
  BALLE, ballonA, cumulerStats, DT, joueursA, LARGEUR, LONGUEUR, MI_TEMPS, noteDirect, onzeA, scenarioDe, SEC_PAR_MINUTE, sensAttaque, sortantsA, texteA,
  type CumulJoueur, type Scenario,
} from './scenario';
import { basculerSons, son, sonsActifs } from '../ui/sons';

const VITESSES = [1, 2, 4] as const;
/** Allure réelle de chaque bouton : x1 dure environ 2 minutes 15 par mi-temps. */
const ALLURE: Record<(typeof VITESSES)[number], number> = { 1: 1.8, 2: 3, 4: 5 };
const FORMATIONS: Formation[] = ['4-4-2', '4-3-3', '4-5-1', '3-5-2', '5-3-2'];
const STYLES: [Style, ComponentChildren, string][] = [['defensif', <Shield size={16} />, 'Défendre'], ['equilibre', <Scale size={16} />, 'Équilibré'], ['offensif', <Swords size={16} />, 'Attaquer']];

export type Couleurs = [[string, string], [string, string]];

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const claire = (hex: string) => { const [r, g, b] = rgb(hex); return r * 0.299 + g * 0.587 + b * 0.114 > 160; };

/** Sons du match, déduits de la chronologie du scénario (coups de sifflet, buts, occasions, cartons). */
export interface EvenementSon { t: number; k: 'long' | 'court' | 'triple' | 'but' | 'ooh' | 'murmure' }
export function evenementsSons(s: Scenario): EvenementSon[] {
  const l: EvenementSon[] = [{ t: 0, k: 'long' }, { t: MI_TEMPS, k: 'long' }, { t: s.duree, k: 'triple' }];
  for (const b of s.buts) l.push({ t: b.t, k: 'but' });
  for (const c of s.chances) if (c.type !== 'but') l.push({ t: c.t + 0.5, k: 'ooh' });
  for (const x of s.sifflets) l.push({ t: x, k: 'court' });
  for (const c of s.cartons) l.push({ t: c.t, k: 'murmure' });
  return l.sort((a, b) => a.t - b.t);
}

/** Joue les sons dont l'instant est passé entre `de` (exclu) et `a` (inclus), et règle l'ambiance du stade. */
export function jouerSons(evs: EvenementSon[], de: number, a: number): void {
  if (a - de > 2) return; // saut dans le temps : on ne rejoue pas tout d'un coup
  for (const e of evs) {
    if (e.t <= de) continue;
    if (e.t > a) break;
    if (e.k === 'but') son.but();
    else if (e.k === 'ooh') son.ooh();
    else if (e.k === 'murmure') son.murmure();
    else son.sifflet(e.k);
  }
}

/** Intensité de la rumeur du public : monte quand le ballon approche d'une surface, au maximum sur un tir. */
export function intensiteAmbiance(s: Scenario, t: number): number {
  const b = ballonA(s, t);
  const d = Math.min(b.p[0], LONGUEUR - b.p[0]);
  const k = Math.max(0, 1 - d / 40);
  return Math.min(1, k * k + (b.etat === BALLE.TIR ? 0.6 : 0));
}

/** Couleurs de l'équipe extérieure : si elles ressemblent trop à celles du domicile, on prend la 2e couleur. */
export function maillots(s: Scenario): Couleurs {
  const dom = s.equipes[0].couleurs;
  let ext = s.equipes[1].couleurs;
  const proche = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) < 120; };
  if (proche(dom[0], ext[0])) ext = [ext[1], ext[0]];
  if (proche(dom[0], ext[0])) ext = ['#f4f4f4', '#222222'];
  return [dom, ext];
}

/** Domination par tranches de 5 minutes : de -1 (extérieur) à +1 (domicile), d'après la possession réelle et le terrain gagné. */
function domination(s: Scenario): number[] {
  const tranche = 5 * SEC_PAR_MINUTE;
  const res: number[] = [];
  for (let t0 = 0; t0 < s.duree - 1; t0 += tranche) {
    let p0 = 0, p1 = 0, terr = 0, n = 0;
    for (let i = Math.floor(t0 / DT); i < Math.min(s.n - 1, Math.floor((t0 + tranche) / DT)); i++) {
      if (s.poss[i] === 0) p0++; else p1++;
      const x = s.bx[i] / LONGUEUR;
      terr += (sensAttaque(0, i * DT) === 1 ? x : 1 - x) - 0.5;
      n++;
    }
    const possession = (p0 - p1) / Math.max(1, p0 + p1);
    res.push(Math.max(-1, Math.min(1, possession * 1.6 + (terr / Math.max(1, n)) * 1.9)));
  }
  return res;
}

/** Où en est le match regardé : survit à un rechargement de la page, qui sinon le rejouait depuis le début. */
interface Reprise { t: number; miTempsFaite: boolean; enMiTemps: boolean }
function lireReprise(cle: string): Reprise {
  try { const r = JSON.parse(sessionStorage.getItem(cle) ?? 'null'); if (r) return r; } catch { /* */ }
  return { t: 0, miTempsFaite: false, enMiTemps: false };
}
function garderReprise(cle: string, r: Reprise): void {
  try { sessionStorage.setItem(cle, JSON.stringify(r)); } catch { /* */ }
}

export interface ChangementDirect { minute: number; formation: Formation; style: Style; titulaires: string[] }

export function Match2D({ etat, m, monClub, modifiable, onMinute, onPasser, onIntervenir }: {
  etat: EtatJeu; m: Match; monClub: string | null; modifiable: boolean;
  onMinute: (minute: number) => void; onPasser: () => void; onIntervenir: (iv: ChangementDirect) => void;
}) {
  const s = useMemo(() => scenarioDe(etat, m), [m.id, m.evenements]);
  const evsSons = useMemo(() => evenementsSons(s), [s]);
  const [sonOn, setSonOn] = useState(sonsActifs());
  const canvas = useRef<HTMLCanvasElement>(null);
  const [vitesse, setVitesse] = useState<(typeof VITESSES)[number]>(1);
  const [pause, setPause] = useState(false);
  const cleReprise = `cm-match-${etat.graine}-${m.id}`;
  const [depart] = useState(() => lireReprise(cleReprise));
  const [miTemps, setMiTemps] = useState(depart.enMiTemps);
  const [panneau, setPanneau] = useState(false);
  const [minute, setMinute] = useState(0);
  const [texte, setTexte] = useState("Coup d'envoi");
  const [panneauStats, setPanneauStats] = useState(false);
  const [, setTick] = useState(0);
  const anim = useRef({ t: depart.t, dernier: 0, minute: -1, texte: '', miTempsFaite: depart.miTempsFaite, tick: -1, sonT: -1, sonAmb: -1 });
  const reglages = useRef({ vitesse, arret: false, stats: false });
  reglages.current = { vitesse, arret: pause || miTemps || panneau, stats: panneauStats };
  const couleurs = useMemo(() => maillots(s), [s]);
  const dom = useMemo(() => domination(s), [s]);

  useEffect(() => {
    let id = 0;
    const ctx = canvas.current!.getContext('2d')!;
    const a = anim.current;
    a.dernier = performance.now();
    const boucle = (now: number) => {
      const dt = Math.min(0.1, (now - a.dernier) / 1000);
      a.dernier = now;
      const { vitesse: v, arret, stats } = reglages.current;
      const dts = arret ? 0 : dt * ALLURE[v];
      if (a.t < s.duree) {
        a.t = Math.min(s.duree, a.t + dts);
        if (!a.miTempsFaite && a.t >= MI_TEMPS) { a.t = MI_TEMPS; a.miTempsFaite = true; setMiTemps(true); garderReprise(cleReprise, { t: a.t, miTempsFaite: true, enMiTemps: true }); }
      }
      const mn = Math.floor(a.t / SEC_PAR_MINUTE);
      if (mn !== a.minute) {
        garderReprise(cleReprise, { t: a.t, miTempsFaite: a.miTempsFaite, enMiTemps: a.t === MI_TEMPS && a.miTempsFaite });
        a.minute = mn; setMinute(mn); onMinute(a.t >= s.duree ? 999 : mn); }
      // sons : événements passés depuis la dernière image, puis rumeur du public (réglée 4 fois par seconde)
      if (dts > 0) jouerSons(evsSons, a.sonT, a.t);
      a.sonT = a.t;
      if (now - a.sonAmb > 250) { a.sonAmb = now; son.ambiance(arret ? 0.1 : intensiteAmbiance(s, a.t)); }
      dessiner(ctx, s, a.t, couleurs);
      if (stats) { const tk = Math.floor(a.t / 2); if (tk !== a.tick) { a.tick = tk; setTick(tk); } }
      const fait = s.faits.filter((f) => f.t <= a.t && f.t > a.t - 3).pop();
      const tx = fait?.texte ?? texteA(s, a.t);
      if (tx && tx !== a.texte) { a.texte = tx; setTexte(tx); }
      if (a.t >= s.duree) return;
      id = requestAnimationFrame(boucle);
    };
    id = requestAnimationFrame(boucle);
    return () => { cancelAnimationFrame(id); son.arreterAmbiance(); };
  }, [s]);

  const t = anim.current.t;
  const score = [0, 1].map((e) => s.buts.filter((b) => b.t <= t && b.equipe === e).length);
  const fin = m.prolongation || m.tab ? 120 : 90;
  const monCote: 0 | 1 | null = monClub === m.dom ? 0 : monClub === m.ext ? 1 : null;
  const peutChanger = modifiable && monCote !== null && minute < fin - 3;
  // un but n'apparaît qu'une fois le ballon au fond (le tir en 2D peut arriver quelques secondes après la minute du moteur)
  const vus = [0, 0];
  const faits = m.evenements.filter((ev) => {
    if (ev.type === 'but') { const e = ev.club === m.dom ? 0 : 1; if (vus[e] >= score[e]) return false; vus[e]++; return true; }
    // le changement n'est annoncé qu'une fois fait, à l'arrêt de jeu
    if (ev.type === 'remplacement') return s.changements.some((c) => c.entre === ev.joueur && c.t <= t);
    return ev.minute <= minute && (ev.type === 'blessure' || ev.type === 'jaune' || ev.type === 'rouge' || (ev.type === 'penalty' && !ev.reussi));
  }).slice(-4).reverse();
  const nom = (id?: string) => (id ? etat.joueurs[id]?.nom ?? '?' : '');
  const ICONE: Record<string, ComponentChildren> = {
    but: <CircleDot size={14} class="ic" />, blessure: <Ambulance size={14} class="ic" />, remplacement: <RefreshCw size={14} class="ic" />, poteau: <CircleDot size={14} class="ic" />,
    jaune: <i class="carton jaune" />, rouge: <i class="carton rouge" />, penalty: <CircleDot size={14} class="ic" />,
  };

  return (
    <div class="match2d">
      <div class="m2d-score">
        <span class="m2d-eq" style={{ background: couleurs[0][0], color: claire(couleurs[0][0]) ? '#111' : '#fff' }}>{s.equipes[0].club.court}</span>
        <span class="m2d-buts">{score[0]} - {score[1]}</span>
        <span class="m2d-eq" style={{ background: couleurs[1][0], color: claire(couleurs[1][0]) ? '#111' : '#fff' }}>{s.equipes[1].club.court}</span>
        <span class="m2d-chrono">{Math.min(minute, fin)}'</span>
      </div>
      <div class="m2d-terrain">
        <canvas ref={canvas} width={1050} height={680} />
        {miTemps && !panneau && (
          <div class="m2d-voile">
            <div class="m2d-mitemps">
              <h3>Mi-temps</h3>
              <p class="score-gros">{score[0]} - {score[1]}</p>
              <div class="boutons">
                {peutChanger && <button class="secondaire" onClick={() => setPanneau(true)}><ClipboardList size={18} /> Tactique</button>}
                <button class="jaune" onClick={() => { son.sifflet('long'); setMiTemps(false); garderReprise(cleReprise, { t: MI_TEMPS, miTempsFaite: true, enMiTemps: false }); }}><Play size={18} /> Reprendre</button>
              </div>
            </div>
          </div>
        )}
        {panneau && monCote !== null && (
          <PanneauTactique etat={etat} m={m} s={s} cote={monCote} t={t}
            fermer={() => setPanneau(false)}
            valider={(f, st, ids) => {
              setPanneau(false);
              onIntervenir({ minute: Math.min(fin, minute + 2), formation: f, style: st, titulaires: ordonnerOnze(etat, ids, f) });
            }} />
        )}
      </div>

      <div class="m2d-domination" title="Domination du match">
        {dom.map((v, i) => {
          const visible = i * 5 < minute;
          const butsTranche = m.evenements.filter((ev) => ev.type === 'but' && ev.minute > i * 5 && ev.minute <= i * 5 + 5 && ev.minute <= minute);
          return (
            <div key={i} class="m2d-tranche">
              <div class="haut">{visible && v > 0 && <i style={{ height: `${v * 100}%`, background: couleurs[0][0] }} />}{butsTranche.some((b) => b.club === m.dom) && <b><CircleDot size={10} /></b>}</div>
              <div class="bas">{visible && v < 0 && <i style={{ height: `${-v * 100}%`, background: couleurs[1][0] }} />}{butsTranche.some((b) => b.club === m.ext) && <b><CircleDot size={10} /></b>}</div>
            </div>
          );
        })}
      </div>

      <div class="m2d-faits">
        <span class="m2d-texte">{texte}</span>
        {faits.map((ev, i) => (
          <span key={i} class={`m2d-fait ${ev.club === m.dom ? 'dom' : 'ext'}`}>{ev.minute}' {ICONE[ev.type]} {nom(ev.joueur)}{ev.type === 'penalty' ? ' (penalty raté)' : ev.penalty ? ' (pen.)' : ev.secondeJaune ? ' (2e jaune)' : ''}</span>
        ))}
      </div>

      {panneauStats && <StatsJoueurs s={s} t={t} cote={monCote ?? 0} couleur={couleurs[monCote ?? 0][0]} />}

      <div class="m2d-barre">
        <button class="rond secondaire" onClick={() => setPause(!pause)} aria-label={pause ? 'Reprendre' : 'Pause'}>{pause ? <Play size={18} /> : <Pause size={18} />}</button>
        <span class="m2d-vitesses">
          {VITESSES.map((v) => <button key={v} class={`petit ${v === vitesse ? 'jaune' : 'secondaire'}`} onClick={() => setVitesse(v)}>x{v}</button>)}
        </span>
        <button class="rond secondaire" onClick={() => setSonOn(basculerSons())} aria-label={sonOn ? 'Couper le son' : 'Activer le son'} title={sonOn ? 'Couper le son' : 'Activer le son'}>{sonOn ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
        {peutChanger && <button class="secondaire" onClick={() => setPanneau(true)}><ClipboardList size={18} /> Tactique</button>}
        <button class={panneauStats ? 'jaune' : 'secondaire'} onClick={() => setPanneauStats(!panneauStats)}><ChartColumn size={18} /> Joueurs</button>
        <button class="secondaire" onClick={() => { garderReprise(cleReprise, { t: s.duree, miTempsFaite: true, enMiTemps: false }); onPasser(); }}>Résultat <FastForward size={18} /></button>
      </div>
    </div>
  );
}

const LIGNE_COURTE: Record<string, string> = { G: 'GB', D: 'DEF', M: 'MIL', A: 'ATT' };

/** Panneau de changements en direct : formation, style, remplacements (toucher un joueur du terrain puis un du banc). */
function PanneauTactique({ etat, m, s, cote, t, fermer, valider }: {
  etat: EtatJeu; m: Match; s: Scenario; cote: 0 | 1; t: number;
  fermer: () => void; valider: (f: Formation, st: Style, ids: string[]) => void;
}) {
  const club = s.equipes[cote].club;
  const { ids: surPelouse, d } = onzeA(s, cote, t);
  const minuteAct = Math.floor(t / SEC_PAR_MINUTE);
  const dernier = (m.interventions ?? []).filter((iv) => iv.club === club.id && iv.minute <= minuteAct + 2).pop();
  // un changement déjà décidé mais pas encore fait (on attend l'arrêt de jeu) compte comme fait
  const presents = m.evenements
    .filter((ev) => ev.type === 'remplacement' && ev.club === club.id && ev.minute <= minuteAct)
    .reduce((l, ev) => l.map((id) => (id === ev.remplace ? ev.joueur! : id)), surPelouse);
  const [formation, setFormation] = useState<Formation>(dernier?.formation ?? club.tactique.formation);
  const [style, setStyle] = useState<Style>(dernier?.style ?? club.tactique.style);
  const [terrain, setTerrain] = useState<string[]>(presents);
  const [choisi, setChoisi] = useState<string | null>(null);
  const passes = m.evenements.filter((ev) => ev.type === 'remplacement' && ev.club === club.id && ev.minute <= minuteAct);
  const dejaUtilises = new Set([...presents, ...passes.map((ev) => ev.joueur!), ...passes.map((ev) => ev.remplace!)]);
  const banc = club.tactique.remplacants.filter((id) => !dejaUtilises.has(id) && !terrain.includes(id) && etat.joueurs[id]);
  const nouveaux = terrain.filter((id) => !presents.includes(id)).length;
  const restants = 5 - passes.length - nouveaux;
  const ligneDe = (id: string) => { const k = d.titulaires.indexOf(id); return k >= 0 ? d.lignes[k] : etat.joueurs[id]?.ligne ?? 'M'; };

  const ligne = (id: string, surTerrain: boolean) => {
    const j = etat.joueurs[id];
    if (!j) return null;
    const actif = choisi === id;
    const l = surTerrain ? ligneDe(id) : j.ligne;
    return (
      <button key={id} class={`pt-joueur ${actif ? 'actif' : ''} ${surTerrain && !presents.includes(id) ? 'entrant' : ''}`}
        onClick={() => {
          if (surTerrain) { setChoisi(actif ? null : id); return; }
          if (!choisi || restants <= 0) return;
          setTerrain(terrain.map((x) => (x === choisi ? id : x)));
          setChoisi(null);
        }}>
        <span class={`pt-ligne l-${l}`}>{LIGNE_COURTE[l]}</span>
        <span class="pt-nom">{j.nom}</span>
        <span class="pt-note">{Math.round(j.note)}</span>
        <span class="pt-energie"><i style={{ width: `${Math.round(j.energie)}%`, background: j.energie > 70 ? '#3ddc84' : j.energie > 45 ? '#ffb84d' : '#ff6b6b' }} /></span>
      </button>
    );
  };

  return (
    <div class="m2d-panneau">
      <div class="pt-tete">
        <strong><ClipboardList size={20} class="ic" /> Changements</strong>
        <span class={`info ${restants > 0 ? 'vert' : 'gris'}`}><RefreshCw size={13} class="ic" /> {Math.max(0, restants)} restant{restants > 1 ? 's' : ''}</span>
      </div>
      <div class="pt-choix">
        {FORMATIONS.map((f) => <button key={f} class={`petit ${f === formation ? 'jaune' : 'secondaire'}`} onClick={() => setFormation(f)}>{f}</button>)}
      </div>
      <div class="pt-choix">
        {STYLES.map(([st, ic, lib]) => <button key={st} class={`petit ${st === style ? 'jaune' : 'secondaire'}`} onClick={() => setStyle(st)}>{ic} {lib}</button>)}
      </div>
      <div class="pt-listes">
        <div>
          <h5>Sur le terrain</h5>
          {terrain.map((id) => ligne(id, true))}
        </div>
        <div>
          <h5>{choisi ? `Qui remplace ${etat.joueurs[choisi]?.nom} ?` : 'Banc'}</h5>
          {banc.length ? banc.map((id) => ligne(id, false)) : <p class="muet">Plus personne sur le banc.</p>}
        </div>
      </div>
      <div class="pt-actions">
        <button class="secondaire" onClick={fermer}>Annuler</button>
        <button class="jaune" onClick={() => valider(formation, style, terrain)}><Check size={18} /> Valider</button>
      </div>
    </div>
  );
}

/** Statistiques en direct de mes joueurs sur le terrain : passes, duels, pertes de balle et mini-note. */
function StatsJoueurs({ s, t, cote, couleur }: { s: Scenario; t: number; cote: 0 | 1; couleur: string }) {
  const { ids, d, orig } = onzeA(s, cote, t);
  const cumul = cumulerStats(s, t);
  const lignes = ids.map((id, k) => {
    const c: CumulJoueur | undefined = cumul.get(id);
    const passes = (c?.passeOk ?? 0) + (c?.passeKo ?? 0);
    return {
      id, ligne: d.lignes[orig[k]], passesOk: c?.passeOk ?? 0, passes,
      gagnes: (c?.dribOk ?? 0) + (c?.tacle ?? 0) + (c?.inter ?? 0), perdus: (c?.dribKo ?? 0) + (c?.defKo ?? 0),
      pertes: (c?.passeKo ?? 0) + (c?.dribKo ?? 0), note: noteDirect(c),
    };
  });
  return (
    <div class="m2d-stats" style={{ borderTopColor: couleur }}>
      <div class="ms-ligne ms-tete"><span>Joueur</span><span>Passes</span><span>Duels</span><span>Pertes</span><span>Note</span></div>
      {lignes.map((l) => (
        <div key={l.id} class="ms-ligne">
          <span class="ms-nom"><i class={`pt-ligne l-${l.ligne}`}>{LIGNE_COURTE[l.ligne]}</i> {s.noms[l.id]}</span>
          <span>{l.passesOk}/{l.passes}</span>
          <span><b class="ms-vert">{l.gagnes}</b>-<b class="ms-rouge">{l.perdus}</b></span>
          <span>{l.pertes}</span>
          <span class={`ms-note ${l.note >= 7 ? 'bon' : l.note < 5.5 ? 'mauvais' : ''}`}>{l.note.toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}

/** Dessin d'une image : pelouse, trajectoire du ballon, joueurs (un rond chacun), ballon. */
export function dessiner(ctx: CanvasRenderingContext2D, s: Scenario, t: number, couleurs: Couleurs) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const ex = W / LONGUEUR, ey = H / LARGEUR;
  // sur petit écran, on grossit joueurs et ballon pour qu'ils restent lisibles
  const z = Math.min(2.2, Math.max(1, (0.75 * W) / (ctx.canvas.clientWidth || W)));
  for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#1b6337' : '#1f6d3c'; ctx.fillRect((i * W) / 12, 0, W / 12 + 1, H); }
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2.5;
  const mg = 2;
  ctx.strokeRect(mg * ex, mg * ey, (LONGUEUR - 2 * mg) * ex, (LARGEUR - 2 * mg) * ey);
  ctx.beginPath(); ctx.moveTo(W / 2, mg * ey); ctx.lineTo(W / 2, H - mg * ey); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 9.15 * ex, 0, Math.PI * 2); ctx.stroke();
  for (const c of [0, 1]) {
    const x0 = c ? LONGUEUR - mg - 16.5 : mg, x1 = c ? LONGUEUR - mg - 5.5 : mg;
    ctx.strokeRect(x0 * ex, (LARGEUR / 2 - 20.15) * ey, 16.5 * ex, 40.3 * ey);
    ctx.strokeRect(x1 * ex, (LARGEUR / 2 - 9.15) * ey, 5.5 * ex, 18.3 * ey);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillRect((c ? LONGUEUR - mg : mg - 1.2) * ex, (LARGEUR / 2 - 3.66) * ey, 1.2 * ex, 7.32 * ey);
  }

  const b = ballonA(s, t);
  // les expulsés qui quittent la pelouse sont dessinés comme les autres (ils ne comptent plus dans le onze)
  const joueurs = [...joueursA(s, t), ...sortantsA(s, t)];

  // trajectoire de la passe ou du tir en cours
  if (b.etat === BALLE.PASSE || b.etat === BALLE.TIR) {
    ctx.beginPath(); ctx.moveTo(b.de[0] * ex, b.de[1] * ey); ctx.lineTo(b.p[0] * ex, b.p[1] * ey);
    ctx.strokeStyle = b.etat === BALLE.TIR ? 'rgba(255,210,63,.8)' : 'rgba(255,255,255,.35)';
    ctx.lineWidth = 3 * z; ctx.setLineDash(b.etat === BALLE.TIR ? [] : [8 * z, 6 * z]); ctx.stroke(); ctx.setLineDash([]);
  }

  const r = 17 * z;
  for (const J of joueurs) {
    const x = J.x * ex, y = J.y * ey;
    const [c1, c2] = J.gardien ? (J.e === 0 ? ['#ffd23f', '#1b1b1b'] : ['#c04dff', '#ffffff']) : couleurs[J.e];
    ctx.beginPath(); ctx.ellipse(x + 2.5 * z, y + 3.5 * z, r * 0.95, r * 0.65, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = c1; ctx.fill();
    ctx.lineWidth = 3 * z; ctx.strokeStyle = c2; ctx.stroke();
    const txt = s.initiales[J.id];
    if (txt) {
      ctx.font = `700 ${Math.round((txt.length > 1 ? 15 : 17) * z)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = claire(c1) ? '#111' : '#fff';
      ctx.fillText(txt, x, y + 0.5 * z);
    }
    if (J.id === b.porteur || J.id === b.receveur) {
      ctx.beginPath(); ctx.arc(x, y, r + 5 * z, 0, Math.PI * 2);
      ctx.lineWidth = 2.5 * z; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
    }
  }

  // petits repères quand un joueur gagne ou perd un duel, ou rate une passe
  const st = s.stats;
  let lo = 0, hi = st.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (st[mid].t < t - 0.9) lo = mid + 1; else hi = mid; }
  for (let k = lo; k < st.length && st[k].t <= t; k++) {
    const bon = st[k].type === 'dribOk' || st[k].type === 'tacle' || st[k].type === 'inter';
    const mauvais = st[k].type === 'dribKo' || st[k].type === 'defKo' || st[k].type === 'passeKo';
    if (!bon && !mauvais) continue;
    const J = joueurs.find((q) => q.id === st[k].id);
    if (!J) continue;
    const u = (t - st[k].t) / 0.9;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - u);
    const col = bon ? '#3ddc84' : '#ff6b6b';
    ctx.beginPath(); ctx.arc(J.x * ex, J.y * ey, r + (6 + u * 10) * z, 0, Math.PI * 2);
    ctx.lineWidth = 3.5 * z; ctx.strokeStyle = col; ctx.stroke();
    ctx.font = `700 ${Math.round(22 * z)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4 * z; ctx.strokeStyle = 'rgba(0,0,0,.7)';
    const sy = J.y * ey - r - (14 + u * 12) * z;
    ctx.strokeText(bon ? '+' : '-', J.x * ex, sy); ctx.fillStyle = col; ctx.fillText(bon ? '+' : '-', J.x * ex, sy);
    ctx.restore();
  }

  // cartons : un rectangle jaune ou rouge flotte ~2 s au-dessus du joueur sanctionné
  for (const c of s.cartons) {
    const u = t - c.t;
    if (u < 0 || u > 2.2) continue;
    const J = joueurs.find((q) => q.id === c.id);
    if (!J) continue;
    const pop = Math.min(1, u / 0.18);
    const k = 0.6 + 0.4 * pop;
    const w = 17 * z * k, h = 24 * z * k;
    ctx.save();
    ctx.globalAlpha = u > 1.7 ? Math.max(0, 1 - (u - 1.7) / 0.5) : 1;
    ctx.translate(J.x * ex, J.y * ey - r - 30 * z - Math.sin(u * 5) * 2 * z);
    ctx.rotate(-0.12);
    ctx.fillStyle = c.type === 'jaune' ? '#ffd23f' : '#e5322d';
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2.2 * z;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(-w / 2, -h / 2, w, h, 3 * z); else ctx.rect(-w / 2, -h / 2, w, h);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // nom du joueur qui a le ballon (ou qui va le recevoir)
  const montre = b.porteur ?? b.receveur;
  const mob = montre ? joueurs.find((q) => q.id === montre) : null;
  if (montre && mob) {
    const nom = s.noms[montre];
    if (nom) {
      ctx.font = `600 ${Math.round(17 * z)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(nom).width + 14 * z;
      const x = mob.x * ex, y = mob.y * ey - 34 * z;
      ctx.fillStyle = 'rgba(11,16,32,.85)';
      ctx.fillRect(x - w / 2, y - 12 * z, w, 24 * z);
      ctx.fillStyle = '#fff'; ctx.fillText(nom, x, y + 1);
    }
  }
  // ballon (ombre + hauteur)
  ctx.beginPath(); ctx.ellipse(b.p[0] * ex + 3 * z, b.p[1] * ey + 4 * z, 6 * z, 3.5 * z, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
  const rb = (6.5 + b.hauteur * 4) * z;
  ctx.beginPath(); ctx.arc(b.p[0] * ex, b.p[1] * ey - b.hauteur * 12 * z, rb, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 2 * z; ctx.strokeStyle = '#111'; ctx.stroke();

  // bandeau d'arrêt de jeu (faute, carton, touche, corner, changement), en bas du terrain
  const actifs = s.annonces.filter((x) => x.petit && t >= x.t && t < x.t + 2);
  actifs.slice(-2).forEach((x, k, l) => {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (x.t + 2 - t) * 3);
    ctx.font = `700 ${Math.round(22 * z)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(x.texte).width + 28 * z, h = 32 * z;
    const y = H - (l.length - k) * (h + 4 * z) - 4 * z;
    ctx.fillStyle = x.couleur === 'jaune' ? '#ffd23f' : x.couleur === 'rouge' ? '#e5322d' : 'rgba(11,16,32,.88)';
    ctx.fillRect(W / 2 - w / 2, y, w, h);
    ctx.fillStyle = x.couleur === 'jaune' ? '#111' : '#fff';
    ctx.fillText(x.texte, W / 2, y + h / 2 + 1);
    ctx.restore();
  });

  // annonce (« PENALTY ! ») au moment de la faute
  const ann = s.annonces.find((x) => !x.petit && t >= x.t && t < x.t + 2.2);
  if (ann) {
    const u = (t - ann.t) / 2.2;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - u) * 3);
    ctx.font = `700 ${Math.round(100 * (0.9 + Math.min(0.1, u)))}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(ann.texte, W / 2, H / 2);
    ctx.fillStyle = '#ffffff'; ctx.fillText(ann.texte, W / 2, H / 2);
    ctx.restore();
  }

  // grand « BUT ! » pendant la célébration
  const but = s.buts.find((x) => t >= x.t && t < x.t + 3.5);
  if (but) {
    const u = (t - but.t) / 3.5;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - u) * 3);
    ctx.font = `700 ${Math.round(150 * (0.85 + Math.min(0.15, u)))}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText('BUT !', W / 2, H / 2);
    ctx.fillStyle = '#ffd23f'; ctx.fillText('BUT !', W / 2, H / 2);
    ctx.restore();
  }
}
