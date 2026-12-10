/**
 * Relecture d'un but après le match : le même scénario 2D que pendant le match, rejoué de ~8 s avant le but
 * jusqu'à ~2 s après, au ralenti si on veut, avec le buteur et le passeur.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-preact';
import { instantEvenement, libelleMinute, type EtatJeu, type EvenementMatch, type Match } from '@club-manager/engine';
import { Modale } from '../ui/commun';
import { basculerSons, son, sonsActifs } from '../ui/sons';
import { scenarioDe, tempsDeInstant } from './scenario';
import { dessiner, evenementsSons, intensiteAmbiance, jouerSons, maillots } from './Match2D';

const AVANT = 8;
const APRES = 2.5;

export function Relecture({ etat, m, ev, fermer }: { etat: EtatJeu; m: Match; ev: EvenementMatch; fermer: () => void }) {
  const s = useMemo(() => scenarioDe(etat, m), [m.id]);
  const couleurs = useMemo(() => maillots(s), [s]);
  const evsSons = useMemo(() => evenementsSons(s), [s]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [lent, setLent] = useState(false);
  const [pause, setPause] = useState(false);
  const [fini, setFini] = useState(false);
  const [essai, setEssai] = useState(0);
  const [sonOn, setSonOn] = useState(sonsActifs());

  // le but de la scène correspondant à l'événement du moteur : même équipe, même buteur, le plus proche de sa minute
  const but = useMemo(() => {
    const equipe = ev.club === m.dom ? 0 : 1;
    const tm = tempsDeInstant(s.periodes, instantEvenement(ev));
    const memes = s.buts.filter((b) => b.equipe === equipe);
    const avecButeur = memes.filter((b) => b.id === ev.joueur);
    const liste = avecButeur.length ? avecButeur : memes;
    return [...liste].sort((a, b) => Math.abs(a.t - tm) - Math.abs(b.t - tm))[0] ?? null;
  }, [s, ev]);

  const reglages = useRef({ lent, pause });
  reglages.current = { lent, pause };

  useEffect(() => {
    if (!but || !canvas.current) return;
    const ctx = canvas.current.getContext('2d')!;
    const t0 = Math.max(0, but.t - AVANT), t1 = Math.min(s.duree, but.t + APRES);
    let t = t0, sonT = t0 - 0.001, dernier = performance.now(), sonAmb = 0, id = 0;
    setFini(false);
    const boucle = (now: number) => {
      const dt = Math.min(0.1, (now - dernier) / 1000);
      dernier = now;
      const { lent: l, pause: p } = reglages.current;
      const dts = p ? 0 : dt * (l ? 0.5 : 1);
      t = Math.min(t1, t + dts);
      if (dts > 0) jouerSons(evsSons, sonT, t);
      sonT = t;
      if (now - sonAmb > 250) { sonAmb = now; son.ambiance(p ? 0.1 : intensiteAmbiance(s, t)); }
      dessiner(ctx, s, t, couleurs);
      if (t >= t1) { setFini(true); return; }
      id = requestAnimationFrame(boucle);
    };
    id = requestAnimationFrame(boucle);
    return () => { cancelAnimationFrame(id); son.arreterAmbiance(); };
  }, [s, but, essai]);

  const nom = (id?: string) => (id ? s.noms[id] ?? etat.joueurs[id]?.nom ?? '?' : '');
  const buteur = nom(ev.joueur);
  const passeur = ev.passeur ? nom(ev.passeur) : '';

  return (
    <Modale titre={`Revoir le but · ${libelleMinute(ev)}`} fermer={fermer} large>
      {!but ? <p class="muet">Ce but ne peut pas être rejoué.</p> : (
        <div class="replay">
          <div class="replay-infos">
            <strong>{buteur}</strong>
            {ev.penalty ? <span class="muet">sur penalty</span> : passeur ? <span class="muet">passe de {passeur}</span> : <span class="muet">sans passeur décisif</span>}
          </div>
          <div class="replay-terrain">
            <canvas ref={canvas} width={1050} height={680} />
            <span class="replay-etiquette">{lent ? 'RALENTI' : 'REPLAY'}</span>
          </div>
          <div class="replay-barre">
            <button class="rond secondaire" onClick={() => { if (fini) { setPause(false); setEssai(essai + 1); } else setPause(!pause); }}
              aria-label={fini ? 'Rejouer' : pause ? 'Reprendre' : 'Pause'}>
              {fini ? <RotateCcw size={18} /> : pause ? <Play size={18} /> : <Pause size={18} />}
            </button>
            <button class={`petit ${!lent ? 'jaune' : 'secondaire'}`} onClick={() => setLent(false)}>x1</button>
            <button class={`petit ${lent ? 'jaune' : 'secondaire'}`} onClick={() => setLent(true)}>x0,5</button>
            <button class="rond secondaire" onClick={() => setSonOn(basculerSons())} aria-label={sonOn ? 'Couper le son' : 'Activer le son'}>
              {sonOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
          </div>
        </div>
      )}
    </Modale>
  );
}
