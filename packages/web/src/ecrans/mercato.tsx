import { roleDans } from '../ui/aides';
import { useState } from 'preact/hooks';
import { Ambulance, Circle, CircleDot, FileText, Hourglass, MessagesSquare, Minus, Plus, RotateCcw } from 'lucide-preact';
import {
  CHAMPIONNATS, finMercato, formaterDate, mercatoOuvert, offreActive,
  type EtatJeu, type Joueur, type Ligne, type Offre, type StatutOffre,
} from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, Ecusson, montant, NomClub, Note, Onglets, Vide } from '../ui/commun';
import { BandeauBudget, concurrents, delaiReponse, Negociation } from '../ui/negociation';
import { TableJoueurs } from '../ui/table-joueurs';
import { CarteJoueur } from '../ui/carte-joueur';
import { aller, lien } from '../ui/routeur';
import { Recruteurs } from './scouting';

type Onglet = 'recherche' | 'offres' | 'recues' | 'liste' | 'recruteurs';

const STATUTS: Record<StatutOffre, string> = {
  attente_club: 'En attente du club', contre_club: 'Contre-proposition du club', attente_joueur: 'En attente du joueur',
  contre_joueur: 'Le joueur demande plus', acceptee_club: 'Acceptée par le club', refusee: 'Refusée par le club',
  expiree: 'Expirée', retiree: 'Retirée', conclue: 'Conclue', refusee_joueur: 'Refusée par le joueur',
};
export function libelleStatut(s: StatutOffre, reflexion?: boolean): string {
  if (reflexion && s === 'attente_club') return 'Le club réfléchit';
  if (reflexion && s === 'attente_joueur') return 'Le joueur réfléchit';
  return STATUTS[s];
}

export function Mercato({ onglet }: { onglet?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  const actif = (['recherche', 'offres', 'recues', 'liste', 'recruteurs'].includes(onglet ?? '') ? onglet : 'recherche') as Onglet;
  // La fenêtre de négociation reste ouverte même quand l'offre quitte la liste (signature, refus).
  const [ouverte, setOuverte] = useState<{ offre: string; joueur: string } | null>(null);
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const ouvert = mercatoOuvert(e.jour);
  const fin = finMercato(e.jour);
  const envoyees = e.offres.filter((o) => o.acheteur === clubId).sort((a, b) => b.creee - a.creee);
  const recues = e.offres.filter((o) => o.vendeur === clubId && offreActive(o));
  const ouvrir = (o: Offre) => setOuverte({ offre: o.id, joueur: o.joueur });

  return (
    <div class="pile">
      <BandeauBudget etat={e} clubId={clubId}>
        <div class="budget">
          <small>Mercato</small>
          <strong><Circle size={12} class={`ic ${ouvert ? 'vert' : 'rouge'}`} fill="currentColor" /> {ouvert ? 'Ouvert' : 'Fermé'}</strong>
          <span class="muet">{ouvert && fin !== null ? `jusqu'au ${formaterDate(fin)}` : 'libres : toute l\'année'}</span>
        </div>
      </BandeauBudget>
      <Onglets valeur={actif} changer={(o) => aller(`mercato/${o}`, true)} choix={[
        ['recherche', 'Recherche'], ['offres', `Mes offres (${envoyees.filter(offreActive).length})`],
        ['recues', `Reçues (${recues.length})`], ['liste', 'Ma liste'], ['recruteurs', 'Recruteurs'],
      ]} />
      {actif === 'recherche' && <Recherche etat={e} clubId={clubId} />}
      {actif === 'offres' && <ListeOffres etat={e} offres={envoyees} sens="envoyee" ouvrir={ouvrir} />}
      {actif === 'recues' && <ListeOffres etat={e} offres={recues} sens="recue" ouvrir={ouvrir} />}
      {actif === 'liste' && <MaListe etat={e} clubId={clubId} />}
      {actif === 'recruteurs' && <Recruteurs etat={e} clubId={clubId} />}
      {ouverte && <Negociation key={ouverte.offre} joueurId={ouverte.joueur} offreId={ouverte.offre} fermer={() => setOuverte(null)} />}
    </div>
  );
}

/** Positions du curseur « Valeur max » : crans fins en bas, larges en haut ; au bout, sans limite. */
const PALIERS: number[] = [];
for (const [jusqua, pas] of [[2e6, 1e5], [10e6, 5e5], [50e6, 1e6], [250e6, 5e6]]) {
  for (let v = (PALIERS.at(-1) ?? 0) + pas; v <= jusqua; v += pas) PALIERS.push(v);
}

interface Filtres {
  ligne: Ligne | 'tous'; ageMax: number; noteMin: number; noteMax: number;
  /** 0 = sans limite */
  valeurMax: number;
  ligue: string; statut: 'marche' | 'vente' | 'pret' | 'libres'; texte: string;
}
const FILTRES_DEFAUT: Filtres = { ligne: 'tous', ageMax: 40, noteMin: 65, noteMax: 99, valeurMax: 0, ligue: 'toutes', statut: 'marche', texte: '' };
const CLE_FILTRES = 'cm-filtres-marche';

function lireFiltres(): Filtres {
  try {
    const lu = JSON.parse(localStorage.getItem(CLE_FILTRES) ?? '{}') as Partial<Filtres>;
    return { ...FILTRES_DEFAUT, ...lu };
  } catch {
    return FILTRES_DEFAUT;
  }
}

function CurseurValeur({ valeur, changer }: { valeur: number; changer: (v: number) => void }) {
  const trouve = PALIERS.findIndex((p) => p >= valeur);
  const position = valeur <= 0 || trouve < 0 ? PALIERS.length : trouve;
  const placer = (i: number) => changer(i >= PALIERS.length ? 0 : PALIERS[Math.max(0, i)]);
  return (
    <div class="champ filtre-valeur">
      <span>Valeur max : <b>{valeur > 0 ? montant(valeur) : 'sans limite'}</b></span>
      <div>
        <button type="button" class="secondaire petit" aria-label="Baisser la valeur max" disabled={position === 0} onClick={() => placer(position - 1)}><Minus size={16} /></button>
        <input type="range" min={0} max={PALIERS.length} value={position} aria-label="Valeur max" onInput={(ev) => placer(Number((ev.target as HTMLInputElement).value))} />
        <button type="button" class="secondaire petit" aria-label="Monter la valeur max" disabled={position === PALIERS.length} onClick={() => placer(position + 1)}><Plus size={16} /></button>
      </div>
    </div>
  );
}

function Recherche({ etat, clubId }: { etat: EtatJeu; clubId: string }) {
  const [filtres, setFiltres] = useState(lireFiltres);
  const { ligne, ageMax, noteMin, noteMax, valeurMax, ligue, statut, texte } = filtres;
  const regler = (partiel: Partial<Filtres>) => {
    const neufs = { ...filtres, ...partiel };
    setFiltres(neufs);
    try { localStorage.setItem(CLE_FILTRES, JSON.stringify(neufs)); } catch { /* navigation privée */ }
  };
  const t = texte.trim().toLowerCase();
  const res = Object.values(etat.joueurs).filter((j) => {
    if (j.clubId === clubId || j.pret?.clubPreteur === clubId) return false;
    // Seuls les joueurs mis sur le marché et les joueurs libres apparaissent ici.
    if (j.pret) return false;
    const libre = !j.clubId;
    if (statut === 'marche' && !(libre || j.enVente || j.enPret)) return false;
    if (statut === 'vente' && !j.enVente) return false;
    if (statut === 'pret' && !j.enPret) return false;
    if (statut === 'libres' && !libre) return false;
    if (ligne !== 'tous' && j.ligne !== ligne) return false;
    if (j.age > ageMax || Math.round(j.note) < noteMin || Math.round(j.note) > noteMax) return false;
    if (valeurMax > 0 && j.valeur > valeurMax) return false;
    if (t && !j.nom.toLowerCase().includes(t) && !j.nomComplet.toLowerCase().includes(t)) return false;
    if (ligue !== 'toutes') {
      const c = j.clubId ? etat.clubs[j.clubId] : null;
      if (ligue === 'europe' ? c?.ligue !== null || !c : c?.ligue !== ligue) return false;
    }
    return true;
  });
  return (
    <Carte>
      <div class="filtres">
        <label class="champ"><span>Nom</span><input value={texte} placeholder="Rechercher…" onInput={(ev) => regler({ texte: (ev.target as HTMLInputElement).value })} /></label>
        <label class="champ"><span>Poste</span>
          <select value={ligne} onChange={(ev) => regler({ ligne: (ev.target as HTMLSelectElement).value as Ligne | 'tous' })}>
            <option value="tous">Tous</option><option value="G">Gardiens</option><option value="D">Défenseurs</option><option value="M">Milieux</option><option value="A">Attaquants</option>
          </select>
        </label>
        <label class="champ"><span>Âge max : {ageMax}</span><input type="range" min={16} max={40} value={ageMax} onInput={(ev) => regler({ ageMax: Number((ev.target as HTMLInputElement).value) })} /></label>
        <label class="champ"><span>Note min : {noteMin}</span><input type="range" min={40} max={99} value={noteMin} onInput={(ev) => { const v = Number((ev.target as HTMLInputElement).value); regler({ noteMin: v, noteMax: Math.max(v, noteMax) }); }} /></label>
        <label class="champ"><span>Note max : {noteMax}</span><input type="range" min={40} max={99} value={noteMax} onInput={(ev) => { const v = Number((ev.target as HTMLInputElement).value); regler({ noteMax: v, noteMin: Math.min(v, noteMin) }); }} /></label>
        <CurseurValeur valeur={valeurMax} changer={(v) => regler({ valeurMax: v })} />
        <label class="champ"><span>Championnat</span>
          <select value={ligue} onChange={(ev) => regler({ ligue: (ev.target as HTMLSelectElement).value })}>
            <option value="toutes">Tous</option>
            {Object.entries(CHAMPIONNATS).map(([id, c]) => <option value={id}>{c.nom}</option>)}
            <option value="europe">Autres clubs européens</option>
          </select>
        </label>
        <label class="champ"><span>Statut</span>
          <select value={statut} onChange={(ev) => regler({ statut: (ev.target as HTMLSelectElement).value as Filtres['statut'] })}>
            <option value="marche">Tout le marché</option><option value="vente">À vendre</option>
            <option value="pret">À prêter</option><option value="libres">Libres (sans indemnité)</option>
          </select>
        </label>
      </div>
      <button type="button" class="secondaire petit" onClick={() => regler(FILTRES_DEFAUT)}><RotateCcw size={15} /> Réinitialiser</button>
      <p class="muet">{res.length} joueur(s) sur le marché. Un joueur qui n'y est pas se contacte depuis la page de son club (Compétitions → club → fiche du joueur).</p>
      <TableJoueurs etat={etat} joueurs={res} options={{ monClub: clubId, club: true, limite: 150, triNote: true, demandePour: clubId }} />
    </Carte>
  );
}

function ListeOffres({ etat, offres, sens, ouvrir }: { etat: EtatJeu; offres: Offre[]; sens: 'envoyee' | 'recue'; ouvrir: (o: Offre) => void }) {
  if (!offres.length) return <Vide>{sens === 'envoyee' ? "Tu n'as pas encore fait d'offre. Ouvre la fiche d'un joueur pour en faire une." : "Aucune offre reçue pour l'instant."}</Vide>;
  return (
    <div class="pile">
      {offres.map((o) => <CarteOffre key={o.id} etat={etat} o={o} sens={sens} ouvrir={() => ouvrir(o)} />)}
    </div>
  );
}

function CarteOffre({ etat, o, sens, ouvrir }: { etat: EtatJeu; o: Offre; sens: 'envoyee' | 'recue'; ouvrir: () => void }) {
  const j = etat.joueurs[o.joueur];
  const type = o.type === 'pret' ? 'Prêt' : o.type === 'libre' ? 'Joueur libre' : o.type === 'clause' ? 'Clause libératoire' : 'Transfert';
  const autre = sens === 'envoyee' ? o.vendeur : o.acheteur;
  // Une réponse est possible : offre envoyée en cours, ou offre reçue pas encore tranchée.
  const attend = sens === 'envoyee' && offreActive(o) && !!o.reflexion;
  const aMoi = offreActive(o) && !attend && (sens === 'envoyee' || o.statut === 'attente_club' || o.statut === 'contre_club');
  const rivaux = attend && o.statut === 'attente_joueur' ? concurrents(etat, o) : [];
  if (!j) return null;
  return (
    <section class={`carte offre-cliquable ${aMoi ? 'alerte' : ''}`} role="button" tabIndex={0} onClick={ouvrir}
      onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ouvrir(); } }}>
      <div class="offre-grille">
        <CarteJoueur etat={etat} j={j} monClub={etat.managers[MOI].club} />
        <div class="offre-detail">
          <div class="entete-offre">
            <span class="offre-type">{type}</span>
            {autre && <span class="offre-club">{sens === 'envoyee' ? 'Vendeur' : 'Acheteur'} : <NomClub etat={etat} id={autre} lienActif={false} /></span>}
            <span class={`statut-offre s-${o.statut}`}>{libelleStatut(o.statut, o.reflexion)}</span>
          </div>
          {o.type !== 'libre' && o.type !== 'pret' && <JaugePrix montant={o.montant} valeur={j.valeur} />}
          {o.type === 'pret' && <p class="offre-montant">{Math.round((o.pret?.partSalaire ?? 1) * 100)} % du salaire pris en charge{o.pret?.optionAchat ? <small> · option d'achat {montant(o.pret.optionAchat)}</small> : null}</p>}
          {attend && (
            <div class="offre-attente">
              <Hourglass size={18} class="ic" />
              <span><b>Réponse le {formaterDate(o.decision)}</b> ({delaiReponse(o.decision - etat.jour)})</span>
              {rivaux.length > 0 && (
                <span class="offre-rivaux">En course avec toi :
                  {rivaux.map((r) => <span key={r.id} title={etat.clubs[r.acheteur].nom}><Ecusson club={etat.clubs[r.acheteur]} taille={22} /></span>)}
                </span>
              )}
            </div>
          )}
          <FaitsJoueur etat={etat} j={j} />
          {aMoi && sens === 'recue' && <p class="muet petit-texte">Réponds avant le {formaterDate(o.decision)}, sinon l'offre expire.</p>}
          <button type="button" class={aMoi ? 'offre-bouton' : 'offre-bouton secondaire'} tabIndex={-1}>
            <MessagesSquare size={17} /> {attend ? 'Voir le dossier' : !aMoi ? 'Voir la discussion' : sens === 'recue' ? 'Voir et négocier' : 'Reprendre la discussion'}
          </button>
        </div>
      </div>
    </section>
  );
}

function MaListe({ etat, clubId }: { etat: EtatJeu; clubId: string }) {
  const liste = Object.values(etat.joueurs).filter((j) => j.clubId === clubId && (j.enVente || j.enPret));
  if (!liste.length) return <Vide>Aucun joueur sur ta liste. Depuis la fiche d'un joueur : « Mettre en vente » ou « Proposer au prêt ».</Vide>;
  return (
    <Carte>
      <ul class="liste-simple">
        {liste.map((j) => (
          <li key={j.id}>
            <a href={lien(`joueur/${j.id}`)}><Ecusson club={etat.clubs[clubId]} taille={16} /> <Note n={j.note} petit /> {j.nom}</a>
            <span class="muet">{j.enVente ? `À vendre${j.prixVente ? ` : ${montant(j.prixVente)}` : ''}` : ''}{j.enVente && j.enPret ? ' · ' : ''}{j.enPret ? 'Proposé au prêt' : ''}</span>
          </li>
        ))}
      </ul>
    </Carte>
  );
}

/** Montant de l'offre comparé à la valeur du joueur, en couleur. */
function JaugePrix({ montant: m, valeur }: { montant: number; valeur: number }) {
  const ratio = valeur > 0 ? m / valeur : 1;
  const classe = ratio >= 1 ? 'bon' : ratio >= 0.8 ? 'moyen' : 'faible';
  return (
    <div class={`jauge-prix ${classe}`}>
      <div class="jp-chiffres"><strong>{montant(m)}</strong><span>{Math.round(ratio * 100)} % de sa valeur ({montant(valeur)})</span></div>
      <div class="jp-barre"><div style={{ width: `${Math.min(100, ratio * 66)}%` }} /><i style={{ left: '66%' }} /></div>
    </div>
  );
}

/** Ce qu'il faut savoir d'un joueur pour décider : rôle, saison, contrat. */
function FaitsJoueur({ etat, j }: { etat: EtatJeu; j: Joueur }) {
  const club = j.clubId ? etat.clubs[j.clubId] : null;
  const role = club ? roleDans(etat, club, j.id) : null;
  const s = j.stats;
  const moyenne = s.matchs ? (s.sommeNotes / s.matchs).toFixed(1) : null;
  return (
    <div class="faits-joueur">
      {role && <span class={`info ${role[1]}`}>{role[0]}</span>}
      <span class="info">{j.age} ans</span>
      <span class="info">{s.matchs} match{s.matchs > 1 ? 's' : ''} · <CircleDot size={14} class="ic" /> {s.buts} but{s.buts > 1 ? 's' : ''} · {s.passes} passe{s.passes > 1 ? 's' : ''} déc.{moyenne ? ` · moy. ${moyenne}` : ''}</span>
      {j.contrat && <span class="info"><FileText size={14} class="ic" /> jusqu'en {j.contrat.fin + 1} · {montant(j.contrat.salaire)}/an</span>}
      {j.blessure && <span class="info rouge"><Ambulance size={14} class="ic" /> blessé</span>}
    </div>
  );
}
