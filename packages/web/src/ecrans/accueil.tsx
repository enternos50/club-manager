import { useEffect, useState } from 'preact/hooks';
import { ChevronRight, Trash2, TriangleAlert } from 'lucide-preact';
import { formaterDate, libelleSaison } from '@club-manager/engine';
import { charger, importer, listerParties, supprimer, type InfosPartie } from '../jeu/sauvegarde';
import { afficherMessage, CLE_PARTIE_OUVERTE, MOI, ouvrir, sauvegarderMaintenant } from '../jeu/session';
import { Ecusson } from '../ui/commun';
import { aller } from '../ui/routeur';

export function Accueil() {
  const [parties, setParties] = useState<InfosPartie[] | null>(null);
  const [chargement, setChargement] = useState<string | null>(null);

  const rafraichir = () => listerParties().then(setParties).catch(() => setParties([]));
  useEffect(() => {
    // Page rechargée en pleine partie : on rouvre la partie là où on était.
    let id: string | null = null;
    try { id = sessionStorage.getItem(CLE_PARTIE_OUVERTE); } catch { /* navigation privée */ }
    if (id && location.hash.length > 2) {
      charger(id).then((e) => ouvrir(id!, e)).catch(() => void rafraichir());
      return;
    }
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
    if (!confirm(`Supprimer définitivement la partie de ${p.nom} (${p.club}) ?`)) return;
    await supprimer(p.id);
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

      <button class="principal-bouton" onClick={() => aller('nouvelle')}>Nouvelle partie</button>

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
                <button class="icone danger" onClick={() => effacer(p)} aria-label="Supprimer"><Trash2 size={16} /></button>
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
    </div>
  );
}
