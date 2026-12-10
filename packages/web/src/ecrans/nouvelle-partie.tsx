import { useEffect, useMemo, useState } from 'preact/hooks';
import { ArrowLeft, CircleDot, Sparkles } from 'lucide-preact';
import {
  CHAMPIONNATS, clubsDisponibles, cotesChampionnat, creerPartie, DIFFICULTE, forceReference, objectifPour,
  type ClubCreeConfig, type Difficulte, type EtatJeu, type NiveauBlessures, type NiveauClubCree,
} from '@club-manager/engine';
import { afficherMessage, chargerBase, MOI, nouvellePartie } from '../jeu/session';
import { Ecusson, Note, Onglets } from '../ui/commun';
import { aller } from '../ui/routeur';

type Mode = 'existant' | 'cree';
const LIGUES = Object.keys(CHAMPIONNATS);

const EXPLICATIONS_DIFFICULTE: Record<Difficulte, string> = {
  debutant: "Plus d'argent, une direction patiente, des négociations plus faciles.",
  moyen: "L'équilibre prévu par le jeu : ni coup de pouce, ni handicap.",
  difficile: "Moins d'argent, une direction exigeante, des clubs et des joueurs plus durs en affaires.",
};

export function NouvellePartie() {
  const [apercu, setApercu] = useState<EtatJeu | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [ligue, setLigue] = useState('L1');
  const [club, setClub] = useState<string | null>(null);
  const [nom, setNom] = useState('');
  const [blessures, setBlessures] = useState<NiveauBlessures>('realistes');
  const [licenciement, setLicenciement] = useState(true);
  const [difficulte, setDifficulte] = useState<Difficulte>('moyen');
  const [graine, setGraine] = useState('');
  const [lancement, setLancement] = useState(false);
  // Créer mon club
  const [nomClub, setNomClub] = useState('');
  const [court, setCourt] = useState('');
  const [ville, setVille] = useState('');
  const [c1, setC1] = useState('#1f9d55');
  const [c2, setC2] = useState('#ffffff');
  const [niveau, setNiveau] = useState<NiveauClubCree>('moyen');
  const [stade, setStade] = useState('');

  useEffect(() => {
    // Partie d'aperçu (sans manager) pour afficher la force des clubs et leurs chances.
    chargerBase().then((b) => setApercu(creerPartie(b, { mode: 'spectateur', graine: 'apercu' })))
      .catch((e) => afficherMessage((e as Error).message, 'erreur'));
  }, []);

  const clubs = useMemo(() => {
    if (!apercu) return [];
    const cotes = Object.fromEntries(cotesChampionnat(apercu, ligue, 250).map((c) => [c.club, c]));
    return clubsDisponibles(apercu, ligue)
      .filter((c) => !c.reserve)
      .map((c) => ({ c, force: forceReference(apercu, c), cote: cotes[c.id], objectif: objectifPour(apercu, c, DIFFICULTE[difficulte].objectif).libelle }))
      .sort((a, b) => b.force - a.force);
  }, [apercu, ligue, difficulte]);

  const choisi = club && apercu ? apercu.clubs[club] : null;
  // Abréviation automatique (initiales du nom) si le joueur n'en saisit pas.
  const courtAuto = nomClub.trim().split(/[\s-]+/).filter((m) => m.length > 2 || /^[A-Z]/.test(m)).map((m) => m[0]).join('').toUpperCase().slice(0, 4) || nomClub.trim().slice(0, 3).toUpperCase();
  const courtFinal = court.trim().length >= 2 ? court.trim() : courtAuto;
  const manque = !choisi ? (mode === 'cree' ? 'choisis le club à remplacer' : 'choisis un club') : mode === 'cree' && nomClub.trim().length < 2 ? 'donne un nom à ton club' : null;
  const pret = !manque && (mode !== 'cree' || courtFinal.length >= 2);

  async function commencer() {
    if (!pret || !choisi) return;
    setLancement(true);
    try {
      const managers = [{ id: MOI, nom: nom.trim() || 'Entraîneur', club: mode === 'existant' ? choisi.id : undefined }];
      const clubsCrees: ClubCreeConfig[] = mode === 'cree' ? [{
        manager: MOI, remplace: choisi.id, nom: nomClub.trim(), court: courtFinal.toUpperCase().slice(0, 4), ville: ville.trim() || nomClub.trim(),
        couleurs: [c1, c2], logo: { forme: 'ecu', couleurs: [c1, c2], symbole: courtFinal[0] ?? 'C' },
        maillots: { domicile: { couleurs: [c1, c2], motif: 'uni' }, exterieur: { couleurs: [c2, c1], motif: 'uni' } },
        stade: { nom: stade.trim() || `Stade de ${ville.trim() || nomClub.trim()}`, capacite: Math.max(8000, Math.round(choisi.stade.capacite * 0.6)) },
      }] : [];
      await nouvellePartie({
        graine: graine.trim() || `${Date.now()}`, blessures, licenciement, difficulte, niveauClubCree: niveau, managers, clubsCrees,
      });
      aller('tableau', true);
    } catch (e) {
      afficherMessage(`Création impossible : ${(e as Error).message}`, 'erreur');
      setLancement(false);
    }
  }

  if (!mode) {
    return (
      <div class="ecran-accueil">
        <button class="retour" onClick={() => aller('')}><ArrowLeft size={16} class="ic" /> Retour</button>
        <h1>Nouvelle partie</h1>
        <div class="choix-mode">
          <button class="carte-choix" onClick={() => setMode('existant')}>
            <span class="gros"><CircleDot size={36} /></span><strong>Prendre un club</strong>
            <small>Un club des 5 grands championnats ou de leurs deuxièmes divisions, avec son vrai effectif.</small>
          </button>
          <button class="carte-choix" onClick={() => setMode('cree')}>
            <span class="gros"><Sparkles size={36} /></span><strong>Créer mon club</strong>
            <small>Ton nom, tes couleurs, un effectif inventé. Il remplace un club existant, dont les joueurs deviennent libres.</small>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="ecran-nouvelle">
      <button class="retour" onClick={() => { setMode(null); setClub(null); }}><ArrowLeft size={16} class="ic" /> Retour</button>
      <h1>{mode === 'existant' ? 'Choisis ton club' : 'Crée ton club'}</h1>

      {mode === 'cree' && (
        <section class="carte formulaire">
          <header><h3>Identité du club</h3></header>
          <div class="apercu-club">
            <Ecusson club={{ couleurs: [c1, c2], court: courtFinal }} taille={56} />
            <div><strong>{nomClub || 'Nom du club'}</strong><small>{ville || 'Ville'}</small></div>
          </div>
          <label class="champ"><span>Nom du club</span><input value={nomClub} maxLength={30} onInput={(e) => setNomClub((e.target as HTMLInputElement).value)} placeholder="ex. Racing Club des Lilas" /></label>
          <div class="ligne-champs">
            <label class="champ"><span>Abréviation</span><input value={court} maxLength={4} onInput={(e) => setCourt((e.target as HTMLInputElement).value.toUpperCase())} placeholder={courtAuto || 'RCL'} /></label>
            <label class="champ"><span>Ville</span><input value={ville} maxLength={30} onInput={(e) => setVille((e.target as HTMLInputElement).value)} /></label>
          </div>
          <div class="ligne-champs">
            <label class="champ"><span>Couleur 1</span><input type="color" value={c1} onInput={(e) => setC1((e.target as HTMLInputElement).value)} /></label>
            <label class="champ"><span>Couleur 2</span><input type="color" value={c2} onInput={(e) => setC2((e.target as HTMLInputElement).value)} /></label>
          </div>
          <label class="champ"><span>Stade</span><input value={stade} maxLength={40} onInput={(e) => setStade((e.target as HTMLInputElement).value)} placeholder={`Stade de ${ville || '…'}`} /></label>
          <div class="champ"><span>Niveau de l'effectif</span>
            <Onglets valeur={niveau} changer={setNiveau} choix={[['faible', 'Faible (≈66)'], ['moyen', 'Moyen (≈72)'], ['fort', 'Fort (≈80)']]} />
          </div>
        </section>
      )}

      <section class="carte">
        <header><h3>{mode === 'existant' ? 'Championnat' : 'Club remplacé'}</h3></header>
        {mode === 'cree' && <p class="muet">Ton club prend la place du club choisi (même championnat, mêmes matchs). La force affichée est celle des clubs actuels : la tienne sera celle du niveau choisi plus haut.</p>}
        <div class="defile-h">
          <Onglets valeur={ligue} changer={(l) => { setLigue(l); setClub(null); }} choix={LIGUES.map((l) => [l, CHAMPIONNATS[l].nom] as [string, string])} />
        </div>
        {!apercu ? <p class="muet">Chargement des clubs…</p> : (
          <div class="table-defile">
            <table class="table">
              <thead><tr><th>Club</th><th>Force</th><th class="num">Titre</th><th class="cache-mobile">Objectif</th></tr></thead>
              <tbody>
                {clubs.map(({ c, force, cote, objectif }) => (
                  <tr key={c.id} class={`cliquable ${club === c.id ? 'choisi' : ''}`} onClick={() => setClub(c.id)}>
                    <td><span class="nom-club"><Ecusson club={c} taille={20} /> {c.nom}</span></td>
                    <td><Note n={force} petit /></td>
                    <td class="num">{cote ? `${Math.round(cote.titre * 100)} %` : '–'}</td>
                    <td class="cache-mobile muet">{objectif}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section class="carte formulaire">
        <header><h3>Options</h3></header>
        <label class="champ"><span>Ton nom d'entraîneur (facultatif)</span><input value={nom} maxLength={30} onInput={(e) => setNom((e.target as HTMLInputElement).value)} placeholder="ex. Gabriel" /></label>
        <div class="champ"><span>Difficulté (définitive pour la partie)</span>
          <Onglets valeur={difficulte} changer={setDifficulte} choix={[['debutant', 'Débutant'], ['moyen', 'Moyen'], ['difficile', 'Difficile']]} />
          <small class="muet">{EXPLICATIONS_DIFFICULTE[difficulte]}</small>
        </div>
        <div class="champ"><span>Blessures</span>
          <Onglets valeur={blessures} changer={setBlessures} choix={[['rares', 'Rares'], ['realistes', 'Réalistes'], ['regulieres', 'Fréquentes']]} />
        </div>
        <label class="case"><input type="checkbox" checked={licenciement} onChange={(e) => setLicenciement((e.target as HTMLInputElement).checked)} /> Je peux être licencié si les résultats ne suivent pas</label>
        <label class="champ"><span>Graine (facultatif, pour rejouer exactement la même partie)</span><input value={graine} maxLength={40} onInput={(e) => setGraine((e.target as HTMLInputElement).value)} placeholder="aléatoire" /></label>
      </section>

      <div class="barre-action">
        <span class="muet">{choisi ? (mode === 'cree' ? `Remplace ${choisi.nom}` : choisi.nom) : ''}{manque ? (choisi ? ` · ${manque}` : manque[0].toUpperCase() + manque.slice(1)) : ''}</span>
        <button class="principal-bouton" disabled={!pret || lancement} onClick={commencer}>{lancement ? 'Création…' : 'Commencer'}</button>
      </div>
    </div>
  );
}
