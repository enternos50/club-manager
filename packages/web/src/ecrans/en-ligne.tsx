/** Jeu en ligne : créer ou rejoindre une partie, puis salon (choix des clubs) jusqu'au lancement. */
import { useEffect, useState } from 'preact/hooks';
import { ArrowLeft } from 'lucide-preact';
import { CHAMPIONNATS, clubsDisponibles, creerPartie, JOUEURS_EN_LIGNE_MAX, type Difficulte, type EtatJeu, type NiveauBlessures } from '@club-manager/engine';
import {
  choisirClub, creerEnLigne, demarrerPartie, dernierAcces, quitterEnLigne, rejoindreEnLigne, reprendreEnLigne, useEnLigne,
} from '../jeu/enligne';
import { afficherMessage, chargerBase } from '../jeu/session';
import { Ecusson, Onglets } from '../ui/commun';
import { aller } from '../ui/routeur';

export function EcranEnLigne() {
  const { salon, moi } = useEnLigne();
  const [nom, setNom] = useState('');
  const [code, setCode] = useState('');
  const [difficulte, setDifficulte] = useState<Difficulte>('moyen');
  const [blessures, setBlessures] = useState<NiveauBlessures>('realistes');
  const [licenciement, setLicenciement] = useState(true);
  const [apercu, setApercu] = useState<EtatJeu | null>(null);
  const [ligue, setLigue] = useState('L1');
  const dernier = dernierAcces();

  useEffect(() => {
    chargerBase().then((b) => setApercu(creerPartie(b, { mode: 'spectateur', graine: 'apercu' })))
      .catch((e) => afficherMessage((e as Error).message, 'erreur'));
  }, []);

  const retour = () => { quitterEnLigne(); aller(''); };
  const nomSaisi = nom.trim();

  if (!salon) {
    return (
      <div class="ecran-accueil">
        <button class="retour" onClick={retour}><ArrowLeft size={16} class="ic" /> Retour</button>
        <h1>Jouer en ligne</h1>
        {dernier && <button class="principal-bouton" onClick={() => reprendreEnLigne(dernier)}>Reprendre la partie {dernier.code}</button>}
        <section class="carte formulaire">
          <label class="champ"><span>Ton nom d'entraîneur</span><input value={nom} maxLength={30} onInput={(e) => setNom((e.target as HTMLInputElement).value)} /></label>
          <p class="muet petit-texte">Pour reprendre une partie commencée : « Rejoindre » avec le même code et le même nom.</p>
        </section>
        <section class="carte formulaire">
          <header><h3>Rejoindre une partie</h3></header>
          <label class="champ"><span>Code de la partie</span><input value={code} maxLength={6} autocapitalize="characters" onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())} /></label>
          <button class="principal-bouton" disabled={!nomSaisi || code.trim().length !== 6} onClick={() => rejoindreEnLigne(code, nomSaisi)}>Rejoindre</button>
        </section>
        <section class="carte formulaire">
          <header><h3>Créer une partie ({JOUEURS_EN_LIGNE_MAX} joueurs au plus)</h3></header>
          <div class="champ"><span>Difficulté</span><Onglets valeur={difficulte} changer={setDifficulte} choix={[['debutant', 'Débutant'], ['moyen', 'Moyen'], ['difficile', 'Difficile']]} /></div>
          <div class="champ"><span>Blessures</span><Onglets valeur={blessures} changer={setBlessures} choix={[['rares', 'Rares'], ['realistes', 'Réalistes'], ['regulieres', 'Fréquentes']]} /></div>
          <label class="case"><input type="checkbox" checked={licenciement} onChange={(e) => setLicenciement((e.target as HTMLInputElement).checked)} /> Les entraîneurs peuvent être licenciés</label>
          <button class="principal-bouton" disabled={!nomSaisi} onClick={() => creerEnLigne(nomSaisi, { difficulte, blessures, licenciement })}>Créer la partie</button>
        </section>
      </div>
    );
  }

  const mien = salon.joueurs.find((j) => j.id === moi);
  const pris = new Map(salon.joueurs.filter((j) => j.club).map((j) => [j.club!, j.nom]));
  const complet = salon.joueurs.every((j) => j.club || !j.connecte);
  return (
    <div class="ecran-nouvelle">
      <button class="retour" onClick={retour}><ArrowLeft size={16} class="ic" /> Quitter</button>
      <h1>Partie {salon.code}</h1>
      <p class="muet">Donne ce code aux autres joueurs : ils ouvrent la même adresse, puis « Jouer en ligne ».</p>
      <section class="carte">
        <header><h3>Joueurs ({salon.joueurs.length}/{JOUEURS_EN_LIGNE_MAX})</h3></header>
        <ul class="liste-parties">
          {salon.joueurs.map((j) => {
            const club = j.club ? apercu?.clubs[j.club] : null;
            return <li key={j.id}><span class="nom-club">{club && <Ecusson club={club} taille={20} />} <strong>{j.nom}</strong>{j.id === salon.hote ? ' (hôte)' : ''} · {club?.nom ?? 'choisit son club…'}{j.connecte ? '' : ' · absent'}</span></li>;
          })}
        </ul>
      </section>
      <section class="carte">
        <header><h3>Ton club</h3></header>
        <div class="defile-h"><Onglets valeur={ligue} changer={setLigue} choix={Object.keys(CHAMPIONNATS).map((l) => [l, CHAMPIONNATS[l].nom] as [string, string])} /></div>
        {!apercu ? <p class="muet">Chargement des clubs…</p> : (
          <div class="table-defile">
            <table class="table">
              <tbody>
                {clubsDisponibles(apercu, ligue).filter((c) => !c.reserve).map((c) => (
                  <tr key={c.id} class={`cliquable ${mien?.club === c.id ? 'choisi' : ''}`} onClick={() => choisirClub(c.id)}>
                    <td><span class="nom-club"><Ecusson club={c} taille={20} /> {c.nom}</span></td>
                    <td class="muet">{pris.get(c.id) ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div class="barre-action">
        <span class="muet">{complet ? 'Tout le monde a son club.' : 'Chaque joueur doit choisir un club.'}</span>
        {moi === salon.hote
          ? <button class="principal-bouton" disabled={!complet} onClick={demarrerPartie}>Commencer</button>
          : <span class="muet">L'hôte lancera la partie.</span>}
      </div>
    </div>
  );
}
