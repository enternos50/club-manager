/** Boîte mail du manager : liste à gauche, message ouvert à droite (liste puis message sur téléphone). */
import { useEffect, useState } from 'preact/hooks';
import { ArrowLeftRight, ClipboardList, Building2, Ambulance, ChevronDown, ChevronLeft, ChevronUp, CheckCheck, ExternalLink, FileText, Inbox, Mail, Mic, Reply, Search, Sprout, User, UserPlus } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { formaterDate, messagesADecider, messagesPour, type CategorieBoite, type EtatJeu, type MessageBoite } from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Buste } from '../ui/buste';
import { couleursMaillot } from '../ui/carte-joueur';
import { aller, lien } from '../ui/routeur';
import { BoutonClub } from '../ui/fiche-club';
import './boite.css';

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
  adjoint: { libelle: 'Adjoint', icone: ClipboardList },
};

type Filtre = CategorieBoite | 'nonlus' | 'tous';

function Avatar({ etat, m, taille }: { etat: EtatJeu; m: MessageBoite; taille: number }) {
  const j = m.joueur && (m.categorie === 'joueur' || m.categorie === 'contrat' || m.categorie === 'recrutement' || m.categorie === 'medical') ? etat.joueurs[m.joueur] : null;
  if (j) return <span class={`boite-avatar buste cat-${m.categorie}`} style={{ width: taille, height: taille }}><Buste joueur={j} couleurs={couleursMaillot(etat, j)} taille={taille} /></span>;
  const I = CATEGORIES[m.categorie].icone;
  return <span class={`boite-avatar cat-${m.categorie}`} style={{ width: taille, height: taille }}><I size={Math.round(taille * 0.5)} /></span>;
}

/** Clubs qui proposent quelque chose dans ce message (les anciens messages d'offre portent le nom du club). */
function clubsDuMessage(etat: EtatJeu, m: MessageBoite): string[] {
  const ids = m.reponses?.map((r) => r.id).filter((id) => id.startsWith('pretjeune:')).map((id) => id.slice('pretjeune:'.length)) ?? [];
  if (ids.length) return ids.filter((id) => etat.clubs[id]);
  const club = m.club ?? (m.categorie === 'transfert' ? Object.values(etat.clubs).find((c) => c.nom === m.expediteur)?.id : undefined);
  return club && etat.clubs[club] ? [club] : [];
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
      {clubsDuMessage(etat, m).map((id, _i, tous) => <BoutonClub key={id} id={id} libelle={tous.length > 1 ? `Fiche : ${etat.clubs[id].court}` : undefined} />)}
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

/** Une information lue depuis plus longtemps que ça est rangée dans « Messages plus anciens ». */
const JOURS_RECENTS = 14;

export function EcranBoite({ id }: { id?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const [filtre, setFiltre] = useState<Filtre>('tous');
  const [anciensOuverts, setAnciensOuverts] = useState(false);
  const tous = messagesPour(e, MOI);
  const ouvert = id ? tous.find((m) => m.id === id) ?? null : null;
  const nonLus = tous.filter((m) => !m.lu).length;
  const liste = tous.filter((m) => filtre === 'tous' || (filtre === 'nonlus' ? !m.lu : m.categorie === filtre));
  const aDecider = messagesADecider(e, MOI);
  const urgents = liste.filter((m) => aDecider.has(m.id));
  const infos = liste.filter((m) => !aDecider.has(m.id));
  const recent = (m: MessageBoite) => !m.lu || e.jour - m.jour <= JOURS_RECENTS || m.id === ouvert?.id;
  const recents = filtre === 'tous' ? infos.filter(recent) : infos;
  const anciens = filtre === 'tous' ? infos.filter((m) => !recent(m)) : [];

  const ligne = (m: MessageBoite) => (
    <li key={m.id}>
      <button class={`boite-item ${m.lu ? '' : 'non-lu'} ${ouvert?.id === m.id ? 'actif' : ''}`} onClick={() => aller(`boite/${m.id}`)}>
        <Avatar etat={e} m={m} taille={40} />
        <span class="boite-item-texte">
          <span class="boite-item-haut"><span class="boite-exp">{m.expediteur}</span><small class="muet">{formaterDate(m.jour)}</small></span>
          <span class="boite-sujet">{m.sujet}</span>
          {aDecider.has(m.id) ? <small class="boite-attente">{m.reponses ? 'Réponse attendue' : 'Décision à prendre'}</small>
            : m.reponses && !m.reponseChoisie ? <small class="muet">Réponse possible</small> : null}
        </span>
        {!m.lu && <span class="boite-point" aria-label="Non lu" />}
      </button>
    </li>
  );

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
          <button class="petit secondaire boite-tout-lire" disabled={!nonLus} title="Les messages à traiter restent en haut de la liste" onClick={() => commande({ type: 'toutLire' }, true)}><CheckCheck size={16} /> Tout marquer comme lu</button>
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
            {urgents.length > 0 && <li class="boite-section urgent">À traiter ({urgents.length})</li>}
            {urgents.map(ligne)}
            {urgents.length > 0 && recents.length > 0 && <li class="boite-section">Informations</li>}
            {recents.map(ligne)}
            {anciens.length > 0 && (
              <li><button class="boite-anciens secondaire" aria-expanded={anciensOuverts} onClick={() => setAnciensOuverts(!anciensOuverts)}>
                {anciensOuverts ? <ChevronUp size={16} /> : <ChevronDown size={16} />} Messages plus anciens ({anciens.length})
              </button></li>
            )}
            {anciensOuverts && anciens.map(ligne)}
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
