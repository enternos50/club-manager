/** Entraînement : programme de la semaine pour toute l'équipe, travail individuel par joueur. */
import { BedDouble, Dumbbell, Footprints, Scale, Shield, Target, Brain, Zap } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import {
  attributsEntrainables, BORNE_BONUS, joueursDuClub, LISTE_PROGRAMMES, programmeDe, PROGRAMMES,
  type Entrainement, type EtatJeu, type Joueur, type ProgrammeEntrainement,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Carte, Note, Onglets, poste, Vide } from '../ui/commun';
import { lien } from '../ui/routeur';

export const LIBELLE_ATTRIBUT: Record<string, string> = {
  VIT: 'Vitesse', TIR: 'Tir', PAS: 'Passe', DRI: 'Dribble', DEF: 'Défense', PHY: 'Physique',
  PLO: 'Plongeon', MAI: 'Maîtrise', PIE: 'Jeu au pied', REF: 'Réflexes', PLA: 'Placement',
};

const ICONES: Record<ProgrammeEntrainement, LucideIcon> = {
  equilibre: Scale, physique: Dumbbell, tactique: Brain, technique: Footprints, finition: Target, defense: Shield, repos: BedDouble,
};

function effets(p: ProgrammeEntrainement): string[] {
  const info = PROGRAMMES[p];
  const res: string[] = [];
  const cles = Object.keys(info.champ);
  if (cles.length) res.push(`Progression : ${cles.map((c) => LIBELLE_ATTRIBUT[c]).join(', ')}`);
  if (p === 'tactique') res.push("Force d'équipe : jusqu'à +0,5");
  if (info.recuperation > 0) res.push('Récupération : meilleure');
  else if (info.recuperation < -0.5) res.push('Récupération : plus lente');
  if (info.risque > 1) res.push('Blessures : plus fréquentes');
  else if (info.risque < 1) res.push('Blessures : moins fréquentes');
  if (info.forme > 0) res.push('Forme : en hausse');
  if (!res.length) res.push('Aucun effet particulier');
  return res;
}

function FocusEtProgres({ j, etat }: { j: Joueur; etat: EtatJeu }) {
  const bonus = Object.entries(j.bonusAttributs ?? {}).filter(([, v]) => Math.abs(v) >= 0.1).sort((a, b) => b[1] - a[1]);
  const total = j.gainSaison?.saison === etat.saison ? j.gainSaison.total : 0;
  return (
    <div class="ent-ligne-droite">
      <select aria-label={`Focus de ${j.nom}`} value={j.focus ?? ''} onChange={(ev) => commande({ type: 'focus', joueur: j.id, attribut: (ev.target as HTMLSelectElement).value || null }, true)}>
        <option value="">Programme commun</option>
        {attributsEntrainables(j).map((a) => <option key={a} value={a}>{LIBELLE_ATTRIBUT[a]}</option>)}
      </select>
      <div class="ent-progres" title={`Points d'attributs gagnés cette saison : ${total.toFixed(1)}`}>
        <span class="ent-barre"><i style={{ width: `${Math.min(100, (total / BORNE_BONUS) * 100)}%` }} /></span>
        <span class="ent-bonus">
          {bonus.length ? bonus.slice(0, 3).map(([k, v]) => <span key={k} class={`ent-puce ${v > 0 ? 'pos' : 'neg'}`}>{k} {v > 0 ? '+' : ''}{v.toFixed(1)}</span>) : <small class="muet">Aucun bonus</small>}
        </span>
      </div>
    </div>
  );
}

export function EcranEntrainement() {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const club = e.clubs[clubId];
  const prog = programmeDe(club);
  const bt = club.tactique.bonusTactique ?? 0;
  const joueurs = joueursDuClub(e, clubId).sort((a, b) => 'GDMA'.indexOf(a.ligne) - 'GDMA'.indexOf(b.ligne) || b.note - a.note);
  const nbFocus = joueurs.filter((j) => j.focus).length;

  return (
    <div class="pile">
      <div class="resume-chiffres">
        <div><strong>{PROGRAMMES[prog].nom}</strong><small>programme en cours</small></div>
        <div><strong>{bt > 0 ? `+${bt.toFixed(2).replace('.', ',')}` : '—'}</strong><small>bonus tactique</small></div>
        <div><strong>{nbFocus}</strong><small>joueur{nbFocus > 1 ? 's' : ''} avec un focus</small></div>
      </div>

      <Carte titre="Programme de la semaine" action={<a href={lien('tactique')}>Tactique ›</a>}>
        <div class="ent-programmes">
          {LISTE_PROGRAMMES.map((p) => {
            const I = ICONES[p];
            return (
              <button key={p} class={`ent-programme ${prog === p ? 'actif' : ''}`} onClick={() => commande({ type: 'programme', programme: p }, true)} aria-pressed={prog === p}>
                <span class="ent-icone"><I size={26} /></span>
                <strong>{PROGRAMMES[p].nom}</strong>
                <span class="ent-desc">{PROGRAMMES[p].description}</span>
                <ul>{effets(p).map((x) => <li key={x}>{x}</li>)}</ul>
              </button>
            );
          })}
        </div>
        <div class="champ ent-intensite"><span><Zap size={14} class="ic" /> Intensité des séances</span>
          <Onglets valeur={club.tactique.entrainement} changer={(x: Entrainement) => commande({ type: 'tactique', entrainement: x }, true)} choix={[['repos', 'Légère'], ['normal', 'Normale'], ['intensif', 'Intensive']]} />
        </div>
        <p class="muet">Les gains d'attributs sont lents et s'estompent si tu arrêtes de travailler. Les jeunes progressent plus vite que les vétérans.</p>
      </Carte>

      <Carte titre="Travail individuel">
        <p class="muet">Choisis un attribut à travailler en priorité pour un joueur : il progresse plus vite dessus, quel que soit le programme.</p>
        <ul class="ent-joueurs">
          {joueurs.map((j) => (
            <li key={j.id} class="ent-joueur">
              <a class="ent-nom" href={lien(`joueur/${j.id}`)}>
                <Note n={j.note} petit />
                <span><strong>{j.nom}</strong><small class="muet">{poste(j)} · {j.age} ans</small></span>
              </a>
              <FocusEtProgres j={j} etat={e} />
            </li>
          ))}
        </ul>
      </Carte>
    </div>
  );
}
