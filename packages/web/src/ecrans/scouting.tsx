/** Recruteurs : embauche, missions, rapports et joueurs suivis (onglet du mercato). */
import { useState } from 'preact/hooks';
import { Binoculars, Star, StarOff, UserMinus, UserPlus, X } from 'lucide-preact';
import {
  coutMensuel, etatScouting, ficheEstimee, formaterDate, infoNiveau, maxRecruteurs, nationaliteFr, NIVEAUX_RECRUTEUR, SEMAINES_MAX, SEMAINES_MIN,
  type EtatJeu, type Joueur, type Ligne, type MissionScouting,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, LIGNES, montant, Note, Vide } from '../ui/commun';
import { lien } from '../ui/routeur';

function LigneJoueur({ etat, clubId, j, suivi }: { etat: EtatJeu; clubId: string; j: Joueur; suivi: boolean }) {
  const f = ficheEstimee(etat, clubId, j);
  return (
    <li class="rec-joueur">
      <a class="rec-nom" href={lien(`joueur/${j.id}`)}>
        <Note n={(f.noteMin + f.noteMax) / 2} petit />
        <span><strong>{j.nom}</strong><small class="muet">{j.postes[0] ?? j.ligne} · {j.age} ans · {j.clubId ? etat.clubs[j.clubId]?.court : 'libre'}</small></span>
      </a>
      <span class="rec-fourchettes">
        <small class="muet">Note</small><strong>{f.noteMin === f.noteMax ? f.noteMin : `${f.noteMin} – ${f.noteMax}`}</strong>
        <small class="muet">Potentiel</small><strong>{f.potMin === f.potMax ? f.potMin : `${f.potMin} – ${f.potMax}`}</strong>
      </span>
      <button class="icone" title={suivi ? 'Ne plus suivre' : 'Suivre ce joueur'} onClick={() => commande({ type: 'suivreJoueur', joueur: j.id, suivre: !suivi }, true)}>
        {suivi ? <Star size={18} fill="currentColor" /> : <StarOff size={18} />}
      </button>
    </li>
  );
}

function NouvelleMission({ etat, recruteur, fermer }: { etat: EtatJeu; recruteur: string; fermer: () => void }) {
  const [type, setType] = useState<'pays' | 'ligue' | 'profil'>('ligue');
  const [pays, setPays] = useState('France');
  const [ligue, setLigue] = useState('L1');
  const [ligne, setLigne] = useState<Ligne | ''>('');
  const [ageMax, setAgeMax] = useState(21);
  const [valeurMax, setValeurMax] = useState(20);
  const [semaines, setSemaines] = useState(4);
  const compte: Record<string, number> = {};
  for (const j of Object.values(etat.joueurs)) compte[j.nationalite] = (compte[j.nationalite] ?? 0) + 1;
  const listePays = Object.keys(compte).filter((p) => compte[p] >= 15).sort((a, b) => nationaliteFr(a).localeCompare(nationaliteFr(b), 'fr'));
  const ligues = Object.values(etat.competitions).filter((c) => c.type === 'championnat');
  function lancer() {
    const cible: MissionScouting['cible'] = type === 'pays' ? { type, valeur: pays } : type === 'ligue' ? { type, valeur: ligue } : { type, ligne: ligne || undefined, ageMax, valeurMax: valeurMax * 1e6 };
    const r = commande({ type: 'missionScouting', mission: { recruteur, cible, semaines } });
    if (r.ok) fermer();
  }
  return (
    <div class="rec-formulaire">
      <div class="onglets" role="tablist">
        {([['ligue', 'Championnat'], ['pays', 'Pays'], ['profil', 'Profil']] as const).map(([v, l]) => (
          <button key={v} role="tab" aria-selected={type === v} class={type === v ? 'actif' : ''} onClick={() => setType(v)}>{l}</button>
        ))}
      </div>
      {type === 'pays' && (
        <label class="champ"><span>Nationalité des joueurs</span>
          <select value={pays} onChange={(ev) => setPays((ev.target as HTMLSelectElement).value)}>{listePays.map((p) => <option key={p} value={p}>{nationaliteFr(p)}</option>)}</select>
        </label>
      )}
      {type === 'ligue' && (
        <label class="champ"><span>Championnat à observer</span>
          <select value={ligue} onChange={(ev) => setLigue((ev.target as HTMLSelectElement).value)}>{ligues.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select>
        </label>
      )}
      {type === 'profil' && (
        <div class="rec-profil">
          <label class="champ"><span>Poste</span>
            <select value={ligne} onChange={(ev) => setLigne((ev.target as HTMLSelectElement).value as Ligne | '')}>
              <option value="">Tous</option>{(['G', 'D', 'M', 'A'] as Ligne[]).map((l) => <option key={l} value={l}>{LIGNES[l]}</option>)}
            </select>
          </label>
          <label class="champ"><span>Âge maximum : {ageMax} ans</span><input type="range" min={17} max={36} value={ageMax} onInput={(ev) => setAgeMax(Number((ev.target as HTMLInputElement).value))} /></label>
          <label class="champ"><span>Valeur maximum : {valeurMax} M€</span><input type="range" min={1} max={150} value={valeurMax} onInput={(ev) => setValeurMax(Number((ev.target as HTMLInputElement).value))} /></label>
        </div>
      )}
      <label class="champ"><span>Durée : {semaines} semaines</span>
        <input type="range" min={SEMAINES_MIN} max={SEMAINES_MAX} value={semaines} onInput={(ev) => setSemaines(Number((ev.target as HTMLInputElement).value))} />
      </label>
      <div class="rec-boutons"><button onClick={lancer}><Binoculars size={16} class="ic" /> Lancer la mission</button><button class="secondaire" onClick={fermer}><X size={16} class="ic" /> Annuler</button></div>
    </div>
  );
}

export function Recruteurs({ etat, clubId }: { etat: EtatJeu; clubId: string }) {
  useJeu();
  const club = etat.clubs[clubId];
  const sc = etatScouting(etat, MOI);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const suivis = new Set(sc.suivis);
  const places = maxRecruteurs(club);
  return (
    <div class="pile">
      <div class="resume-chiffres">
        <div><strong>{sc.recruteurs.length}/{places}</strong><small>recruteurs</small></div>
        <div><strong>{montant(coutMensuel(sc))}</strong><small>par mois</small></div>
        <div><strong>{sc.missions.length}</strong><small>mission{sc.missions.length > 1 ? 's' : ''} en cours</small></div>
      </div>

      <Carte titre="Mes recruteurs">
        {sc.recruteurs.length === 0 ? <Vide>Aucun recruteur : embauches-en un pour explorer le marché.</Vide> : (
          <ul class="rec-liste">
            {sc.recruteurs.map((r) => {
              const mission = sc.missions.find((m) => m.recruteur === r.id);
              const info = infoNiveau(r.niveau);
              return (
                <li key={r.id} class="rec-recruteur">
                  <div class="rec-entete">
                    <div><strong>{r.nom}</strong><small class="muet">{info.nom} · {montant(info.cout)}/mois · embauché le {formaterDate(r.embauche)}</small></div>
                    <button class="icone danger" title="Licencier" onClick={() => { if (confirm(`Licencier ${r.nom} ?`)) commande({ type: 'licencierRecruteur', recruteur: r.id }); }}><UserMinus size={18} /></button>
                  </div>
                  {mission ? (
                    <div class="rec-mission">
                      <div><strong>{mission.libelle}</strong><small class="muet">{mission.restantes} semaine{mission.restantes > 1 ? 's' : ''} restante{mission.restantes > 1 ? 's' : ''} · {mission.trouvailles.length} piste{mission.trouvailles.length > 1 ? 's' : ''}</small></div>
                      <Barre valeur={mission.semaines - mission.restantes} max={mission.semaines} classe="b-bleu" />
                      <button class="petit secondaire" onClick={() => commande({ type: 'annulerMission', mission: mission.id })}>Annuler</button>
                    </div>
                  ) : ouvert === r.id ? (
                    <NouvelleMission etat={etat} recruteur={r.id} fermer={() => setOuvert(null)} />
                  ) : (
                    <button class="petit" onClick={() => setOuvert(r.id)}><Binoculars size={15} class="ic" /> Envoyer en mission</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <h4 class="rec-titre">Embaucher</h4>
        <div class="rec-embauche">
          {NIVEAUX_RECRUTEUR.map((n) => (
            <button key={n.niveau} class="secondaire rec-niveau" disabled={sc.recruteurs.length >= places} onClick={() => commande({ type: 'embaucherRecruteur', niveau: n.niveau })}>
              <UserPlus size={16} class="ic" /><strong>{n.nom}</strong>
              <small>{montant(n.cout)} / mois</small>
              <small class="muet">{n.examines} joueurs vus par semaine, estimations {n.bruit <= 4 ? 'fiables' : n.bruit <= 7 ? 'correctes' : 'approximatives'}</small>
            </button>
          ))}
        </div>
        {sc.recruteurs.length >= places && <p class="muet">Ta cellule de recrutement est complète : améliore-la dans l'écran du club pour employer plus de recruteurs.</p>}
      </Carte>

      <Carte titre="Rapports reçus">
        {sc.rapports.length === 0 ? <Vide>Aucun rapport pour l'instant.</Vide> : sc.rapports.slice(0, 8).map((r) => (
          <div key={r.id} class="rec-rapport">
            <header><strong>{r.libelle}</strong><small class="muet">{r.recruteur} · {formaterDate(r.jour)}</small></header>
            {r.joueurs.length ? <ul class="rec-liste">{r.joueurs.map((id) => etat.joueurs[id] && <LigneJoueur key={id} etat={etat} clubId={clubId} j={etat.joueurs[id]} suivi={suivis.has(id)} />)}</ul> : <p class="muet">Rien d'intéressant trouvé.</p>}
          </div>
        ))}
      </Carte>

      <Carte titre={`Joueurs suivis (${sc.suivis.length})`}>
        {sc.suivis.length === 0 ? <Vide>Utilise l'étoile dans un rapport pour suivre un joueur.</Vide> : (
          <ul class="rec-liste">{sc.suivis.map((id) => etat.joueurs[id] && <LigneJoueur key={id} etat={etat} clubId={clubId} j={etat.joueurs[id]} suivi />)}</ul>
        )}
      </Carte>
    </div>
  );
}
