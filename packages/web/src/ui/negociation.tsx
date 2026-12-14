import { roleDans } from './aides';
/** Négociations en direct : discussion avec le club ou le joueur, prolongation, et rappel du budget. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Check, ChevronRight, Handshake, Hourglass, Minus, PartyPopper, Plus, Send, TrendingUp, X, XCircle } from 'lucide-preact';
import {
  attributsCarte, demandeProlongation, engagements, estimation, formaterDate, plancherOption, primeAttendue, mercatoOuvert, offreActive, patienceMax, resumeFinances, salaireDemande, tempsDeJeuProbable,
  type Commande, type EtatJeu, type Joueur, type Offre, type TempsDeJeu, type TypeOffre,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Ecusson, Forme, LIGNES, Modale, montant, Onglets, postes } from './commun';
import { CarteJoueur } from './carte-joueur';
import { BoutonClub } from './fiche-club';
import '../negociation.css';

// ───────────────────────── Budget ─────────────────────────

/** Argent encore disponible pour les transferts (solde moins les offres en cours) et marge sur les salaires. */
export function budgets(etat: EtatJeu, clubId: string, sauf?: string) {
  const club = etat.clubs[clubId];
  const e = engagements(etat, clubId, sauf ?? null);
  return { engage: e.argent, transferts: club.finances.solde - e.argent, salaires: resumeFinances(etat, club).margeSalariale - e.salaires };
}

/** Les deux chiffres à surveiller ; avec `apres`, montre aussi ce qu'il restera après l'opération. */
export function BandeauBudget({ etat, clubId, sauf, apres, children }: {
  etat: EtatJeu; clubId: string; sauf?: string; apres?: { transferts: number; salaires: number }; children?: ComponentChildren;
}) {
  const b = budgets(etat, clubId, sauf);
  const tuile = (titre: string, actuel: number, reste: number | undefined, note: string) => (
    <div class="budget">
      <small>{titre}</small>
      <strong class={actuel < 0 ? 'rouge' : ''}>{montant(actuel)}</strong>
      {reste !== undefined
        ? <span class={reste < 0 ? 'rouge' : 'muet'}>après : <b>{montant(reste)}</b></span>
        : <span class="muet">{note}</span>}
    </div>
  );
  return (
    <div class={`budgets ${apres ? 'compact' : ''}`}>
      {tuile('Budget transferts', b.transferts, apres?.transferts, b.engage ? `${montant(b.engage)} engagés` : 'disponible')}
      {tuile('Marge salaires', b.salaires, apres?.salaires, 'par an')}
      {children}
    </div>
  );
}

// ───────────────────────── Petits éléments ─────────────────────────

/** Arrondi à 3 chiffres significatifs : les boutons ±5 % restent précis, petits et gros montants. */
function arrondi(x: number): number {
  if (x <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(x)) - 2);
  return Math.round(x / p) * p;
}

function ReglageMontant({ label, valeur, changer, max, reference, pas, unite = '' }: {
  label: string; valeur: number; changer: (v: number) => void; max: number;
  reference?: [string, number]; pas?: number;
  /** ajouté après le montant du bouton de référence (« /an ») */
  unite?: string;
}) {
  const haut = Math.max(arrondi(max), valeur);
  const cran = Math.max(1000, arrondi(max / 300));
  const moins = () => changer(Math.max(0, pas ? valeur - pas : arrondi(valeur * 0.95)));
  const plus = () => changer(pas ? valeur + pas : valeur > 0 ? arrondi(valeur * 1.05) : cran);
  return (
    <div class="reglage">
      <div class="reglage-tete"><span>{label}</span><strong>{montant(valeur)}</strong></div>
      <input type="range" min={0} max={haut} step={cran} value={valeur} aria-label={label}
        onInput={(ev) => changer(arrondi(Number((ev.target as HTMLInputElement).value)))} />
      <div class="reglage-boutons">
        <button type="button" class="secondaire petit" onClick={moins}>{pas ? <><Minus size={14} /> {montant(pas)}</> : '−5 %'}</button>
        {reference && (
          // la valeur exacte, pas arrondie : c'est elle qui suffit à l'interlocuteur
          <button type="button" class={`secondaire petit reglage-reference ${valeur === reference[1] ? 'actif' : ''}`} aria-pressed={valeur === reference[1]}
            onClick={() => changer(reference[1])}>
            {valeur === reference[1] && <Check size={14} />} {reference[0]}{reference[1] > 0 ? ` : ${montant(reference[1])}${unite}` : ''}
          </button>
        )}
        <button type="button" class="secondaire petit" onClick={plus}>{pas ? <><Plus size={14} /> {montant(pas)}</> : '+5 %'}</button>
      </div>
    </div>
  );
}

function Segments<T extends number>({ label, valeur, choix, changer }: { label: string; valeur: T; choix: [T, string][]; changer: (v: T) => void }) {
  return (
    <div class="reglage">
      <div class="reglage-tete"><span>{label}</span></div>
      <div class="segments">
        {choix.map(([v, l]) => <button type="button" class={`secondaire petit ${v === valeur ? 'actif' : ''}`} onClick={() => changer(v)}>{l}</button>)}
      </div>
    </div>
  );
}

const DUREES: [number, string][] = [1, 2, 3, 4, 5].map((d) => [d, `${d} an${d > 1 ? 's' : ''}`]);

function Etapes({ noms, actuelle }: { noms: string[]; actuelle: number }) {
  return (
    <ol class="etapes">
      {noms.map((n, i) => (
        <li class={i < actuelle ? 'faite' : i === actuelle ? 'active' : ''}>
          <i>{i < actuelle ? <Check size={13} strokeWidth={3} /> : i + 1}</i>{n}
          {i < noms.length - 1 && <ChevronRight size={14} class="etape-fleche" />}
        </li>
      ))}
    </ol>
  );
}

function Patience({ nom, valeur, max }: { nom: string; valeur: number; max: number }) {
  const classe = valeur >= 3 ? 'bon' : valeur === 2 ? 'moyen' : 'faible';
  return (
    <div class={`patience ${classe}`}>
      <span>Patience {nom}</span>
      <div>{Array.from({ length: Math.max(max, valeur) }, (_, i) => <i class={i < valeur ? 'pleine' : ''} />)}</div>
    </div>
  );
}

interface Replique { qui: 'moi' | 'club' | 'joueur' | 'info'; texte: string }

function Discussion({ repliques, noms }: { repliques: Replique[]; noms: { club: string; joueur: string } }) {
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = boite.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [repliques.length]);
  return (
    <div class="discussion" ref={boite} aria-live="polite">
      {repliques.map((r, i) => (
        <div key={i} class={`bulle ${r.qui}`}>
          {r.qui !== 'moi' && r.qui !== 'info' && <small>{noms[r.qui]}</small>}
          {r.texte}
        </div>
      ))}
    </div>
  );
}

function CarteCompacte({ etat, j }: { etat: EtatJeu; j: Joueur }) {
  return <div class="neg-carte"><CarteJoueur etat={etat} j={j} monClub={etat.managers[MOI].club} /></div>;
}

const CONFETTIS = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  animationDelay: `${(i % 12) * 0.14}s`,
  background: ['#19d3c5', '#ffd23f', '#ff6b6b', '#8b6cff', '#3ddc84'][i % 5],
}));

function Fete({ etat, j, titre, detail, fermer }: { etat: EtatJeu; j: Joueur; titre: string; detail: string; fermer: () => void }) {
  return (
    <div class="fete">
      <div class="confettis" aria-hidden="true">{CONFETTIS.map((s, i) => <i key={i} style={s} />)}</div>
      <PartyPopper size={38} class="fete-icone" />
      <h2>{titre}</h2>
      <CarteCompacte etat={etat} j={j} />
      <p>{detail}</p>
      <button class="jaune gros" onClick={fermer}>Super !</button>
    </div>
  );
}

function Echec({ titre, texte, fermer }: { titre: string; texte?: string; fermer: () => void }) {
  return (
    <div class="echec">
      <XCircle size={30} />
      <div><strong>{titre}</strong>{texte && <p>{texte}</p>}</div>
      <button class="secondaire" onClick={fermer}>Fermer</button>
    </div>
  );
}

// ───────────────────────── Attente d'une réponse ─────────────────────────

/** Autres clubs encore en course pour le même joueur. */
export function concurrents(etat: EtatJeu, o: Offre): Offre[] {
  return etat.offres.filter((x) => x.joueur === o.joueur && x.acheteur !== o.acheteur && offreActive(x));
}

export function delaiReponse(jours: number): string {
  return jours <= 0 ? "aujourd'hui" : jours === 1 ? 'demain' : `dans ${jours} jours`;
}

/** Le club ou le joueur a demandé du temps : jour de la réponse, clubs en course, amélioration possible. */
function Attente({ etat, o, j, clubId, signaler, fermer }: {
  etat: EtatJeu; o: Offre; j: Joueur; clubId: string; signaler: (m: string | null) => void; fermer: () => void;
}) {
  const [ameliorer, setAmeliorer] = useState(false);
  const chezJoueur = o.statut === 'attente_joueur';
  const rivaux = chezJoueur ? concurrents(etat, o) : [];
  const vendeur = o.vendeur ? etat.clubs[o.vendeur] : null;
  const comparer = (r: Offre): [string, string] =>
    r.salaire > o.salaire ? ['propose plus que toi', 'rouge'] : r.salaire < o.salaire ? ['propose moins que toi', 'vert'] : ['propose autant que toi', 'muet'];
  return (
    <div class="neg-commandes">
      <div class="attente">
        <span class="attente-sablier"><Hourglass size={28} /></span>
        <div>
          <strong>{chezJoueur ? `${j.nom} réfléchit` : `${vendeur?.nom ?? 'Le club'} réfléchit`}</strong>
          <p>Réponse le <b>{formaterDate(o.decision)}</b> · {delaiReponse(o.decision - etat.jour)}</p>
        </div>
      </div>
      {chezJoueur && (
        <div class="sur-dossier">
          <h4>Sur le dossier</h4>
          <ul>
            <li class="moi">
              <Ecusson club={etat.clubs[clubId]} taille={28} />
              <div><strong>{etat.clubs[clubId].nom}</strong><span>Toi{o.type !== 'pret' ? ` · ${montant(o.salaire)}/an` : ''}</span></div>
            </li>
            {rivaux.map((r) => {
              const [texte, classe] = comparer(r);
              return (
                <li key={r.id}>
                  <Ecusson club={etat.clubs[r.acheteur]} taille={28} />
                  <div><strong>{etat.clubs[r.acheteur].nom}</strong><span class={classe}>{texte}</span></div>
                  <BoutonClub id={r.acheteur} />
                </li>
              );
            })}
          </ul>
          {!rivaux.length && <p class="muet petit-texte">Aucun autre club pour l'instant.</p>}
        </div>
      )}
      {ameliorer && <CommandesAmelioration etat={etat} o={o} j={j} clubId={clubId} signaler={signaler} fini={() => setAmeliorer(false)} />}
      <div class="neg-actions">
        {chezJoueur && o.type !== 'pret' && !ameliorer && (
          <button class="gros" onClick={() => setAmeliorer(true)}><TrendingUp size={20} /> Améliorer mon offre</button>
        )}
        <button class="jaune gros" onClick={fermer}><Check size={20} /> Fermer et attendre</button>
        <button class="danger" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'abandonner' }, signaler)}><X size={16} /> Abandonner</button>
      </div>
    </div>
  );
}

/** Pendant la réflexion du joueur : on ne peut que monter le salaire ou la prime (même durée). */
function CommandesAmelioration({ etat, o, j, clubId, signaler, fini }: {
  etat: EtatJeu; o: Offre; j: Joueur; clubId: string; signaler: (m: string | null) => void; fini: () => void;
}) {
  const primeActuelle = o.primeSignature ?? 0;
  const [salaire, setSalaire] = useState(() => arrondi(o.salaire * 1.1));
  const [prime, setPrime] = useState(primeActuelle);
  const demande = salaireDemande(etat, j, etat.clubs[clubId]);
  const b = budgets(etat, clubId, o.id);
  const mieux = salaire > o.salaire || prime > primeActuelle;

  function proposer() {
    const r = envoyer({ type: 'discuter', offre: o.id, action: 'proposer', salaire, duree: o.duree, primeSignature: prime }, signaler);
    if (r.ok) fini();
  }

  return (
    <>
      <ReglageMontant label="Salaire par an" valeur={salaire} changer={(v) => setSalaire(Math.max(o.salaire, v))}
        max={Math.max(demande * 3, o.salaire * 2)} reference={['Actuel', o.salaire]} unite="/an" />
      <ReglageMontant label="Prime à la signature" valeur={prime} changer={(v) => setPrime(Math.max(primeActuelle, v))}
        max={Math.max(demande * 3, primeActuelle * 2, 5e5)} pas={Math.max(10_000, arrondi(demande * 0.1))} reference={['Actuelle', primeActuelle]} />
      <BandeauBudget etat={etat} clubId={clubId} sauf={o.id} apres={{ transferts: b.transferts - o.montant - prime, salaires: b.salaires - salaire }} />
      <button class="gros" disabled={!mieux} onClick={proposer}><Send size={18} /> Envoyer la nouvelle offre</button>
    </>
  );
}

// ───────────────────────── Dossier du joueur (offre reçue) ─────────────────────────

const NOMS_ATTRIBUTS: Record<string, string> = {
  VIT: 'Vitesse', TIR: 'Tir', PAS: 'Passe', DRI: 'Dribble', DEF: 'Défense', PHY: 'Physique',
  PLO: 'Plongeon', MAI: 'Jeu de mains', PIE: 'Jeu au pied', REF: 'Réflexes', PLA: 'Placement',
};

function DossierJoueur({ etat, j, clubId }: { etat: EtatJeu; j: Joueur; clubId: string }) {
  const club = etat.clubs[clubId];
  const role = roleDans(etat, club, j.id);
  const est = estimation(etat, clubId, j);
  const s = j.stats;
  return (
    <div class="dossier">
      <CarteCompacte etat={etat} j={j} />
      <div class="faits-joueur">
        <span class={`info ${role[1]}`}>{role[0]}</span>
        <span class="info">{LIGNES[j.ligne]} ({postes(j)})</span>
        <span class="info">{j.age} ans</span>
        {j.blessure && j.blessure.jusqua > etat.jour && <span class="info rouge">Blessé {j.blessure.jusqua - etat.jour} j</span>}
      </div>
      <div class="chiffres">
        <div><small>Valeur</small><strong>{montant(j.valeur)}</strong></div>
        <div>
          <small>{est?.type === 'projection' ? 'Dans 2 ans' : 'Potentiel'}</small>
          <strong>{est ? `${est.min}${est.max !== est.min ? ` – ${est.max}` : ''}` : '–'}</strong>
        </div>
        <div><small>Salaire / an</small><strong>{j.contrat ? montant(j.contrat.salaire) : '–'}</strong></div>
        <div><small>Contrat jusqu'en</small><strong>{j.contrat ? j.contrat.fin + 1 : '–'}</strong></div>
      </div>
      <h4>Attributs</h4>
      {attributsCarte(j).valeurs.map(([c, v]) => (
        <div class="jauge"><span>{NOMS_ATTRIBUTS[c] ?? c}</span><Barre valeur={v} /><strong>{v}</strong></div>
      ))}
      <h4>Temps de jeu cette saison</h4>
      <div class="chiffres cinq">
        <div><small>Matchs</small><strong>{s.matchs}</strong></div>
        <div><small>Minutes</small><strong>{s.minutes}</strong></div>
        <div><small>Buts</small><strong>{s.buts}</strong></div>
        <div><small>Passes</small><strong>{s.passes}</strong></div>
        <div><small>Note moy.</small><strong>{s.matchs ? (s.sommeNotes / s.matchs).toFixed(1) : '–'}</strong></div>
      </div>
      <h4>État</h4>
      <div class="jauge"><span>Temps de jeu</span><Barre valeur={j.tempsJeu * 100} classe="b-bleu" /><strong>{Math.round(j.tempsJeu * 100)}%</strong></div>
      <div class="jauge"><span>Énergie</span><Barre valeur={j.energie} /><strong>{Math.round(j.energie)}</strong></div>
      <div class="jauge"><span>Moral</span><Barre valeur={j.moral} /><strong>{Math.round(j.moral)}</strong></div>
      <p>Forme : <Forme f={j.forme} /> {j.forme > 0.4 ? 'en forme' : j.forme < -0.4 ? 'en méforme' : 'normale'}</p>
    </div>
  );
}

// ───────────────────────── Fenêtre de négociation ─────────────────────────

/** Envoie une commande sans notification : la réponse apparaît dans la discussion. */
function envoyer(cmd: Commande, signaler: (m: string | null) => void) {
  const r = commande(cmd, true);
  signaler(r.ok ? null : r.message);
  return r;
}

/** Négociation d'un transfert, d'un prêt, d'une signature libre ou d'une vente. Sans `offreId` : nouvelle offre. */
export function Negociation({ joueurId, offreId, fermer }: { joueurId: string; offreId?: string; fermer: () => void }) {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club!;
  const [id, setId] = useState(offreId);
  const [erreur, setErreur] = useState<string | null>(null);
  const [vue, setVue] = useState<'joueur' | 'discussion'>('joueur');
  const o = id ? e.offres.find((x) => x.id === id) : undefined;
  const j = e.joueurs[o?.joueur ?? joueurId];
  const [type, setType] = useState<TypeOffre>(j?.clubId ? 'transfert' : 'libre');
  if (!j || (id && !o)) {
    return <Modale titre="Négociation" fermer={fermer}><p class="muet">Cette négociation n'existe plus.</p></Modale>;
  }

  const vente = !!o && o.vendeur === clubId;
  const genre = o?.type ?? type;
  const autreClubId = o ? (vente ? o.acheteur : o.vendeur) : j.clubId;
  const autreClub = autreClubId ? e.clubs[autreClubId] : null;
  const noms = { club: autreClub?.nom ?? 'Le club', joueur: j.nom };
  const direct = genre === 'libre' || genre === 'clause';
  const phaseClub = o ? o.statut === 'attente_club' || o.statut === 'contre_club' : !direct;
  const phaseJoueur = o ? o.statut === 'attente_joueur' || o.statut === 'contre_joueur' : direct;
  const signe = o?.statut === 'conclue';
  const rate = !!o && !offreActive(o) && !signe;
  const accordVente = vente && phaseJoueur;
  const enDiscussion = vente ? phaseClub : phaseClub || phaseJoueur;
  const attend = !!o && !vente && !!o.reflexion && offreActive(o);

  // Répliques : une phrase d'accueil, puis la discussion (ou l'historique si l'offre n'a jamais été discutée de vive voix).
  const accueil: Replique = vente
    ? { qui: 'club', texte: o!.type === 'pret' ? `Nous aimerions prendre ${j.nom} en prêt, en payant ${Math.round((o!.pret?.partSalaire ?? 1) * 100)} % de son salaire.` : `Nous vous proposons ${montant(o!.offreInitiale ?? o!.montant)} pour ${j.nom}.` }
    : direct
      ? { qui: 'joueur', texte: 'Je vous écoute. Qu\'est-ce que vous me proposez ?' }
      : { qui: 'club', texte: genre === 'pret' ? `Vous voulez ${j.nom} en prêt ? Dites-nous vos conditions.` : `Combien proposez-vous pour ${j.nom} ?` };
  const repliques: Replique[] = [accueil, ...(o?.dialogue ?? [])];
  if (o && !o.dialogue?.length && !vente) {
    repliques.push(...o.journal.slice(-4).map((l): Replique => ({ qui: 'info', texte: l.texte })));
    if (o.statut === 'contre_club' && o.contreMontant !== null) repliques.push({ qui: 'club', texte: `Nous en voulons ${montant(o.contreMontant)}.` });
    if (o.statut === 'contre_joueur' && o.contreSalaire !== null) repliques.push({ qui: 'joueur', texte: `Il me faudrait ${montant(o.contreSalaire)} par an.` });
  }

  const etapes = vente ? ['Le prix', 'Le joueur', 'Vendu'] : direct ? ['Le joueur', 'Signé'] : ['Le club', 'Le joueur', 'Signé'];
  const etape = signe ? etapes.length : vente ? (phaseJoueur ? 1 : 0) : direct ? 0 : phaseClub ? 0 : 1;
  const titre = vente ? `Offre pour ${j.nom}` : genre === 'pret' ? `Prêt de ${j.nom}` : `Recruter ${j.nom}`;

  if (signe) {
    const pret = o!.type === 'pret';
    return (
      <Modale titre={titre} fermer={fermer}>
        <Fete etat={e} j={j} fermer={fermer}
          titre={vente ? `${j.nom} est ${pret ? 'prêté' : 'vendu'} !` : pret ? `${j.nom} arrive en prêt !` : `${j.nom} a signé !`}
          detail={pret ? `Jusqu'à la fin de la saison${o!.montant ? ` · ${montant(o!.montant)}` : ''}.${o!.raison ? ` Pourquoi il a dit oui : ${o!.raison}.` : ''}`
            : vente ? `${montant(o!.montant)} dans les caisses.`
              : `${o!.montant ? `${montant(o!.montant)} · ` : ''}${montant(o!.salaire)}/an sur ${o!.duree} saison${o!.duree > 1 ? 's' : ''}.${o!.raison ? ` Pourquoi il a dit oui : ${o!.raison}.` : ''}`} />
      </Modale>
    );
  }

  const types: [TypeOffre, string][] = [['transfert', 'Transfert'], ['pret', 'Prêt'], ...(j.contrat?.clause ? [['clause', 'Clause'] as [TypeOffre, string]] : [])];
  const ferme = genre !== 'libre' && !mercatoOuvert(e.jour);

  const echange = (
    <div class="neg-echange">
      <Etapes noms={etapes} actuelle={etape} />
      <div class="neg-entete">
        {!vente && <CarteCompacte etat={e} j={j} />}
        <div class="neg-infos">
          {autreClub
            ? <div class="neg-club"><Ecusson club={autreClub} taille={30} /><div><small>{vente ? 'Club acheteur' : 'Club actuel'}</small><strong>{autreClub.nom}</strong></div></div>
            : <div class="neg-club"><div><small>Joueur libre</small><strong>Aucune indemnité</strong></div></div>}
          {autreClub && <BoutonClub id={autreClub.id} />}
          {!vente && <p class="muet">Valeur {montant(j.valeur)}</p>}
          {o?.type !== 'pret' && vente && <p class="muet">Son offre actuelle : <b>{montant(o!.montant)}</b></p>}
          {enDiscussion && !attend && !ferme && genre !== 'pret' && (
            <Patience nom={vente || phaseClub ? 'du club' : 'du joueur'} valeur={o?.patience ?? patienceMax(e)} max={patienceMax(e)} />
          )}
        </div>
      </div>
      {!o && types.length > 1 && j.clubId && <Onglets valeur={type} changer={(t) => { setType(t); setErreur(null); }} choix={types} />}
      <Discussion repliques={repliques} noms={noms} />
      {erreur && <p class="neg-erreur">{erreur}</p>}
      {rate && (
        <Echec fermer={fermer}
          titre={o!.statut === 'retiree' || (vente && o!.dialogue?.at(-1)?.qui === 'moi') ? 'Discussions arrêtées' : o!.statut === 'expiree' ? 'Offre expirée' : 'Pas d\'accord'}
          texte={o!.statut === 'refusee_joueur' ? `${j.nom} ne viendra pas${o!.raison ? ` : ${o!.raison}` : ''}.` : vente ? `${j.nom} reste chez toi.` : o!.statut === 'refusee' ? `${noms.club} garde ${j.nom}.` : undefined} />
      )}
      {accordVente && (
        <div class="accord">
          <Handshake size={30} />
          <div><strong>Accord avec {noms.club} !</strong><p>{o!.type === 'pret' ? 'Prêt accepté' : montant(o!.montant)}. {j.nom} donne sa réponse sous peu : avance le temps.</p></div>
          <button class="secondaire" onClick={fermer}>Fermer</button>
        </div>
      )}
      {enDiscussion && ferme && <Echec fermer={fermer} titre="Mercato fermé" texte="Les négociations reprendront en été (juillet-août) ou en janvier." />}
      {attend && !ferme && <Attente key={o!.statut} etat={e} o={o!} j={j} clubId={clubId} signaler={setErreur} fermer={fermer} />}
      {enDiscussion && !attend && !ferme && (
        vente
          ? <CommandesVente etat={e} o={o!} j={j} clubId={clubId} signaler={setErreur} />
          : phaseClub
            ? <CommandesClub key={o ? 'offre' : genre} etat={e} o={o} j={j} clubId={clubId} type={genre} signaler={setErreur} cree={setId} />
            : <CommandesJoueur key={o ? 'offre' : genre} etat={e} o={o} j={j} clubId={clubId} type={genre} signaler={setErreur} cree={setId} />
      )}
    </div>
  );

  return (
    <Modale titre={titre} fermer={fermer} large={vente}>
      {vente ? (
        <>
          <div class="neg-bascule">
            <Onglets valeur={vue} changer={setVue} choix={[['joueur', 'Mon joueur'], ['discussion', 'Négocier']]} />
          </div>
          <div class={`neg-colonnes voir-${vue}`}>
            <DossierJoueur etat={e} j={j} clubId={clubId} />
            {echange}
          </div>
          {vue === 'joueur' && enDiscussion && <button class="neg-vers jaune gros" onClick={() => setVue('discussion')}>Négocier avec {noms.club}</button>}
        </>
      ) : echange}
    </Modale>
  );
}

interface PropsCommandes {
  etat: EtatJeu; o: Offre | undefined; j: Joueur; clubId: string; type: TypeOffre;
  signaler: (m: string | null) => void; cree: (id: string) => void;
}

/** Dépose l'offre (si elle n'existe pas encore) puis envoie la proposition. */
function proposerAvecOffre(
  { o, signaler, cree }: PropsCommandes,
  nouvelle: Extract<Commande, { type: 'offre' }>['offre'],
  proposition: { montant?: number; salaire?: number; duree?: number; primeSignature?: number },
): void {
  let id = o?.id;
  if (!id) {
    const r = envoyer({ type: 'offre', offre: nouvelle }, signaler);
    if (!r.ok) return;
    id = (r.donnees as { offre: string }).offre;
    cree(id);
  }
  envoyer({ type: 'discuter', offre: id, action: 'proposer', ...proposition }, signaler);
}

/** Phase 1 d'un achat : le prix (ou les conditions du prêt) avec le club. */
function CommandesClub(props: PropsCommandes) {
  const { etat, o, j, clubId, type, signaler } = props;
  const pret = type === 'pret';
  const club = etat.clubs[clubId];
  const [prix, setPrix] = useState(o ? o.montant : pret ? 0 : arrondi(j.valeur));
  const [part, setPart] = useState(o?.pret?.partSalaire ?? 1);
  const [option, setOption] = useState(o?.pret?.optionAchat ?? 0);
  const [obligation, setObligation] = useState(o?.pret?.obligationAchat ?? false);
  const [temps, setTemps] = useState<TempsDeJeu>(o?.tempsDeJeu ?? tempsDeJeuProbable(etat, j, club));
  const b = budgets(etat, clubId, o?.id);
  const salaireCharge = pret ? (j.contrat?.salaire ?? 0) * part : o?.salaire ?? salaireDemande(etat, j, club);

  function proposer() {
    proposerAvecOffre(props, {
      joueur: j.id, type, montant: prix, salaire: salaireDemande(etat, j, club), duree: pret ? 1 : j.age >= 31 ? 2 : 4, tempsDeJeu: temps,
      pret: pret ? { partSalaire: part, optionAchat: option > 0 ? option : null, obligationAchat: option > 0 && obligation } : undefined,
    }, { montant: prix });
  }

  return (
    <div class="neg-commandes">
      {/* Les conditions d'un prêt sont fixées à l'envoi de l'offre. */}
      <ReglageMontant label={pret ? 'Indemnité de prêt (souvent 0)' : 'Mon offre'} valeur={prix} changer={setPrix}
        max={Math.max(j.valeur * (pret ? 0.5 : 3), (o?.contreMontant ?? 0) * 1.2, 1e6)}
        reference={pret ? ['Gratuit', 0] : ['Sa valeur', j.valeur]} />
      {pret && !o && (
        <>
          <Segments label="Part du salaire payée par ton club" valeur={part} changer={setPart} choix={[[0.25, '25 %'], [0.5, '50 %'], [0.75, '75 %'], [1, '100 %']]} />
          <details class="neg-plus">
            <summary>Option d'achat</summary>
            <ReglageMontant label="Option d'achat (0 = aucune)" valeur={option} changer={setOption} max={j.valeur * 3} reference={['Minimum', plancherOption(j)]} />
            <p class="muet petit-texte">Le club n'accepte pas d'option sous {montant(plancherOption(j))}{obligation ? ' · une obligation d\'achat est comptée dans ton argent engagé' : ''}.</p>
            {option > 0 && <label class="case"><input type="checkbox" checked={obligation} onChange={(ev) => setObligation((ev.target as HTMLInputElement).checked)} /> Obligation d'achat</label>}
          </details>
        </>
      )}
      {!o && (
        <label class="champ"><span>Rôle promis</span>
          <select value={temps} onChange={(ev) => setTemps((ev.target as HTMLSelectElement).value as TempsDeJeu)}>
            <option value="titulaire">Titulaire</option><option value="rotation">Rotation</option>
            <option value="remplacant">Remplaçant</option><option value="espoir">Jeune espoir</option>
          </select>
        </label>
      )}
      <BandeauBudget etat={etat} clubId={clubId} sauf={o?.id} apres={{ transferts: b.transferts - prix, salaires: b.salaires - salaireCharge }} />
      <div class="neg-actions">
        <button class="gros" onClick={proposer}><Send size={18} /> Proposer</button>
        {o && o.contreMontant !== null && !pret && (
          <button class="jaune gros" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'accepter' }, signaler)}><Check size={18} /> Accepter sa demande ({montant(o.contreMontant)})</button>
        )}
        {o && <button class="danger" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'abandonner' }, signaler)}><X size={16} /> Abandonner</button>}
      </div>
    </div>
  );
}

/** Phase 2 : le contrat avec le joueur. */
function CommandesJoueur(props: PropsCommandes) {
  const { etat, o, j, clubId, type, signaler } = props;
  const pret = type === 'pret';
  const club = etat.clubs[clubId];
  const demande = salaireDemande(etat, j, club);
  const [salaire, setSalaire] = useState(o?.contreSalaire ?? o?.salaire ?? demande);
  const [duree, setDuree] = useState(o?.duree ?? (j.age >= 31 ? 2 : 4));
  const [prime, setPrime] = useState(o?.primeSignature ?? 0);
  const b = budgets(etat, clubId, o?.id);
  const indemnite = o ? o.montant : type === 'clause' ? j.contrat?.clause ?? 0 : 0;
  const charge = pret ? (j.contrat?.salaire ?? 0) * (o?.pret?.partSalaire ?? 1) : salaire;

  function proposer() {
    proposerAvecOffre(props,
      { joueur: j.id, type, montant: indemnite, salaire, primeSignature: prime, duree, tempsDeJeu: tempsDeJeuProbable(etat, j, club) },
      pret ? {} : { salaire, duree, primeSignature: prime });
  }

  return (
    <div class="neg-commandes">
      {type === 'clause' && !o && <p>Tu paies la clause de <strong>{montant(indemnite)}</strong> : le club ne peut pas refuser.</p>}
      {!pret && (
        <>
          <ReglageMontant label="Salaire par an" valeur={salaire} changer={setSalaire}
            max={Math.max(demande * 3, (o?.contreSalaire ?? 0) * 1.3, 2e5)} reference={['Estimation', demande]} unite="/an" />
          <Segments label="Durée du contrat" valeur={duree} changer={setDuree} choix={DUREES} />
          <ReglageMontant label="Prime à la signature" valeur={prime} changer={setPrime}
            max={Math.max(demande * 3, 5e5, primeAttendue(etat, j, club) * 2)} pas={Math.max(10_000, arrondi(demande * 0.1), arrondi(primeAttendue(etat, j, club) * 0.1))}
            reference={primeAttendue(etat, j, club) ? ['Attendue', primeAttendue(etat, j, club)] : ['Aucune', 0]} />
          {primeAttendue(etat, j, club) > 0 && <p class="muet petit-texte">Joueur libre très demandé : il attend une prime d'environ {montant(primeAttendue(etat, j, club))} (ou autant en salaire sur la durée), et il prendra quelques jours pour choisir.</p>}
        </>
      )}
      <BandeauBudget etat={etat} clubId={clubId} sauf={o?.id} apres={{ transferts: b.transferts - indemnite - (pret ? 0 : prime), salaires: b.salaires - charge }} />
      <div class="neg-actions">
        <button class="gros" onClick={proposer}><Send size={18} /> {pret ? 'Proposer le prêt au joueur' : 'Proposer'}</button>
        {o && o.contreSalaire !== null && !pret && (
          <button class="jaune gros" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'accepter' }, signaler)}><Check size={18} /> Accepter sa demande ({montant(o.contreSalaire)})</button>
        )}
        {o && <button class="danger" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'abandonner' }, signaler)}><X size={16} /> Abandonner</button>}
      </div>
    </div>
  );
}

/** Vente : je demande un prix, j'accepte ou je refuse. */
function CommandesVente({ etat, o, j, clubId, signaler }: { etat: EtatJeu; o: Offre; j: Joueur; clubId: string; signaler: (m: string | null) => void }) {
  const pret = o.type === 'pret';
  const [prix, setPrix] = useState(arrondi(Math.max(j.valeur, o.montant * 1.15)));
  const b = budgets(etat, clubId);
  const salaire = (j.contrat?.salaire ?? 0) * (pret ? o.pret?.partSalaire ?? 1 : 1);
  return (
    <div class="neg-commandes">
      {!pret && (
        <ReglageMontant label="Mon prix" valeur={prix} changer={setPrix}
          max={Math.max(j.valeur * 3, o.montant * 2, 1e6)} reference={['Sa valeur', j.valeur]} />
      )}
      <BandeauBudget etat={etat} clubId={clubId} apres={{ transferts: b.transferts + (pret ? o.montant : prix), salaires: b.salaires + salaire }} />
      <div class="neg-actions">
        {!pret && <button class="gros" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'proposer', montant: prix }, signaler)}><Send size={18} /> Proposer mon prix</button>}
        <button class="jaune gros" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'accepter' }, signaler)}>
          <Check size={18} /> {pret ? 'Accepter le prêt' : `Accepter ${montant(o.montant)}`}
        </button>
        <button class="danger" onClick={() => envoyer({ type: 'discuter', offre: o.id, action: 'abandonner' }, signaler)}><X size={16} /> Refuser</button>
      </div>
    </div>
  );
}

// ───────────────────────── Prolongation de contrat ─────────────────────────

export function Prolongation({ joueurId, fermer }: { joueurId: string; fermer: () => void }) {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club!;
  const club = e.clubs[clubId];
  const j = e.joueurs[joueurId];
  // Salaire et fin du contrat avant la discussion.
  const [ancien] = useState(() => j.contrat?.salaire ?? 0);
  // jamais plus court que le contrat actuel
  const [minimum] = useState(() => Math.max(1, (j.contrat?.fin ?? e.saison) - e.saison));
  const [duree, setDuree] = useState(() => Math.min(5, Math.max(minimum, j.age >= 32 ? 1 : j.age >= 29 ? 2 : 3)));
  const demande = demandeProlongation(e, j, club, duree);
  const [salaire, setSalaire] = useState(() => Math.max(ancien, demande));
  const [repliques, setRepliques] = useState<Replique[]>([{ qui: 'joueur', texte: 'Vous vouliez parler de mon contrat ?' }]);
  const [contre, setContre] = useState<number | null>(null);
  const [fin, setFin] = useState<'signe' | 'refuse' | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = `Prolonger ${j.nom}`;

  function proposer(montantPropose: number) {
    setSalaire(montantPropose);
    const r = commande({ type: 'prolonger', joueur: j.id, salaire: montantPropose, duree }, true);
    const d = r.donnees as { type: 'accepte' | 'contre' | 'refuse'; salaire?: number; raison?: string; patience?: number } | undefined;
    const motif = d?.type === 'contre' && d.raison ? ` Ce qui me retient : ${d.raison}.` : '';
    if (!d) { setErreur(r.message); return; }
    setErreur(null);
    setRepliques((l) => [...l,
      { qui: 'moi', texte: `Nous te proposons ${montant(montantPropose)} par an sur ${duree} saison(s).` },
      { qui: 'joueur', texte: d.type === 'accepte' ? 'Ça me va, je signe !' : d.type === 'contre' ? `${montantPropose < d.salaire! * 0.7 ? "On est loin du compte. " : ''}Il me faudrait ${montant(d.salaire!)} par an.${motif}${d.patience === 1 ? ' Ce sera ma dernière proposition.' : ''}` : `Non. ${d.raison ?? ''}` },
    ]);
    setContre(d.type === 'contre' ? d.salaire! : null);
    if (d.type !== 'contre') setFin(d.type === 'accepte' ? 'signe' : 'refuse');
  }

  if (fin === 'signe') {
    return (
      <Modale titre={titre} fermer={fermer}>
        <Fete etat={e} j={j} fermer={fermer} titre={`${j.nom} prolonge !`}
          detail={`${montant(j.contrat?.salaire ?? salaire)}/an, jusqu'en ${(j.contrat?.fin ?? e.saison + duree) + 1}.`} />
      </Modale>
    );
  }

  const b = budgets(e, clubId);
  return (
    <Modale titre={titre} fermer={fermer}>
      <div class="neg-echange">
        <div class="neg-entete">
          <CarteCompacte etat={e} j={j} />
          <div class="neg-infos">
            <div class="neg-club"><Ecusson club={club} taille={30} /><div><small>Contrat actuel</small><strong>{montant(ancien)}/an</strong></div></div>
            <p class="muet">Jusqu'en {(j.contrat?.fin ?? e.saison) + 1}</p>
          </div>
        </div>
        <Discussion repliques={repliques} noms={{ club: club.nom, joueur: j.nom }} />
        {erreur && <p class="neg-erreur">{erreur}</p>}
        {fin === 'refuse' ? <Echec titre="Pas d'accord" texte={`${j.nom} ne veut plus discuter pour le moment.`} fermer={fermer} /> : (
          <div class="neg-commandes">
            <Patience nom="du joueur" valeur={j.patienceProlongation && j.patienceProlongation.jusqua > e.jour ? j.patienceProlongation.reste : patienceMax(e)} max={patienceMax(e)} />
            <ReglageMontant label="Salaire par an" valeur={salaire} changer={setSalaire}
              max={Math.max(demande * 3, ancien * 2, (contre ?? 0) * 1.3, 2e5)} reference={['Estimation', demande]} unite="/an" />
            <Segments label={`Nouveau contrat jusqu'en ${e.saison + duree + 1}`} valeur={duree} changer={setDuree} choix={DUREES.filter(([d]) => d >= minimum)} />
            <BandeauBudget etat={e} clubId={clubId} apres={{ transferts: b.transferts, salaires: b.salaires - (salaire - ancien) }} />
            <div class="neg-actions">
              <button class="gros" onClick={() => proposer(salaire)}><Send size={18} /> Proposer</button>
              {contre !== null && <button class="jaune gros" onClick={() => proposer(contre)}><Check size={18} /> Accepter sa demande ({montant(contre)})</button>}
              <button class="danger" onClick={fermer}><X size={16} /> Abandonner</button>
            </div>
          </div>
        )}
      </div>
    </Modale>
  );
}
