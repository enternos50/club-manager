import { useState } from 'preact/hooks';
import { joueursDuClub, resumeFinances, type Ligne } from '@club-manager/engine';
import { MOI, useJeu } from '../jeu/session';
import { Carte, LIGNES_PLURIEL, montant, Onglets, Vide } from '../ui/commun';
import { CarteJoueur } from '../ui/carte-joueur';
import { aller, lien } from '../ui/routeur';
import { TableJoueurs } from '../ui/table-joueurs';

type Filtre = 'tous' | Ligne | 'pretes' | 'fin';

export function Effectif({ onglet }: { onglet?: string }) {
  const { etat } = useJeu();
  const e = etat!;
  const clubId = e.managers[MOI].club;
  const [filtre, setFiltre] = useState<Filtre>(onglet === 'fin' ? 'fin' : 'tous');
  const [vue, setVue] = useState<'cartes' | 'liste'>(() => (localStorage.getItem('cm-vue-effectif') as 'cartes' | 'liste') ?? 'cartes');
  const changerVue = (v: 'cartes' | 'liste') => { setVue(v); try { localStorage.setItem('cm-vue-effectif', v); } catch { /* */ } };
  if (!clubId) return <Vide>Tu n'as pas de club.</Vide>;
  const club = e.clubs[clubId];
  const tous = joueursDuClub(e, clubId);
  const pretes = Object.values(e.joueurs).filter((j) => j.pret?.clubPreteur === clubId);
  const finissants = tous.filter((j) => !j.pret && j.contrat?.fin === e.saison);
  const liste = filtre === 'pretes' ? pretes : filtre === 'fin' ? finissants : filtre === 'tous' ? tous : tous.filter((j) => j.ligne === filtre);
  const fin = resumeFinances(e, club);
  const blesses = tous.filter((j) => j.blessure && j.blessure.jusqua > e.jour).length;
  const moyenne = tous.length ? tous.map((j) => j.note).sort((a, b) => b - a).slice(0, 11).reduce((s, n) => s + n, 0) / Math.min(11, tous.length) : 0;

  return (
    <div class="pile">
      <div class="resume-chiffres">
        <div><strong>{tous.length}</strong><small>joueurs</small></div>
        <div><strong>{moyenne.toFixed(1)}</strong><small>note des 11 meilleurs</small></div>
        <div><strong>{blesses}</strong><small>blessé(s)</small></div>
        <div><strong>{montant(fin.masseSalariale)}</strong><small>salaires / an (budget {montant(fin.budgetSalarial)})</small></div>
      </div>
      <div class="ent-liens">
        <a class="bouton secondaire" href={lien('entrainement')}>Entraînement ›</a>
        <a class="bouton secondaire" href={lien('formation')}>Académie ({club.academie?.length ?? 0}) ›</a>
      </div>
      <Carte>
        <Onglets valeur={filtre} changer={setFiltre} choix={[['tous', 'Tous'], ['G', 'Gardiens'], ['D', 'Défenseurs'], ['M', 'Milieux'], ['A', 'Attaquants'], ['pretes', `Prêtés (${pretes.length})`], ['fin', `Fin de contrat (${finissants.length})`]]} />
        <div class="bascule-vue"><Onglets valeur={vue} changer={changerVue} choix={[['cartes', 'Cartes'], ['liste', 'Liste']]} /></div>
        {liste.length === 0 ? <Vide>Aucun joueur.</Vide> : vue === 'cartes' ? (
          <div class="pile">
            {(['G', 'D', 'M', 'A'] as Ligne[]).map((l) => {
              const js = liste.filter((j) => j.ligne === l).sort((a, b) => b.note - a.note);
              if (!js.length) return null;
              return (
                <section key={l}>
                  <h4>{LIGNES_PLURIEL[l]} ({js.length})</h4>
                  <div class="grille-cartes">
                    {js.map((j) => <CarteJoueur key={j.id} etat={e} j={j} monClub={clubId} energie={filtre !== 'pretes'} onClick={() => aller(`joueur/${j.id}`)} />)}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <TableJoueurs etat={e} joueurs={liste} options={{ monClub: clubId, energie: filtre !== 'pretes', salaire: true, stats: true, club: filtre === 'pretes' }} />
        )}
        <p class="muet petit-texte">Pot. = potentiel estimé par tes recruteurs (fourchette). ↘ = déclin attendu pour les joueurs de 29 ans et plus. Touche un joueur pour sa fiche.</p>
      </Carte>
    </div>
  );
}
