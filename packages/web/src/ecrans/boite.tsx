/** Boîte mail du manager : liste à gauche, message ouvert à droite (liste puis message sur téléphone). */
import { useEffect, useState } from 'preact/hooks';
import { ArrowLeftRight, Building2, Ambulance, ChevronLeft, CheckCheck, ExternalLink, FileText, Inbox, Mail, Mic, Reply, Search, Sprout, User, UserPlus } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { formaterDate, messagesPour, type CategorieBoite, type EtatJeu, type MessageBoite } from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Buste } from '../ui/buste';
import { couleursMaillot } from '../ui/carte-joueur';
import { aller, lien } from '../ui/routeur';

const CATEGORIES: Record<CategorieBoite, { libelle: string; icone: LucideIcon }> = {
  joueur: { libelle: 'Joueurs', icone: User },
  contrat: { libelle: 'Contrats', icone: FileText },
  recrutement: { libelle: 'Recrutement', icone: UserPlus },
  transfert: { libelle: 'Transferts', icone: ArrowLeftRight },
  direction: { libelle: 'Direction', icone: Building2 },
  medical: { libelle: 'Médical', icone: Ambulance },
  presse: { libelle: 'Presse', icone: Mic },
  scouting: { libelle: 'Recruteurs', icone: Search },
  formation: { libelle: 'Formation', icone: Sprout },
};

type Filtre = CategorieBoite | 'nonlus' | 'tous';

function Avatar({ etat, m, taille }: { etat: EtatJeu; m: MessageBoite; taille: number }) {
  const j = m.joueur && (m.categorie === 'joueur' || m.categorie === 'contrat' || m.categorie === 'recrutement' || m.categorie === 'medical') ? etat.joueurs[m.joueur] : null;
  if (j) return <span class={`boite-avatar buste cat-${m.categorie}`} style={{ width: taille, height: taille }}><Buste joueur={j} couleurs={couleursMaillot(etat, j)} taille={taille} /></span>;
  const I = CATEGORIES[m.categorie].icone;
  return <span class={`boite-avatar cat-${m.categorie}`} style={{ width: taille, height: taille }}><I size={Math.round(taille * 0.5)} /></span>;
}

function Detail({ etat, m }: { etat: EtatJeu; m: MessageBoite }) {
  const cat = CATEGORIES[m.categorie];
  const choix = m.reponseChoisie ? m.reponses?.find((r) => r.id === m.reponseChoisie)?.texte : null;
  return (
    <article class="boite-detail">
      <button class="retour boite-retour" onClick={() => aller('boite')}><ChevronLeft size={18} /> Boîte mail</button>
      <header class="boite-detail-tete">
        <Avatar etat={etat} m={m} taille={64} />
        <div>
          <h2>{m.sujet}</h2>
          <div class="muet"><strong>{m.expediteur}</strong> · {cat.libelle} · {formaterDate(m.jour, true)}</div>
        </div>
      </header>
      <p class="boite-corps">{m.corps}</p>
      {m.lien && (
        <a class="bouton secondaire boite-lien" href={lien(m.lien)}><ExternalLink size={16} /> {m.lien === 'mercato/recruteurs' ? 'Ouvrir les recruteurs' : m.lien === 'formation' ? "Ouvrir l'académie" : m.lien.startsWith('mercato') ? 'Voir les offres' : m.lien.startsWith('joueur') ? 'Voir la fiche du joueur' : m.lien === 'effectif/fin' ? 'Voir ces joueurs' : 'Ouvrir'}</a>
      )}
      {m.reponses && !m.reponseChoisie && (
        <div class="boite-reponses">
          <small class="muet"><Reply size={14} /> Ta réponse</small>
          {m.reponses.map((r) => (
            <button key={r.id} class="secondaire" onClick={() => commande({ type: 'repondreMessage', message: m.id, reponse: r.id })}>{r.texte}</button>
          ))}
        </div>
      )}
      {choix && <div class="boite-choix"><Reply size={16} /><span>Ta réponse : <strong>{choix}</strong></span></div>}
    </article>
  );
}

export function EcranBoite({ id }: { id?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const [filtre, setFiltre] = useState<Filtre>('tous');
  const tous = messagesPour(e, MOI);
  const ouvert = id ? tous.find((m) => m.id === id) ?? null : null;
  const nonLus = tous.filter((m) => !m.lu).length;
  const liste = tous.filter((m) => filtre === 'tous' || (filtre === 'nonlus' ? !m.lu : m.categorie === filtre));

  useEffect(() => {
    if (ouvert && !ouvert.lu) commande({ type: 'lireMessage', message: ouvert.id }, true);
  }, [ouvert?.id, ouvert?.lu]);

  const puces: { cle: Filtre; libelle: string; n?: number }[] = [
    { cle: 'tous', libelle: 'Tous' },
    { cle: 'nonlus', libelle: 'Non lus', n: nonLus },
    ...(Object.keys(CATEGORIES) as CategorieBoite[]).map((c) => ({ cle: c as Filtre, libelle: CATEGORIES[c].libelle })),
  ];

  return (
    <div class={`boite ${ouvert ? 'avec-detail' : ''}`}>
      <section class="boite-liste carte">
        <header class="boite-liste-tete">
          <h2><Mail size={18} /> Boîte mail</h2>
          <button class="icone petit" disabled={!nonLus} title="Tout marquer comme lu" onClick={() => commande({ type: 'toutLire' }, true)}><CheckCheck size={18} /></button>
        </header>
        <div class="boite-puces">
          {puces.map((p) => (
            <button key={p.cle} class={`boite-puce ${filtre === p.cle ? 'actif' : ''}`} onClick={() => setFiltre(p.cle)}>
              {p.libelle}{p.n ? <span class="boite-n">{p.n}</span> : null}
            </button>
          ))}
        </div>
        {liste.length === 0 ? (
          <div class="boite-vide"><Inbox size={32} /><span>{tous.length ? 'Aucun message dans ce filtre.' : "Ta boîte mail est vide pour l'instant."}</span></div>
        ) : (
          <ul class="boite-items">
            {liste.map((m) => {
              const a = !!m.reponses && !m.reponseChoisie;
              return (
                <li key={m.id}>
                  <button class={`boite-item ${m.lu ? '' : 'non-lu'} ${ouvert?.id === m.id ? 'actif' : ''}`} onClick={() => aller(`boite/${m.id}`)}>
                    <Avatar etat={e} m={m} taille={40} />
                    <span class="boite-item-texte">
                      <span class="boite-item-haut"><span class="boite-exp">{m.expediteur}</span><small class="muet">{formaterDate(m.jour)}</small></span>
                      <span class="boite-sujet">{m.sujet}</span>
                      {a && <small class="boite-attente">Réponse attendue</small>}
                    </span>
                    {!m.lu && <span class="boite-point" aria-label="Non lu" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section class="boite-lecture carte">
        {ouvert ? <Detail etat={e} m={ouvert} /> : (
          <div class="boite-vide"><Mail size={40} /><span>{id ? 'Ce message a été supprimé.' : 'Choisis un message pour le lire.'}</span></div>
        )}
      </section>
    </div>
  );
}
