import { useEffect, useState } from 'preact/hooks';
import { ChevronRight, Link2Off, Trash2, TriangleAlert } from 'lucide-preact';
import { formaterDate, libelleSaison } from '@club-manager/engine';
import { charger, importer, listerParties, supprimer, type InfosPartie } from '../jeu/sauvegarde';
import { afficherMessage, CLE_PARTIE_OUVERTE, MOI, ouvrir, sauvegarderMaintenant } from '../jeu/session';
import { Ecusson } from '../ui/commun';
import { aller } from '../ui/routeur';

export function Accueil() {
  const [parties, setParties] = useState<InfosPartie[] | null>(null);
  const [chargement, setChargement] = useState<string | null>(null);

  // Lien direct vers une page du jeu (match, joueur…) alors qu'aucune partie n'est ouverte sur cet appareil.
  const [lienOrphelin, setLienOrphelin] = useState<string | null>(null);
  // Partie dont on demande la suppression (confirmation dans la page, pas de fenêtre du navigateur).
  const [aSupprimer, setASupprimer] = useState<string | null>(null);

  // le jeu en ligne n'est proposé que s'il est servi par le serveur de jeu
  const [serveur, setServeur] = useState(false);
  useEffect(() => { fetch('/api/en-ligne').then((r) => r.json()).then((x) => setServeur(x.enLigne === true)).catch(() => {}); }, []);

  const rafraichir = () => listerParties().then(setParties).catch(() => setParties([]));
  useEffect(() => {
    // Page rechargée en pleine partie : on rouvre la partie là où on était.
    let id: string | null = null;
    try { id = sessionStorage.getItem(CLE_PARTIE_OUVERTE); } catch { /* navigation privée */ }
    const page = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
    const orphelin = () => { if (page && page !== 'nouvelle') setLienOrphelin(page); };
    if (id && location.hash.length > 2) {
      charger(id).then((e) => ouvrir(id!, e)).catch(() => { orphelin(); void rafraichir(); });
      return;
    }
    orphelin();
    void rafraichir();
  }, []);

  async function reprendre(p: InfosPartie) {
    setChargement(p.id);
    try {
      ouvrir(p.id, await charger(p.id));
      aller('tableau', true);
    } catch (e) {
      afficherMessage(`Chargement impossible : ${(e as Error).message}`, 'erreur');
    } finally { setChargement(null); }
  }

  async function effacer(p: InfosPartie) {
    setASupprimer(null);
    try {
      await supprimer(p.id);
      afficherMessage(`Partie de ${p.nom} (${p.club}) supprimée.`, 'ok');
    } catch (e) {
      afficherMessage(`Suppression impossible : ${(e as Error).message}`, 'erreur');
    }
    void rafraichir();
  }

  async function onImport(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const etat = await importer(f);
      if (!etat.managers[MOI]) throw new Error("cette sauvegarde ne contient pas de partie solo.");
      ouvrir(`partie-${Date.now()}`, etat);
      await sauvegarderMaintenant();
      aller('tableau', true);
    } catch (e) {
      afficherMessage(`Import impossible : ${(e as Error).message}`, 'erreur');
    }
  }

  return (
    <div class="ecran-accueil">
      <div class="titre-jeu">
        <img src="./icone.svg" alt="" width={72} height={72} />
        <h1>Club Manager</h1>
        <p>Prends les commandes d'un club et écris ta légende.</p>
      </div>
      <p class="avertissement"><TriangleAlert size={16} class="ic" /> Effectifs du début de saison 2025-26 (EA FC 26) : les transferts récents ne sont pas pris en compte.</p>

      {lienOrphelin && (
        <section class="carte lien-orphelin" role="alert">
          <p>
            <Link2Off size={18} class="ic" /> Ce lien pointe vers {lienOrphelin === 'match' ? 'un match' : 'une page'} d'une partie qui n'existe pas sur cet appareil.
            {' '}{parties && parties.length > 0 ? 'Reprends une de tes parties ci-dessous, ou crée une partie pour commencer.' : 'Crée une partie pour commencer.'}
          </p>
          <button class="jaune" onClick={() => aller('nouvelle')}>Créer une partie</button>
        </section>
      )}

      <button class="principal-bouton" onClick={() => aller('nouvelle')}>Nouvelle partie</button>
      {serveur && <button class="principal-bouton" onClick={() => aller('enligne')}>Jouer en ligne</button>}

      <section class="carte">
        <header><h3>Parties sauvegardées</h3></header>
        {parties === null ? <p class="muet">Chargement…</p> : parties.length === 0 ? <p class="muet">Aucune partie pour le moment.</p> : (
          <ul class="liste-parties">
            {parties.map((p) => (
              <li key={p.id}>
                <button class="partie" onClick={() => reprendre(p)} disabled={!!chargement}>
                  <Ecusson club={{ couleurs: p.couleurs, court: '' }} taille={34} />
                  <span>
                    <strong>{p.club}</strong>
                    <small>{p.nom} · {libelleSaison(p.saison)} · {formaterDate(p.jour)}</small>
                  </span>
                  <span class="muet">{chargement === p.id ? 'Chargement…' : <ChevronRight size={18} class="ic" />}</span>
                </button>
                <button class="icone danger" onClick={() => setASupprimer(aSupprimer === p.id ? null : p.id)} aria-label={`Supprimer la partie ${p.club}`} aria-expanded={aSupprimer === p.id}><Trash2 size={16} /></button>
                {aSupprimer === p.id && (
                  <div class="confirmer-suppression" role="alert">
                    <span>Supprimer définitivement la partie de {p.nom} ({p.club}) ?</span>
                    <button class="petit danger" onClick={() => effacer(p)}>Oui, supprimer</button>
                    <button class="petit secondaire" onClick={() => setASupprimer(null)}>Non</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <label class="bouton secondaire import">
          Importer une partie (.cmsave)
          <input type="file" accept=".cmsave,.json,application/gzip,application/json" onChange={onImport} hidden />
        </label>
      </section>
      <p class="muet petit-texte">Les parties sont enregistrées dans ce navigateur. Exporte-les pour les garder ou les copier sur un autre appareil.</p>
      <p class="muet petit-texte version-jeu">Version {import.meta.env.VITE_VERSION_JEU ?? 'dev'}</p>
    </div>
  );
}
