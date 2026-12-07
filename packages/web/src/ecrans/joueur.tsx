import { useState } from 'preact/hooks';
import { Ambulance, Coins, FilePen, PenLine, Search, Send, X } from 'lucide-preact';
import {
  estimation, mercatoOuvert, nationaliteFr, offreActive, resumeFinances, salaireDemande, tempsDeJeuProbable,
  type Club, type EtatJeu, type Joueur, type TempsDeJeu, type TypeOffre,
} from '@club-manager/engine';
import { afficherMessage, commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, ChampMontant, Forme, LIGNES, Modale, montant, NomClub, Note, Onglets, postes, Vide } from '../ui/commun';
import { iconesStatut } from '../ui/table-joueurs';
import { CarteJoueur } from '../ui/carte-joueur';
import { libelleStatut } from './mercato';

export function FicheJoueur({ id }: { id: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const j = e.joueurs[id];
  const monClubId = e.managers[MOI].club;
  const [modale, setModale] = useState<null | 'prolonger' | 'offre' | 'vente'>(null);
  if (!j) return <Vide>Ce joueur n'existe plus (retraite ?).</Vide>;
  const monClub = monClubId ? e.clubs[monClubId] : null;
  const mien = !!monClubId && (j.clubId === monClubId || j.pret?.clubPreteur === monClubId);
  const est = monClubId ? estimation(e, monClubId, j) : null;
  const mesOffres = monClubId ? e.offres.filter((o) => o.joueur === j.id && o.acheteur === monClubId) : [];
  const offreEnCours = mesOffres.find(offreActive);
  const moy = j.stats.matchs ? j.stats.sommeNotes / j.stats.matchs : 0;
  const coutSupervision = monClub ? 20_000 + 10_000 * monClub.installations.recrutement : 0;
  const indemnite = j.contrat ? (j.contrat.fin - e.saison + 1) * j.contrat.salaire * 0.5 : 0;

  return (
    <div class="pile">
      <section class="carte entete-joueur">
        <CarteJoueur etat={e} j={j} monClub={monClubId} grande />
        <div class="identite-joueur">
          <h1>{j.nomComplet || j.nom}</h1>
          <p>{LIGNES[j.ligne]} ({postes(j)}) · {j.age} ans · {nationaliteFr(j.nationalite)}</p>
          <p><NomClub etat={e} id={j.clubId} /> {j.pret && <small class="muet"> (prêté par {e.clubs[j.pret.clubPreteur]?.nom})</small>} {iconesStatut(e, j, monClubId)}</p>
        </div>
        <div class="valeur"><small>Valeur</small><strong>{montant(j.valeur)}</strong></div>
      </section>

      <div class="grille-2">
        <Carte titre="Potentiel">
          {est ? (
            <>
              <p class="gros-texte">{est.type === 'potentiel' ? `${est.min}${est.max !== est.min ? ` – ${est.max}` : ''}` : `${est.min} – ${est.max} dans 2 ans`}</p>
              <p class="muet">{est.type === 'potentiel' ? 'Note maximale estimée par tes recruteurs.' : 'Projection : le joueur a passé son pic.'}</p>
              <div class="jauge"><span>Connaissance</span><Barre valeur={est.connaissance} classe="b-bleu" /><strong>{Math.round(est.connaissance)} %</strong></div>
              {!mien && <button class="secondaire" onClick={() => commande({ type: 'superviser', joueur: j.id })}><Search size={16} class="ic" /> Superviser ({montant(coutSupervision)})</button>}
            </>
          ) : <p class="muet">—</p>}
        </Carte>

        <Carte titre="État">
          <div class="jauge"><span>Énergie</span><Barre valeur={j.energie} /><strong>{Math.round(j.energie)}</strong></div>
          <div class="jauge"><span>Moral</span><Barre valeur={j.moral} /><strong>{Math.round(j.moral)}</strong></div>
          <div class="jauge"><span>Temps de jeu</span><Barre valeur={j.tempsJeu * 100} classe="b-bleu" /><strong>{Math.round(j.tempsJeu * 100)} %</strong></div>
          <p>Forme : <Forme f={j.forme} /> {j.forme > 0.4 ? 'en forme' : j.forme < -0.4 ? 'en méforme' : 'normale'}</p>
          {j.blessure && j.blessure.jusqua > e.jour && <p class="rouge"><Ambulance size={16} class="ic" /> {j.blessure.libelle} — encore {j.blessure.jusqua - e.jour} jour(s)</p>}
          {j.historiqueBlessures.length > 0 && <p class="muet">{j.historiqueBlessures.length} blessure(s) dans sa carrière.</p>}
        </Carte>

        <Carte titre="Contrat">
          {j.contrat ? (
            <>
              <p>Jusqu'au 30 juin <strong>{j.contrat.fin + 1}</strong></p>
              {mien && <p>Salaire : <strong>{montant(j.contrat.salaire)}</strong> / an</p>}
              {j.contrat.clause && <p>Clause libératoire : <strong>{montant(j.contrat.clause)}</strong></p>}
            </>
          ) : <p>Libre de tout contrat{j.libreDepuis !== null ? (e.jour - j.libreDepuis < 1 ? " depuis aujourd'hui" : ` depuis ${e.jour - j.libreDepuis} jour${e.jour - j.libreDepuis > 1 ? 's' : ''}`) : ''}.</p>}
          {j.pret && <p class="muet">Prêt jusqu'au 30 juin{j.pret.optionAchat ? ` · option d'achat ${montant(j.pret.optionAchat)}${j.pret.obligationAchat ? ' (obligatoire)' : ''}` : ''}</p>}
        </Carte>

        <Carte titre={`Saison ${e.saison}-${(e.saison + 1) % 100}`}>
          <div class="resume-chiffres compact">
            <div><strong>{j.stats.matchs}</strong><small>matchs</small></div>
            <div><strong>{j.stats.buts}</strong><small>buts</small></div>
            <div><strong>{j.stats.passes}</strong><small>passes déc.</small></div>
            <div><strong>{moy ? moy.toFixed(2) : '–'}</strong><small>note moy.</small></div>
          </div>
        </Carte>
      </div>

      {mien && monClub && (
        <Carte titre="Actions">
          <div class="boutons-actions">
            {!j.pret && j.contrat && <button onClick={() => setModale('prolonger')}><PenLine size={16} class="ic" /> Prolonger</button>}
            {!j.pret && <button class="secondaire" onClick={() => j.enVente ? commande({ type: 'mettreEnVente', joueur: j.id, enVente: false }) : setModale('vente')}>{j.enVente ? <><X size={16} class="ic" /> Retirer de la vente</> : <><Coins size={16} class="ic" /> Mettre en vente</>}</button>}
            {!j.pret && <button class="secondaire" onClick={() => commande({ type: 'mettreEnPret', joueur: j.id, enPret: !j.enPret })}>{j.enPret ? <><X size={16} class="ic" /> Ne plus proposer au prêt</> : <><Send size={16} class="ic" /> Proposer au prêt</>}</button>}
            {j.pret && j.clubId === monClub.id && j.pret.optionAchat !== null && !j.pret.obligationAchat && (
              <button onClick={() => commande({ type: 'leverOption', joueur: j.id, lever: !j.pret!.optionLevee })}>{j.pret.optionLevee ? "Annuler la levée d'option" : `Lever l'option (${montant(j.pret.optionAchat)})`}</button>
            )}
            {!j.pret && j.clubId === monClub.id && (
              <button class="danger" onClick={() => { if (confirm(`Libérer ${j.nom} ? Indemnité : ${montant(indemnite)}. Il partira immédiatement.`)) commande({ type: 'liberer', joueur: j.id }); }}>Libérer</button>
            )}
          </div>
          {j.refusNegociationJusqua > e.jour && <p class="muet">{j.nom} ne veut plus discuter avant {j.refusNegociationJusqua - e.jour} jour(s).</p>}
        </Carte>
      )}

      {!mien && monClub && (
        <Carte titre="Recrutement">
          {offreEnCours ? (
            <p>Offre en cours : <strong>{libelleStatut(offreEnCours.statut)}</strong> — <a href="#/mercato/offres">voir mes offres →</a></p>
          ) : j.pret ? (
            <p class="muet">Joueur prêté : impossible de négocier avant la fin du prêt.</p>
          ) : (
            <>
              {!j.clubId ? <p>Joueur libre : aucune indemnité, seulement un salaire et une prime à la signature si tu veux. Recrutable à tout moment.</p> : !mercatoOuvert(e.jour) ? <p class="muet">Mercato fermé : tu pourras faire une offre en été (juillet-août) ou en janvier.</p> : !j.enVente && !j.enPret ? <p class="muet">Ce joueur n'est pas sur le marché : son club peut refuser ou réclamer bien plus que sa valeur.</p> : null}
              {(j.clubId === null || mercatoOuvert(e.jour)) && <button onClick={() => setModale('offre')}><FilePen size={16} class="ic" /> Faire une offre</button>}
            </>
          )}
          {mesOffres.filter((o) => !offreActive(o)).slice(-1).map((o) => <p class="muet" key={o.id}>Dernière offre : {libelleStatut(o.statut)}.</p>)}
        </Carte>
      )}

      {j.carriere.length > 0 && (
        <Carte titre="Carrière">
          <div class="table-defile">
            <table class="table">
              <thead><tr><th>Saison</th><th>Club</th><th class="num">M</th><th class="num">B</th><th class="num">P</th><th class="num">Moy.</th><th class="num">Note</th></tr></thead>
              <tbody>
                {[...j.carriere].reverse().map((c, i) => (
                  <tr key={i}>
                    <td>{c.saison}-{(c.saison + 1) % 100}</td>
                    <td><NomClub etat={e} id={c.clubId} court /></td>
                    <td class="num">{c.matchs}</td><td class="num">{c.buts}</td><td class="num">{c.passes}</td>
                    <td class="num">{c.matchs ? (c.sommeNotes / c.matchs).toFixed(2) : '–'}</td>
                    <td class="num">{Math.round(c.note)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Carte>
      )}

      {modale === 'prolonger' && monClub && <ModaleProlonger etat={e} j={j} club={monClub} fermer={() => setModale(null)} />}
      {modale === 'vente' && <ModaleVente j={j} fermer={() => setModale(null)} />}
      {modale === 'offre' && monClub && <ModaleOffre etat={e} j={j} club={monClub} fermer={() => setModale(null)} />}
    </div>
  );
}

function ModaleProlonger({ etat, j, club, fermer }: { etat: EtatJeu; j: Joueur; club: Club; fermer: () => void }) {
  const demande = salaireDemande(etat, j, club);
  const [salaire, setSalaire] = useState(Math.max(j.contrat?.salaire ?? 0, demande));
  const [duree, setDuree] = useState(j.age >= 32 ? 1 : j.age >= 29 ? 2 : 3);
  const [reponse, setReponse] = useState<string | null>(null);
  const fin = resumeFinances(etat, club);
  const hausse = salaire - (j.contrat?.salaire ?? 0);
  function proposer() {
    const r = commande({ type: 'prolonger', joueur: j.id, salaire, duree }, true);
    if (r.ok) { fermer(); afficherMessage(r.message, 'ok'); return; }
    const d = r.donnees as { type: string; salaire?: number } | undefined;
    if (d?.type === 'contre' && d.salaire) setSalaire(d.salaire);
    setReponse(r.message);
  }
  return (
    <Modale titre={`Prolonger ${j.nom}`} fermer={fermer}>
      <p>Salaire actuel : <strong>{montant(j.contrat?.salaire ?? 0)}</strong>/an · contrat jusqu'en {(j.contrat?.fin ?? etat.saison) + 1}</p>
      <p class="muet">Ton agent estime qu'il demandera environ {montant(demande)}/an.</p>
      <ChampMontant label="Salaire proposé (par an)" valeur={salaire} changer={setSalaire} pas={100_000} />
      <label class="champ"><span>Durée</span>
        <select value={duree} onChange={(ev) => setDuree(Number((ev.target as HTMLSelectElement).value))}>
          {[1, 2, 3, 4, 5].map((d) => <option value={d}>{d} saison{d > 1 ? 's' : ''} (jusqu'en {etat.saison + d + 1})</option>)}
        </select>
      </label>
      <p class={fin.margeSalariale - Math.max(0, hausse) < 0 ? 'rouge' : 'muet'}>Marge salariale après accord : {montant(fin.margeSalariale - Math.max(0, hausse))}</p>
      {reponse && <p class="reponse">{reponse}</p>}
      <div class="boutons"><button onClick={proposer}>Proposer</button><button class="secondaire" onClick={fermer}>Annuler</button></div>
    </Modale>
  );
}

function ModaleVente({ j, fermer }: { j: Joueur; fermer: () => void }) {
  const [prix, setPrix] = useState(Math.round(j.valeur / 1e5) * 1e5);
  return (
    <Modale titre={`Mettre ${j.nom} en vente`} fermer={fermer}>
      <p>Valeur estimée : <strong>{montant(j.valeur)}</strong>. Les clubs intéressés feront des offres pendant le mercato.</p>
      <ChampMontant label="Prix demandé" valeur={prix} changer={setPrix} />
      <div class="boutons">
        <button onClick={() => { commande({ type: 'mettreEnVente', joueur: j.id, enVente: true, prix }); fermer(); }}>Mettre en vente</button>
        <button class="secondaire" onClick={fermer}>Annuler</button>
      </div>
    </Modale>
  );
}

function ModaleOffre({ etat, j, club, fermer }: { etat: EtatJeu; j: Joueur; club: Club; fermer: () => void }) {
  const libre = !j.clubId;
  const [type, setType] = useState<TypeOffre>(libre ? 'libre' : 'transfert');
  const [montantOffre, setMontant] = useState(Math.round(j.valeur / 1e5) * 1e5);
  const [salaire, setSalaire] = useState(salaireDemande(etat, j, club));
  const [duree, setDuree] = useState(j.age >= 31 ? 2 : 4);
  const [temps, setTemps] = useState<TempsDeJeu>(tempsDeJeuProbable(etat, j, club));
  const [part, setPart] = useState(1);
  const [option, setOption] = useState(0);
  const [obligation, setObligation] = useState(false);
  const [prime, setPrime] = useState(0);
  const engage = etat.offres.filter((o) => o.acheteur === club.id && offreActive(o)).reduce((s, o) => s + o.montant, 0);
  const fin = resumeFinances(etat, club);
  const cout = type === 'clause' ? j.contrat?.clause ?? 0 : type === 'libre' ? 0 : montantOffre;
  const primeEnvoyee = type === 'pret' ? 0 : prime;

  function envoyer() {
    const r = commande({
      type: 'offre',
      offre: {
        joueur: j.id, type, montant: type === 'pret' ? montantOffre : cout, salaire, primeSignature: primeEnvoyee, duree: type === 'pret' ? 1 : duree, tempsDeJeu: temps,
        pret: type === 'pret' ? { partSalaire: part, optionAchat: option > 0 ? option : null, obligationAchat: option > 0 && obligation } : undefined,
      },
    });
    if (r.ok) fermer();
  }

  const types: [TypeOffre, string][] = libre ? [['libre', 'Contrat libre']] : [['transfert', 'Transfert'], ['pret', 'Prêt'], ...(j.contrat?.clause ? [['clause', 'Clause'] as [TypeOffre, string]] : [])];
  return (
    <Modale titre={`Offre pour ${j.nom}`} fermer={fermer}>
      <p class="muet">Valeur {montant(j.valeur)} · trésorerie {montant(club.finances.solde)}{engage ? ` (dont ${montant(engage)} déjà engagés)` : ''} · marge salariale {montant(fin.margeSalariale)}</p>
      {types.length > 1 && <Onglets valeur={type} changer={setType} choix={types} />}
      {libre && <p><strong>Joueur libre :</strong> aucune indemnité à payer. Tu lui proposes seulement un salaire et, si tu veux le convaincre, une prime à la signature.</p>}
      {type === 'transfert' && <ChampMontant label="Indemnité de transfert" valeur={montantOffre} changer={setMontant} />}
      {type === 'clause' && <p>Tu paies la clause libératoire : <strong>{montant(j.contrat!.clause!)}</strong>. Le club ne peut pas refuser, seul le joueur décide.</p>}
      {type === 'pret' && (
        <>
          <ChampMontant label="Indemnité de prêt (souvent 0)" valeur={montantOffre} changer={setMontant} />
          <label class="champ"><span>Part du salaire payée par ton club</span>
            <select value={part} onChange={(ev) => setPart(Number((ev.target as HTMLSelectElement).value))}>
              {[0.25, 0.5, 0.75, 1].map((p) => <option value={p}>{p * 100} %</option>)}
            </select>
          </label>
          <ChampMontant label="Option d'achat (0 = aucune)" valeur={option} changer={setOption} />
          {option > 0 && <label class="case"><input type="checkbox" checked={obligation} onChange={(ev) => setObligation((ev.target as HTMLInputElement).checked)} /> Obligation d'achat</label>}
        </>
      )}
      {type !== 'pret' && (
        <>
          <ChampMontant label="Salaire proposé (par an)" valeur={salaire} changer={setSalaire} />
          <ChampMontant label="Prime à la signature (0 = aucune)" valeur={prime} changer={setPrime} />
          <label class="champ"><span>Durée du contrat</span>
            <select value={duree} onChange={(ev) => setDuree(Number((ev.target as HTMLSelectElement).value))}>
              {[1, 2, 3, 4, 5].map((d) => <option value={d}>{d} saison{d > 1 ? 's' : ''}</option>)}
            </select>
          </label>
        </>
      )}
      <label class="champ"><span>Temps de jeu promis</span>
        <select value={temps} onChange={(ev) => setTemps((ev.target as HTMLSelectElement).value as TempsDeJeu)}>
          <option value="titulaire">Titulaire</option><option value="rotation">Rotation</option>
          <option value="remplacant">Remplaçant</option><option value="espoir">Jeune espoir</option>
        </select>
      </label>
      {type !== 'pret' && <p>Coût immédiat : <strong>{montant(cout + primeEnvoyee)}</strong>{primeEnvoyee > 0 ? ` (dont prime ${montant(primeEnvoyee)})` : ''}, puis {montant(salaire)}/an de salaire. Une prime rend l'offre plus attractive pour le joueur.</p>}
      <p class="muet">Les clubs et les joueurs répondent en 1 à 3 jours (clique sur « Continuer »). Le joueur compare aussi les autres offres.</p>
      <div class="boutons"><button onClick={envoyer}>Envoyer l'offre</button><button class="secondaire" onClick={fermer}>Annuler</button></div>
    </Modale>
  );
}
