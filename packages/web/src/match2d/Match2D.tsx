/** Match en 2D vu de dessus : rejoue le scénario en temps réel sur un canvas. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { EtatJeu, Match } from '@club-manager/engine';
import {
  ballonA, creerScenario, LARGEUR, LONGUEUR, MI_TEMPS, positionAncre, SEC_PAR_MINUTE, type Point, type Scenario,
} from './scenario';

const VITESSES = [1, 2, 4] as const;

function claire(hex: string): boolean {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 160;
}

/** Couleurs de l'équipe extérieure : si elles ressemblent trop à celles du domicile, on prend la 2e couleur. */
function maillots(s: Scenario): [[string, string], [string, string]] {
  const dom = s.equipes[0].couleurs;
  let ext = s.equipes[1].couleurs;
  const proche = (a: string, b: string) => {
    const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
    return Math.abs(((x >> 16) & 255) - ((y >> 16) & 255)) + Math.abs(((x >> 8) & 255) - ((y >> 8) & 255)) + Math.abs((x & 255) - (y & 255)) < 120;
  };
  if (proche(dom[0], ext[0])) ext = [ext[1], ext[0]];
  if (proche(dom[0], ext[0])) ext = ['#f4f4f4', '#222222'];
  return [dom, ext];
}

export function Match2D({ etat, m, onMinute }: {
  etat: EtatJeu; m: Match; onMinute: (minute: number) => void;
}) {
  const s = useMemo(() => creerScenario(etat, m), [m.id]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [vitesse, setVitesse] = useState<(typeof VITESSES)[number]>(1);
  const [pause, setPause] = useState(false);
  const [miTemps, setMiTemps] = useState(false);
  const [texte, setTexte] = useState("Coup d'envoi");
  const etatAnim = useRef({ t: 0, dernier: 0, positions: new Map<string, Point>(), minute: -1, texte: '', miTempsFaite: false });
  const reglages = useRef({ vitesse, pause, miTemps });
  reglages.current = { vitesse, pause, miTemps };
  const couleurs = useMemo(() => maillots(s), [s]);

  useEffect(() => {
    let anim = 0;
    const ctx = canvas.current!.getContext('2d')!;
    const a = etatAnim.current;
    a.dernier = performance.now();
    const boucle = (now: number) => {
      const dt = Math.min(0.1, (now - a.dernier) / 1000);
      a.dernier = now;
      const { vitesse: v, pause: p, miTemps: mt } = reglages.current;
      if (!p && !mt && a.t < s.duree) {
        a.t = Math.min(s.duree, a.t + dt * v);
        if (!a.miTempsFaite && a.t >= MI_TEMPS) { a.t = MI_TEMPS; a.miTempsFaite = true; setMiTemps(true); }
      }
      const minute = Math.floor(a.t / SEC_PAR_MINUTE);
      if (minute !== a.minute) { a.minute = minute; onMinute(a.t >= s.duree ? 999 : minute); }
      dessiner(ctx, s, a.t, a.positions, couleurs, Math.min(1, dt * v * 9));
      const b = ballonA(s, a.t);
      const fait = s.faits.filter((f) => f.t <= a.t && f.t > a.t - 3).pop();
      const tx = fait?.texte ?? b.seg?.texte;
      if (tx && tx !== a.texte) { a.texte = tx; setTexte(tx); }
      if (a.t >= s.duree) return;
      anim = requestAnimationFrame(boucle);
    };
    anim = requestAnimationFrame(boucle);
    return () => cancelAnimationFrame(anim);
  }, [s]);

  const butsA = (e: 0 | 1) => s.buts.filter((b) => b.t <= etatAnim.current.t && b.equipe === e).length;

  return (
    <div class="match2d">
      <div class="m2d-terrain">
        <canvas ref={canvas} width={1050} height={680} />
        {miTemps && (
          <div class="m2d-voile">
            <div class="m2d-mitemps">
              <h3>Mi-temps</h3>
              <p class="score-gros">{butsA(0)} - {butsA(1)}</p>
              <button onClick={() => setMiTemps(false)}>Reprendre ▶</button>
            </div>
          </div>
        )}
      </div>
      <div class="m2d-barre">
        <span class="m2d-texte">{texte}</span>
        <span class="m2d-boutons">
          <button class="petit secondaire" onClick={() => setPause(!pause)}>{pause ? '▶' : '⏸'}</button>
          {VITESSES.map((v) => <button key={v} class={`petit ${v === vitesse ? '' : 'secondaire'}`} onClick={() => setVitesse(v)}>x{v}</button>)}
        </span>
      </div>
    </div>
  );
}

/** Dessin d'une image : pelouse, joueurs, ballon. */
function dessiner(ctx: CanvasRenderingContext2D, s: Scenario, t: number, positions: Map<string, Point>, couleurs: [[string, string], [string, string]], lissage: number) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const ex = W / LONGUEUR, ey = H / LARGEUR;
  // sur petit écran, on grossit joueurs et ballon pour qu'ils restent lisibles
  const z = Math.min(2, Math.max(1, (0.6 * W) / (ctx.canvas.clientWidth || W)));
  // pelouse
  for (let i = 0; i < 14; i++) { ctx.fillStyle = i % 2 ? '#2a8a47' : '#2f9750'; ctx.fillRect((i * W) / 14, 0, W / 14 + 1, H); }
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
  const m = 2;
  ctx.strokeRect(m * ex, m * ey, (LONGUEUR - 2 * m) * ex, (LARGEUR - 2 * m) * ey);
  ctx.beginPath(); ctx.moveTo(W / 2, m * ey); ctx.lineTo(W / 2, H - m * ey); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 9.15 * ex, 0, Math.PI * 2); ctx.stroke();
  for (const cote of [0, 1]) {
    const x0 = cote ? LONGUEUR - m - 16.5 : m, x1 = cote ? LONGUEUR - m - 5.5 : m;
    ctx.strokeRect(x0 * ex, (LARGEUR / 2 - 20.15) * ey, 16.5 * ex, 40.3 * ey);
    ctx.strokeRect(x1 * ex, (LARGEUR / 2 - 9.15) * ey, 5.5 * ex, 18.3 * ey);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fillRect((cote ? LONGUEUR - m : m - 1.2) * ex, (LARGEUR / 2 - 3.66) * ey, 1.2 * ex, 7.32 * ey);
  }

  const b = ballonA(s, t);
  const seg = b.seg;
  const possession = seg?.equipe ?? 0;
  const porteurActuel = seg && (seg.type === 'conduite' || seg.type === 'pause' || seg.type === 'engagement') ? seg.porteur : null;
  const recepteur = seg?.type === 'passe' ? seg.recepteur : null;
  const u = seg ? Math.min(1, (t - seg.t0) / (seg.t1 - seg.t0 || 1)) : 0;

  for (const e of [0, 1] as const) {
    const ids = [...s.equipes[e].titulaires];
    for (const c of s.changements) if (c.equipe === e && c.t <= t) { const k = ids.indexOf(c.sort); if (k >= 0) ids[k] = c.entre; }
    ids.forEach((id, slot) => {
      let cible = positionAncre(s, e, slot, t, b.p, possession);
      // petite agitation pour que le jeu vive
      cible = [cible[0] + Math.sin(t * 0.9 + slot * 1.7 + e) * 1.2, cible[1] + Math.cos(t * 0.7 + slot * 2.3) * 1.2];
      if (id === porteurActuel) cible = [b.p[0] - 0.6, b.p[1] + 0.4];
      if (id === recepteur && seg) cible = [seg.vers[0] + (cible[0] - seg.vers[0]) * (1 - u), seg.vers[1] + (cible[1] - seg.vers[1]) * (1 - u)];
      const avant = positions.get(id) ?? cible;
      const k = id === porteurActuel ? 1 : lissage;
      const p: Point = [avant[0] + (cible[0] - avant[0]) * k, avant[1] + (cible[1] - avant[1]) * k];
      positions.set(id, p);
      const gardien = slot === 0;
      const [c1, c2] = gardien ? (e === 0 ? ['#f2c14b', '#1b1b1b'] : ['#7c5cff', '#ffffff']) : couleurs[e];
      ctx.beginPath(); ctx.arc(p[0] * ex, p[1] * ey, 17 * z, 0, Math.PI * 2);
      ctx.fillStyle = c1; ctx.fill();
      ctx.lineWidth = 4 * z; ctx.strokeStyle = c2; ctx.stroke();
      if (id === porteurActuel || id === recepteur) {
        ctx.beginPath(); ctx.arc(p[0] * ex, p[1] * ey, 24 * z, 0, Math.PI * 2);
        ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
      }
      ctx.fillStyle = claire(c1) ? '#111' : '#fff';
      ctx.font = `bold ${Math.round(16 * z)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(slot === 0 ? 1 : slot + 1), p[0] * ex, p[1] * ey + 1);
    });
  }
  // nom du porteur
  const nomPorteur = porteurActuel ?? (seg?.type === 'passe' ? seg.porteur : null);
  if (nomPorteur) {
    const p = positions.get(nomPorteur);
    const j = nomPorteur;
    if (p) {
      const nom = s.noms[j];
      if (nom) {
        ctx.font = `bold ${Math.round(19 * z)}px system-ui, sans-serif`;
        const w = ctx.measureText(nom).width + 12 * z;
        ctx.fillStyle = 'rgba(10,8,25,.75)';
        ctx.fillRect(p[0] * ex - w / 2, p[1] * ey - 52 * z, w, 26 * z);
        ctx.fillStyle = '#fff'; ctx.fillText(nom, p[0] * ex, p[1] * ey - 39 * z);
      }
    }
  }
  // ballon (ombre + hauteur)
  ctx.beginPath(); ctx.ellipse(b.p[0] * ex + 3 * z, b.p[1] * ey + 4 * z, 7 * z, 4 * z, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fill();
  const r = (8 + b.hauteur * 5) * z;
  ctx.beginPath(); ctx.arc(b.p[0] * ex, b.p[1] * ey - b.hauteur * 12 * z, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#222'; ctx.stroke();
}
