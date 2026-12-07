import { useState } from 'preact/hooks';
import { Ambulance, Circle, CircleDot, FileText } from 'lucide-preact';
import {
  CHAMPIONNATS, finMercato, formaterDate, mercatoOuvert, offreActive, resumeFinances,
  type EtatJeu, type Joueur, type Ligne, type Offre, type StatutOffre,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Carte, ChampMontant, Ecusson, montant, NomClub, Note, Onglets, Vide } from '../ui/commun';
import { TableJoueurs } from '../ui/table-joueurs';
import { CarteJoueur } from '../ui/carte-joueur';
import { aller, lien } from '../ui/routeur';

type Onglet = 'recherche' | 'offres' | 'recues' | 'liste';

const STATUTS: Record<StatutOffre, string> = {
  attente_club: 'En attente du club', contre_club: 'Contre-proposition du club', attente_joueur: 'En attente du joueur',
  contre_joueur: 'Le joueur demande plus', acceptee_club: 'Acceptée par le club', refusee: 'Refusée par le club',
  expiree: 'Expirée', retiree: 'Retirée', conclue: 'Conclue', refusee_joueur: 'Refusée par le joueur',
};
export function libelleStatut(s: StatutOffre): string {
  return STATUTS[s];
}

export function Mercato({ onglet }: { onglet?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  const actif = (['recherche', 'offres', 'recues', 'liste'].includes(onglet ?? '') ? onglet : 'recherche') as Onglet;
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const club = e.clubs[clubId];
  const ouvert = mercatoOuvert(e.jour);
  const fin = finMercato(e.jour);
  const envoyees = e.offres.filter((o) => o.acheteur === clubId).sort((a, b) => b.creee - a.creee);
  const recues = e.offres.filter((o) => o.vendeur === clubId && offreActive(o));
  const engage = envoyees.filter(offreActive).reduce((s, o) => s + o.montant, 0);
  const finances = resumeFinances(e, club);

  return (
    <div class="pile">
      <div class="resume-chiffres">
        <div><strong><Circle size={12} class={`ic ${ouvert ? 'vert' : 'rouge'}`} fill="currentColor" /> {ouvert ? 'Ouvert' : 'Fermé'}</strong><small>{ouvert && fin !== null ? `jusqu'au ${formaterDate(fin)}` : 'libres : toute l\'année'}</small></div>
        <div><strong>{montant(club.finances.solde - engage)}</strong><small>disponible{engage ? ` (${montant(engage)} engagés)` : ''}</small></div>
        <div><strong class={finances.margeSalariale < 0 ? 'rouge' : ''}>{montant(finances.margeSalariale)}</strong><small>marge salariale / an</small></div>
      </div>
      <Onglets valeur={actif} changer={(o) => aller(`mercato/${o}`, true)} choix={[
        ['recherche', 'Recherche'], ['offres', `Mes offres (${envoyees.filter(offreActive).length})`],
        ['recues', `Reçues (${recues.length})`], ['liste', 'Ma liste'],
      ]} />
      {actif === 'recherche' && <Recherche etat={e} clubId={clubId} />}
      {actif === 'offres' && <ListeOffres etat={e} offres={envoyees} sens="envoyee" />}
      {actif === 'recues' && <ListeOffres etat={e} offres={recues} sens="recue" />}
      {actif === 'liste' && <MaListe etat={e} clubId={clubId} />}
    </div>
  );
}

function Recherche({ etat, clubId }: { etat: EtatJeu; clubId: string }) {
  const [ligne, setLigne] = useState<Ligne | 'tous'>('tous');
  const [ageMax, setAgeMax] = useState(40);
  const [noteMin, setNoteMin] = useState(65);
  const [noteMax, setNoteMax] = useState(99);
  const [valeurMax, setValeurMax] = useState(0);
  const [ligue, setLigue] = useState('toutes');
  const [statut, setStatut] = useState<'marche' | 'vente' | 'pret' | 'libres'>('marche');
  const [texte, setTexte] = useState('');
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
        <label class="champ"><span>Nom</span><input value={texte} placeholder="Rechercher…" onInput={(ev) => setTexte((ev.target as HTMLInputElement).value)} /></label>
        <label class="champ"><span>Poste</span>
          <select value={ligne} onChange={(ev) => setLigne((ev.target as HTMLSelectElement).value as Ligne | 'tous')}>
            <option value="tous">Tous</option><option value="G">Gardiens</option><option value="D">Défenseurs</option><option value="M">Milieux</option><option value="A">Attaquants</option>
          </select>
        </label>
        <label class="champ"><span>Âge max : {ageMax}</span><input type="range" min={16} max={40} value={ageMax} onInput={(ev) => setAgeMax(Number((ev.target as HTMLInputElement).value))} /></label>
        <label class="champ"><span>Note min : {noteMin}</span><input type="range" min={40} max={99} value={noteMin} onInput={(ev) => { const v = Number((ev.target as HTMLInputElement).value); setNoteMin(v); if (v > noteMax) setNoteMax(v); }} /></label>
        <label class="champ"><span>Note max : {noteMax}</span><input type="range" min={40} max={99} value={noteMax} onInput={(ev) => { const v = Number((ev.target as HTMLInputElement).value); setNoteMax(v); if (v < noteMin) setNoteMin(v); }} /></label>
        <label class="champ"><span>Valeur max</span>
          <select value={valeurMax} onChange={(ev) => setValeurMax(Number((ev.target as HTMLSelectElement).value))}>
            <option value={0}>Sans limite</option>
            {[1e6, 3e6, 5e6, 10e6, 20e6, 35e6, 50e6, 80e6].map((v) => <option value={v}>{montant(v)}</option>)}
          </select>
        </label>
        <label class="champ"><span>Championnat</span>
          <select value={ligue} onChange={(ev) => setLigue((ev.target as HTMLSelectElement).value)}>
            <option value="toutes">Tous</option>
            {Object.entries(CHAMPIONNATS).map(([id, c]) => <option value={id}>{c.nom}</option>)}
            <option value="europe">Autres clubs européens</option>
          </select>
        </label>
        <label class="champ"><span>Statut</span>
          <select value={statut} onChange={(ev) => setStatut((ev.target as HTMLSelectElement).value as typeof statut)}>
            <option value="marche">Tout le marché</option><option value="vente">À vendre</option>
            <option value="pret">À prêter</option><option value="libres">Libres (sans indemnité)</option>
          </select>
        </label>
      </div>
      <p class="muet">{res.length} joueur(s) sur le marché. Un joueur qui n'y est pas se contacte depuis la page de son club (Compétitions → club → fiche du joueur).</p>
      <TableJoueurs etat={etat} joueurs={res} options={{ monClub: clubId, club: true, limite: 150, triNote: true, demandePour: clubId }} />
    </Carte>
  );
}

function ListeOffres({ etat, offres, sens }: { etat: EtatJeu; offres: Offre[]; sens: 'envoyee' | 'recue' }) {
  if (!offres.length) return <Vide>{sens === 'envoyee' ? "Tu n'as pas encore fait d'offre. Ouvre la fiche d'un joueur pour en faire une." : "Aucune offre reçue pour l'instant."}</Vide>;
  return (
    <div class="pile">
      {offres.map((o) => <CarteOffre key={o.id} etat={etat} o={o} sens={sens} />)}
    </div>
  );
}

function CarteOffre({ etat, o, sens }: { etat: EtatJeu; o: Offre; sens: 'envoyee' | 'recue' }) {
  const j = etat.joueurs[o.joueur];
  const [montantContre, setMontantContre] = useState(o.contreMontant ?? Math.round(o.montant * 1.2 / 1e5) * 1e5);
  const [salaire, setSalaire] = useState(o.contreSalaire ?? o.salaire);
  const [contre, setContre] = useState(false);
  const active = offreActive(o);
  const type = o.type === 'pret' ? 'Prêt' : o.type === 'libre' ? 'Joueur libre' : o.type === 'clause' ? 'Clause libératoire' : 'Transfert';
  return (
    <Carte classe={active && (o.statut === 'contre_club' || o.statut === 'contre_joueur' || (sens === 'recue' && o.statut === 'attente_club')) ? 'alerte' : ''}>
      <div class="offre-grille">
        {j && <CarteJoueur etat={etat} j={j} monClub={MOI_CLUB(etat)} onClick={() => aller(`joueur/${j.id}`)} />}
        <div class="offre-detail">
          <div class="entete-offre">
            <span class="offre-type">{type}</span>
            {(() => { const id = sens === 'envoyee' ? o.vendeur : o.acheteur; return id ? <span class="offre-club">{sens === 'envoyee' ? 'Vendeur' : 'Acheteur'} : <Ecusson club={etat.clubs[id]} taille={20} /> <NomClub etat={etat} id={id} /></span> : null; })()}
            <span class={`statut-offre s-${o.statut}`}>{libelleStatut(o.statut)}</span>
          </div>
          {o.type !== 'libre' && o.type !== 'pret' && j && <JaugePrix montant={o.montant} valeur={j.valeur} />}
          {o.type === 'pret' && <p class="offre-montant">{Math.round((o.pret?.partSalaire ?? 1) * 100)} % du salaire pris en charge{o.pret?.optionAchat ? <small> · option d'achat {montant(o.pret.optionAchat)}</small> : null}</p>}
          {j && <FaitsJoueur etat={etat} j={j} />}
          {o.type !== 'pret' && <p class="muet petit-texte">Contrat proposé : {montant(o.salaire)}/an{o.primeSignature ? ` · prime ${montant(o.primeSignature)}` : ''} · {o.duree} saison(s)</p>}
          <details class="journal-offre"><summary>Historique</summary><ul class="journal">{o.journal.slice(-6).map((l, i) => <li key={i}><small class="muet">{formaterDate(l.jour)}</small> {l.texte}</li>)}</ul></details>
        </div>
      </div>

      {active && sens === 'envoyee' && o.statut === 'contre_club' && (
        <div class="actions-offre">
          <p>Le club demande <strong>{montant(o.contreMontant!)}</strong>.</p>
          <div class="boutons">
            <button onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'accepter' })}>Accepter</button>
            <button class="secondaire" onClick={() => setContre(!contre)}>Proposer un autre montant</button>
            <button class="danger" onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'refuser' })}>Abandonner</button>
          </div>
          {contre && <div class="contre"><ChampMontant label="Nouveau montant" valeur={montantContre} changer={setMontantContre} /><button onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'contre', montant: montantContre })}>Envoyer</button></div>}
        </div>
      )}
      {active && sens === 'envoyee' && o.statut === 'contre_joueur' && (
        <div class="actions-offre">
          <p>{j?.nom} demande <strong>{montant(o.contreSalaire!)}</strong>/an.</p>
          <div class="boutons">
            <button onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'accepter' })}>Accepter</button>
            <button class="secondaire" onClick={() => setContre(!contre)}>Proposer un autre salaire</button>
            <button class="danger" onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'refuser' })}>Abandonner</button>
          </div>
          {contre && <div class="contre"><ChampMontant label="Nouveau salaire (par an)" valeur={salaire} changer={setSalaire} /><button onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'contre', salaire })}>Envoyer</button></div>}
        </div>
      )}
      {active && sens === 'envoyee' && (o.statut === 'attente_club' || o.statut === 'attente_joueur') && (
        <button class="secondaire petit" onClick={() => commande({ type: 'retirerOffre', offre: o.id })}>Retirer l'offre</button>
      )}
      {active && sens === 'recue' && o.statut === 'attente_club' && (
        <div class="actions-offre">
          <p class="muet">Réponds avant le {formaterDate(o.decision)}, sinon l'offre expire.</p>
          <div class="boutons">
            <button onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'accepter' })}>Accepter</button>
            <button class="secondaire" onClick={() => setContre(!contre)}>Contre-proposition</button>
            <button class="danger" onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'refuser' })}>Refuser</button>
          </div>
          {contre && <div class="contre"><ChampMontant label="Montant demandé" valeur={montantContre} changer={setMontantContre} /><button onClick={() => commande({ type: 'repondreOffre', offre: o.id, reponse: 'contre', montant: montantContre })}>Envoyer</button></div>}
        </div>
      )}
    </Carte>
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

const MOI_CLUB = (etat: EtatJeu) => etat.managers[MOI].club;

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
  const role = !club ? null : club.tactique.titulaires.includes(j.id) ? ['Titulaire', 'vert'] : club.tactique.remplacants.includes(j.id) ? ['Remplaçant', 'orange'] : ['Hors groupe', 'gris'];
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
