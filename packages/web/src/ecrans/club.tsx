import { Building2, ChartColumn, CircleCheck, CircleX, Search, Sprout, Star, Stethoscope, TriangleAlert, UserRound } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import {
  anciensEntraineurs, coachDuClub, coutAmelioration, formaterDate, joueursDuClub, LIBELLE_PALIER, libelleSaison, palier, pctVictoires, posteVacant, resumeFinances,
  type EtatJeu, type Installations, type LigneClassement, type Palmares,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { Barre, Carte, Ecusson, montant, NomClub, nomCompetition, Vide } from '../ui/commun';
import { TableJoueurs } from '../ui/table-joueurs';
import { lien } from '../ui/routeur';
import { Trophee } from '../ui/trophees';
import '../ui/finale.css';
import { BadgePalier, BarreVND, NomEntraineur, pct } from './entraineur';
import { classementAffiche } from './classements';

const LIBELLES_DIFFICULTE = { debutant: 'Débutant', moyen: 'Moyen', difficile: 'Difficile' } as const;

const INSTALLATIONS: [keyof Installations, string, string, LucideIcon][] = [
  ['stade', 'Stade', 'Plus de places (+15 %) et de recettes les jours de match.', Building2],
  ['formation', 'Centre de formation', 'De meilleurs jeunes chaque été.', Sprout],
  ['medical', 'Centre médical', 'Moins de blessures, retours plus rapides.', Stethoscope],
  ['recrutement', 'Cellule de recrutement', 'Potentiels mieux estimés, supervisions plus efficaces.', Search],
];

export function EcranClub({ id, moi }: { id: string | null; moi: boolean }) {
  const { etat } = useJeu();
  const e = etat!;
  if (!id || !e.clubs[id]) return <Vide>Club introuvable.</Vide>;
  const club = e.clubs[id];
  const comp = club.ligue ? e.competitions[club.ligue] : null;
  // pas de rang avant la première journée
  // classement affiché : sans le match regardé en direct tant qu'il n'est pas fini
  const lignes = comp ? classementAffiche(e, comp) : [];
  const rang = lignes.some((l) => l.j > 0) ? lignes.findIndex((l) => l.club === id) + 1 : 0;
  const trophees = e.palmares.filter((p) => p.vainqueur === id);
  const man = e.managers[MOI];

  return (
    <div class="pile">
      <section class="carte entete-club" style={{ borderTop: `4px solid ${club.couleurs[0]}` }}>
        <Ecusson club={club} taille={64} />
        <div>
          <h1>{club.nom}</h1>
          <p>{club.stade.nom} · {club.stade.capacite.toLocaleString('fr-FR')} places</p>
          <p class="muet">{club.ligue ? `${nomCompetition(e, club.ligue)}${rang ? ` · ${rang}e` : ''}` : 'Club européen invité'} · réputation {Math.round(club.reputation)}/100{club.manager && club.manager !== MOI ? ' · entraîné par un humain' : ''}</p>
        </div>
      </section>

      <SaisonDuClub etat={e} id={id} ligne={rang ? lignes[rang - 1] : null} />

      {e.entraineurs && <CoachDuClub etat={e} id={id} moi={moi} />}

      {moi && <Finances etat={e} id={id} />}

      {moi && (
        <a class="bouton secondaire aca-lien" href={lien('formation')}><Sprout size={18} class="ic" /> Centre de formation : {club.academie?.length ?? 0} jeune{(club.academie?.length ?? 0) > 1 ? 's' : ''} › </a>
      )}

      {moi && (
        <a class="bouton secondaire aca-lien" href={lien('stats/saisons')}><ChartColumn size={18} class="ic" /> Statistiques et historique › </a>
      )}

      {moi && (
        <Carte titre="Installations">
          <div class="installations">
            {INSTALLATIONS.map(([cle, nom, desc, Icone]) => {
              const niveau = club.installations[cle];
              const cout = coutAmelioration(club, cle);
              return (
                <div class="installation" key={cle}>
                  <div><strong><Icone size={16} class="ic" /> {nom}</strong><small class="muet">{desc}</small></div>
                  <div class="etoiles">{Array.from({ length: 5 }, (_, k) => <Star key={k} size={15} class={k < niveau ? 'ic' : 'ic muet'} fill={k < niveau ? 'currentColor' : 'none'} />)}</div>
                  {cout === null ? <span class="muet">Niveau max</span> : (
                    <button class="petit" disabled={club.finances.solde < cout}
                      onClick={() => { if (confirm(`Améliorer ${nom.toLowerCase()} pour ${montant(cout)} ?`)) commande({ type: 'installation', installation: cle }); }}>
                      Améliorer · {montant(cout)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Carte>
      )}

      {moi && man.objectif && (
        <Carte titre="Direction">
          <p>Objectif de la saison : <strong>{man.objectif.libelle}</strong></p>
          <div class="jauge"><span>Confiance</span><Barre valeur={man.confiance} /><strong>{Math.round(man.confiance)}</strong></div>
          <p class="muet">Réputation d'entraîneur : {Math.round(man.reputation)}/100 · difficulté {LIBELLES_DIFFICULTE[e.config.difficulte ?? 'moyen']}{e.config.licenciement ? '' : ' · licenciement désactivé'}</p>
          {man.historique.length > 0 && (
            <table class="table">
              <thead><tr><th>Saison</th><th>Club</th><th class="num">Rang</th><th>Objectif</th></tr></thead>
              <tbody>
                {[...man.historique].reverse().map((h) => (
                  <tr key={h.saison}><td>{libelleSaison(h.saison)}</td><td><NomClub etat={e} id={h.club} court /></td><td class="num">{h.rang ?? '–'}</td><td>{h.atteint ? <CircleCheck size={16} class="ic vert" /> : <CircleX size={16} class="ic rouge" />} {h.objectif}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Carte>
      )}

      {!moi && (
        <Carte titre="Effectif">
          <TableJoueurs etat={e} joueurs={joueursDuClub(e, id)} options={{ monClub: man.club, stats: true }} />
        </Carte>
      )}

      <Carte titre="Palmarès et historique">
        {trophees.length === 0 ? <p class="muet">Aucun trophée remporté depuis le début de la partie.</p> : <Vitrine trophees={trophees} />}
        {club.historique.length > 0 && (
          <ul class="palmares-saison">{[...club.historique].reverse().map((h) => <li key={`${h.saison}-${h.comp}`}><span>{libelleSaison(h.saison)}</span> {h.rang}e de {nomCompetition(e, h.comp)}</li>)}</ul>
        )}
      </Carte>
    </div>
  );
}

/** Un trophée par compétition gagnée, avec les saisons. Les coupes passent avant les championnats. */
const ORDRE_VITRINE = ['LDC', 'LE', 'LC', 'CDF', 'FAC', 'CDR', 'CI', 'DFB'];

function Vitrine({ trophees }: { trophees: Palmares[] }) {
  const parComp = new Map<string, Palmares[]>();
  for (const p of trophees) parComp.set(p.comp, [...(parComp.get(p.comp) ?? []), p]);
  const rang = (comp: string) => { const k = ORDRE_VITRINE.indexOf(comp); return k < 0 ? ORDRE_VITRINE.length : k; };
  return (
    <ul class="vitrine">
      {[...parComp.entries()].sort((a, b) => rang(a[0]) - rang(b[0])).map(([comp, l]) => (
        <li key={comp}>
          <Trophee comp={comp} taille={64} />
          <strong>{l[0].nom}{l.length > 1 ? ` ×${l.length}` : ''}</strong>
          <small>{l.map((p) => libelleSaison(p.saison)).join(', ')}</small>
        </li>
      ))}
    </ul>
  );
}

const poste = (k: string) => (k === 'sponsors' ? 'Sponsors et boutique' : k[0].toUpperCase() + k.slice(1));

function Finances({ etat, id }: { etat: EtatJeu; id: string }) {
  const club = etat.clubs[id];
  const f = resumeFinances(etat, club);
  const lignes = (o: Record<string, number>) => Object.entries(o).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = (o: Record<string, number>) => Object.values(o).reduce((s, v) => s + v, 0);
  return (
    <Carte titre="Finances">
      <div class="resume-chiffres">
        <div><strong class={f.solde < 0 ? 'rouge' : ''}>{montant(f.solde)}</strong><small>trésorerie</small></div>
        <div><strong>{montant(f.masseSalariale)}</strong><small>salaires / an</small></div>
        <div><strong>{montant(f.budgetSalarial)}</strong><small>budget salarial</small></div>
        <div><strong>{montant(f.revenusAnnuels)}</strong><small>revenus annuels estimés</small></div>
      </div>
      <div class="grille-2">
        <div>
          <h4>Recettes de la saison <small class="muet">{montant(total(f.saison.recettes))}</small></h4>
          <ul class="liste-simple">{lignes(f.saison.recettes).map(([k, v]) => <li key={k}><span>{poste(k)}</span><span>{montant(v)}</span></li>)}</ul>
        </div>
        <div>
          <h4>Dépenses de la saison <small class="muet">{montant(total(f.saison.depenses))}</small></h4>
          <ul class="liste-simple">{lignes(f.saison.depenses).map(([k, v]) => <li key={k}><span>{poste(k)}</span><span>{montant(v)}</span></li>)}</ul>
        </div>
      </div>
      <p class="info-finances muet">
        La <strong>trésorerie</strong> est ton argent en caisse : elle paie les indemnités et les primes, et bouge chaque semaine (droits TV et sponsors, moins salaires et frais).
        Le <strong>budget salarial</strong> est le plafond fixé par la direction pour la <strong>masse salariale</strong>, c'est-à-dire tous les salaires d'une année : tu ne peux pas signer au-delà.
      </p>
      {id === etat.managers[MOI]?.club && (
        <>
          <h4>Gros mouvements</h4>
          {club.finances.journal?.length
            ? <ul class="liste-simple">{[...club.finances.journal].reverse().slice(0, 25).map((m, i) => (
              <li key={i}><span>{formaterDate(m.jour)} · {poste(m.poste)}</span><span class={m.montant < 0 ? 'rouge' : 'vert'}>{m.montant > 0 ? '+' : ''}{montant(m.montant)}</span></li>
            ))}</ul>
            : <p class="muet">Aucun gros mouvement pour l'instant (à partir de 500 k€).</p>}
        </>
      )}
      {f.margeSalariale < 0 && <p class="rouge"><TriangleAlert size={16} class="ic" /> La masse salariale dépasse le budget : la direction n'apprécie pas.</p>}
    </Carte>
  );
}

/** Entraîneur actuel (ou poste vacant) et derniers entraîneurs du club. */
function CoachDuClub({ etat, id, moi }: { etat: EtatJeu; id: string; moi: boolean }) {
  const c = coachDuClub(etat, id);
  const vacant = posteVacant(etat, id);
  const anciens = anciensEntraineurs(etat, id, 5);
  const p = c?.periodes.findLast((x) => x.club === id && x.fin === null);
  return (
    <Carte titre={<><UserRound size={18} class="ic" /> Entraîneur</>}>
      {c ? (
        <div class="cl-coach">
          <NomEntraineur id={c.id} nom={c.nomComplet} />
          {c.manager ? <span class="badge-palier p-humain">{moi ? 'Toi' : 'Manager humain'}</span> : <BadgePalier palier={palier(c)} libelle={LIBELLE_PALIER[palier(c)]} />}
          {p && <small class="muet">depuis {libelleSaison(p.saisonDebut)}{p.bilan.j > 0 ? ` · ${p.bilan.j} M · ${pct(pctVictoires(p.bilan))} de victoires` : ''}</small>}
          {p && p.bilan.j > 0 && <span style={{ flex: '1 1 120px', maxWidth: '220px' }}><BarreVND v={p.bilan.v} n={p.bilan.n} d={p.bilan.d} /></span>}
        </div>
      ) : vacant ? (
        <p class="rouge"><TriangleAlert size={16} class="ic" /> Poste vacant{vacant.depuis !== null ? ` depuis le ${formaterDate(vacant.depuis)}` : ''}</p>
      ) : <p class="muet">—</p>}
      {anciens.length > 0 && (
        <>
          <h4>Anciens entraîneurs</h4>
          <table class="table fe-table">
            <tbody>
              {anciens.map((a, i) => (
                <tr key={i}>
                  <td><NomEntraineur id={a.entraineur} nom={a.nomComplet} /></td>
                  <td class="muet">{a.periode.saisonDebut === a.periode.saisonFin ? libelleSaison(a.periode.saisonDebut) : `${libelleSaison(a.periode.saisonDebut)} → ${libelleSaison(a.periode.saisonFin ?? a.periode.saisonDebut)}`}</td>
                  <td class="num">{a.periode.bilan.j} M</td>
                  <td class="num cache-etroit">{a.periode.bilan.j ? pct(pctVictoires(a.periode.bilan)) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Carte>
  );
}

/** Statistiques de la saison en cours : championnat, coupe d'Europe et portrait de l'effectif. */
function SaisonDuClub({ etat, id, ligne }: { etat: EtatJeu; id: string; ligne: LigneClassement | null }) {
  const effectif = joueursDuClub(etat, id);
  if (!effectif.length) return null;
  const onze = [...effectif].sort((a, b) => b.note - a.note).slice(0, 11);
  const europe = (['LDC', 'LE', 'LC'] as const).find((c) => etat.competitions[c]?.clubs.includes(id));
  const chiffre = (valeur: string | number, titre: string) => <div><strong>{valeur}</strong><small>{titre}</small></div>;
  return (
    <Carte titre="Cette saison">
      <div class="resume-chiffres compact">
        {ligne && chiffre(ligne.pts, 'points')}
        {ligne && chiffre(`${ligne.g}-${ligne.n}-${ligne.p}`, 'victoires, nuls, défaites')}
        {ligne && chiffre(`${ligne.bp}-${ligne.bc}`, 'buts pour et contre')}
        {chiffre(effectif.length, 'joueurs')}
        {chiffre(Math.round(onze.reduce((s, j) => s + j.note, 0) / onze.length), 'note des 11 meilleurs')}
        {chiffre((effectif.reduce((s, j) => s + j.age, 0) / effectif.length).toFixed(1), 'âge moyen')}
        {chiffre(montant(effectif.reduce((s, j) => s + j.valeur, 0)), "valeur de l'effectif")}
      </div>
      {ligne && ligne.forme.length > 0 && <p><span class="forme-serie">{ligne.forme.slice(-5).map((r, k) => <span key={k} class={`pastille-res r-${r}`}>{r}</span>)}</span></p>}
      {europe && <p class="muet">Engagé cette saison en {nomCompetition(etat, europe)}.</p>}
    </Carte>
  );
}
