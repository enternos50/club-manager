/** Petits composants partagés : écussons, notes, barres, fenêtres. */
import type { ComponentChildren } from 'preact';
import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUp, ArrowUpRight, X } from 'lucide-preact';
import {
  CHAMPIONNATS, COUPES_EUROPE, COUPES_NATIONALES, formaterMontant,
  type Club, type EtatJeu, type Joueur, type Ligne,
} from '@club-manager/engine';
import { lien } from './routeur';

export const montant = formaterMontant;

export function Ecusson({ club, taille = 24 }: { club: Pick<Club, 'couleurs' | 'court'> | null | undefined; taille?: number }) {
  const [c1, c2] = club?.couleurs ?? ['#666666', '#333333'];
  const id = `e${(c1 + c2).replace(/[^a-z0-9]/gi, '')}`;
  return (
    <svg class="ecusson" width={taille} height={taille} viewBox="0 0 32 36" aria-hidden="true">
      <defs>
        <clipPath id={id}><path d="M16 1 L30 6 V17 C30 26 23 32 16 35 C9 32 2 26 2 17 V6 Z" /></clipPath>
      </defs>
      <g clip-path={`url(#${id})`}>
        <rect width="32" height="36" fill={c1} />
        <path d="M16 0 H32 V36 H16 Z" fill={c2} />
      </g>
      <path d="M16 1 L30 6 V17 C30 26 23 32 16 35 C9 32 2 26 2 17 V6 Z" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.5" />
    </svg>
  );
}

export function NomClub({ etat, id, court = false, lienActif = true }: { etat: EtatJeu; id: string | null; court?: boolean; lienActif?: boolean }) {
  if (!id) return <span class="muet">Libre</span>;
  const c = etat.clubs[id];
  if (!c) return <span>{id}</span>;
  const contenu = <><Ecusson club={c} taille={18} /> <span>{court ? c.court : c.nom}</span></>;
  return lienActif ? <a class="nom-club" href={lien(`club/${id}`)}>{contenu}</a> : <span class="nom-club">{contenu}</span>;
}

export function classeNote(n: number): string {
  return n >= 85 ? 'n-or' : n >= 80 ? 'n-vert' : n >= 75 ? 'n-citron' : n >= 70 ? 'n-jaune' : n >= 65 ? 'n-orange' : 'n-gris';
}

export function Note({ n, petit = false }: { n: number; petit?: boolean }) {
  return <span class={`note ${classeNote(n)} ${petit ? 'petit' : ''}`}>{Math.round(n)}</span>;
}

export function NoteMatch({ n }: { n: number }) {
  const c = n >= 8 ? 'n-or' : n >= 7 ? 'n-vert' : n >= 6.3 ? 'n-jaune' : 'n-orange';
  return <span class={`note petit ${c}`}>{n.toFixed(1)}</span>;
}

const POSTES: Record<string, string> = {
  GK: 'G', CB: 'DC', LB: 'DG', RB: 'DD', LWB: 'DG', RWB: 'DD', CDM: 'MDC', CM: 'MC', LM: 'MG', RM: 'MD',
  CAM: 'MOC', LW: 'AG', RW: 'AD', ST: 'BU', CF: 'BU',
};
export const LIGNES: Record<Ligne, string> = { G: 'Gardien', D: 'Défenseur', M: 'Milieu', A: 'Attaquant' };
export const LIGNES_PLURIEL: Record<Ligne, string> = { G: 'Gardiens', D: 'Défenseurs', M: 'Milieux', A: 'Attaquants' };

export function poste(j: Pick<Joueur, 'postes' | 'ligne'>): string {
  return POSTES[j.postes[0]] ?? j.ligne;
}
/** Côté du terrain d'un joueur selon son poste principal : 0 gauche, 1 axe, 2 droite. */
export function cote(j: Joueur): number {
  const p = j.postes[0] ?? '';
  return p.startsWith('L') ? 0 : p.startsWith('R') ? 2 : 1;
}
export function postes(j: Joueur): string {
  return j.postes.map((p) => POSTES[p] ?? p).join(', ');
}

export function Ligne({ l }: { l: Ligne }) {
  return <span class={`ligne l-${l}`}>{l}</span>;
}

export function Barre({ valeur, max = 100, classe = '' }: { valeur: number; max?: number; classe?: string }) {
  const p = Math.max(0, Math.min(100, (valeur / max) * 100));
  const c = classe || (p >= 75 ? 'b-vert' : p >= 50 ? 'b-jaune' : 'b-rouge');
  return <span class="barre"><span class={c} style={{ width: `${p}%` }} /></span>;
}

export function Forme({ f }: { f: number }) {
  const I = f >= 1.2 ? ArrowUp : f >= 0.4 ? ArrowUpRight : f > -0.4 ? ArrowRight : f > -1.2 ? ArrowDownRight : ArrowDown;
  const c = f >= 0.4 ? 'vert' : f > -0.4 ? 'muet' : 'rouge';
  return <span class={`forme ${c}`} title={`Forme ${f.toFixed(1)}`}><I size={14} class="ic" strokeWidth={2.5} /></span>;
}

export function nomCompetition(etat: EtatJeu, id: string): string {
  if (etat.competitions[id]) return etat.competitions[id].nom;
  if (CHAMPIONNATS[id]) return CHAMPIONNATS[id].nom;
  if (id in COUPES_EUROPE) return COUPES_EUROPE[id as keyof typeof COUPES_EUROPE];
  const cn = Object.values(COUPES_NATIONALES).find((c) => c.id === id);
  return cn?.nom ?? id;
}

/** En coupe nationale, le championnat du club (« Ligue 2 »), à afficher près de son nom. */
export function Division({ etat, comp, club }: { etat: EtatJeu; comp: string; club: string }) {
  const ligue = etat.clubs[club]?.ligue;
  if (etat.competitions[comp]?.type !== 'coupe' || !ligue) return null;
  return <small class="division">{nomCompetition(etat, ligue)}</small>;
}

export function Modale({ titre, fermer, children, large = false }: { titre: string; fermer: () => void; children: ComponentChildren; large?: boolean }) {
  return (
    <div class="voile" onClick={(e) => { if (e.target === e.currentTarget) fermer(); }}>
      <div class={`modale ${large ? 'large' : ''}`} role="dialog" aria-label={titre}>
        <header><h2>{titre}</h2><button class="icone" onClick={fermer} aria-label="Fermer"><X size={18} /></button></header>
        <div class="contenu">{children}</div>
      </div>
    </div>
  );
}

export function Onglets<T extends string>({ valeur, choix, changer }: { valeur: T; choix: [T, string][]; changer: (v: T) => void }) {
  return (
    <div class="onglets" role="tablist">
      {choix.map(([v, libelle]) => (
        <button role="tab" aria-selected={v === valeur} class={v === valeur ? 'actif' : ''} onClick={() => changer(v)}>{libelle}</button>
      ))}
    </div>
  );
}

export function Carte({ titre, action, children, classe = '' }: { titre?: ComponentChildren; action?: ComponentChildren; children: ComponentChildren; classe?: string }) {
  return (
    <section class={`carte ${classe}`}>
      {(titre || action) && <header><h3>{titre}</h3>{action}</header>}
      {children}
    </section>
  );
}

/** Champ numérique en millions / milliers d'euros, avec saisie simple. */
export function ChampMontant({ valeur, changer, pas = 100_000, label }: { valeur: number; changer: (v: number) => void; pas?: number; label: string }) {
  const enMillions = pas >= 100_000;
  const affiche = enMillions ? valeur / 1e6 : valeur / 1e3;
  return (
    <label class="champ">
      <span>{label}</span>
      <span class="saisie-montant">
        <button type="button" class="petit" onClick={() => changer(Math.max(0, valeur - pas))}>−</button>
        <input
          type="number" inputMode="decimal" step={enMillions ? 0.05 : 1} min={0}
          value={Number(affiche.toFixed(enMillions ? 2 : 0))}
          onChange={(e) => changer(Math.max(0, Math.round(Number((e.target as HTMLInputElement).value) * (enMillions ? 1e6 : 1e3))))}
        />
        <span class="unite">{enMillions ? 'M€' : 'k€'}</span>
        <button type="button" class="petit" onClick={() => changer(valeur + pas)}>+</button>
      </span>
    </label>
  );
}

export function Vide({ children }: { children: ComponentChildren }) {
  return <p class="vide">{children}</p>;
}
