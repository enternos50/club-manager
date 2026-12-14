import { ArrowUpDown, Briefcase, Building2, Crown, Flame, Hexagon, ArrowLeftRight, Ban, FileSignature, MessageSquare, BatteryLow, Coins, Hourglass, Luggage, Mail, Plane, Play, Scale, Shield, Swords, Target, Trophy, TriangleAlert, Ambulance, CircleCheck, CircleX, ChevronRight, Handshake } from 'lucide-preact';
import {
  archiveDe, enIntersaison, actionsEnAttente, actualitesPour, messagesADecider, messagesPour, coteAvantMatch, offreActive, PROGRAMMES, programmeDe, dateDe, finMercato, formaterDate, libelleSaison, mercatoOuvert, prochainMatch,
  type EtatJeu, type Match, type MessageBoite,
} from '@club-manager/engine';
import { commande, MOI, useJeu } from '../jeu/session';
import { lancerContinuer } from '../ui/continuer';
import { matchEnDirect } from '../ui/direct-en-cours';
import { AvancerBureau } from '../ui/avancer';
import { delaiReponse } from '../ui/negociation';
import { Carte, Ecusson, montant, NomClub, nomCompetition, Vide, Division } from '../ui/commun';
import { matchsDe, pourcent, resultat, scoreTexte } from '../ui/aides';
import { aller, lien, useRoute } from '../ui/routeur';
import { classementAffiche, MiniClassement } from './classements';
import { estFinale } from '../ui/finale';
import { Trophee } from '../ui/trophees';
import { BoutonClub } from '../ui/fiche-club';

/** Ordre d'affichage des vainqueurs dans le bilan : coupes d'Europe puis grands championnats. */
const ORDRE_BILAN = ['LDC', 'LE', 'LC', 'L1', 'PL', 'LIGA', 'SA', 'BL'];
function cleBilan(p: { comp: string; vainqueur: string }, club: { id: string; ligue: string | null } | null): number {
  if (p.vainqueur === club?.id) return -2;
  if (p.comp === club?.ligue) return -1;
  return ORDRE_BILAN.indexOf(p.comp);
}

export function Tableau() {
  const { etat, occupe } = useJeu();
  const e = etat!;
  const man = e.managers[MOI];
  const club = man.club ? e.clubs[man.club] : null;
  const attente = actionsEnAttente(e, MOI);
  const prochain = club ? prochainMatch(e, club.id) : null;
  const derniers = club ? matchsDe(e, club.id).filter((m) => m.joue).slice(-5) : [];
  const bilan = man.historique.find((h) => h.saison === e.saison - 1);
  const mois = dateDe(e.jour).mois;
  const debutSaison = mois === 7 || mois === 8;
  const mercato = mercatoOuvert(e.jour);
  const fin = finMercato(e.jour);
  const news = actualitesPour(e, MOI, 200).filter((a) => a.prive === MOI || (club && a.clubs.includes(club.id))).slice(0, 5);
  const route = useRoute();

  // chiffres des tuiles
  const joueurs = club ? club.effectif.map((id) => e.joueurs[id]).filter(Boolean) : [];
  const blesses = joueurs.filter((j) => j.blessure && j.blessure.jusqua > e.jour).length;
  const fatigues = joueurs.filter((j) => j.energie < 60).length;
  // classement affiché : sans le match regardé en direct tant qu'il n'est pas fini
  const lignesLigue = club?.ligue && e.competitions[club.ligue] ? classementAffiche(e, e.competitions[club.ligue]) : [];
  const ligne = lignesLigue.find((l) => l.club === club?.id) ?? null;
  const rang = ligne && ligne.j > 0 ? lignesLigue.indexOf(ligne) + 1 : null;
  const decisions = attente.offresRecues.length + attente.contrePropositions.length;

  // match en cours : le bureau (résultats, classement, alertes) dévoilerait la fin
  if (matchEnDirect()) {
    const m = e.matchs[matchEnDirect()!];
    return (
      <div class="hub">
        <section class="tuile-match">
          <div class="prochain">
            <p class="tm-titre">Match en cours · {nomCompetition(e, m.comp)}</p>
            <div class="affiche">
              {[m.dom, m.ext].map((id) => (
                <span class="equipe" key={id}><span class="tm-rond"><Ecusson club={e.clubs[id]} taille={52} /></span><strong>{e.clubs[id].nom}</strong><Division etat={e} comp={m.comp} club={id} /></span>
              ))}
            </div>
          </div>
          <button class="jaune gros" onClick={() => lancerContinuer('tableau')}><Play size={16} class="ic" fill="currentColor" /> Reprendre le match en direct</button>
        </section>
      </div>
    );
  }

  return (
    <div class="hub">
      {!club && (
        <div class="bandeau info-b"><span class="b-icone"><Luggage size={24} /></span><div><strong>Sans club</strong><p>Réputation d'entraîneur : {Math.round(man.reputation)}/100. Avance le temps : des clubs te feront des propositions.</p></div></div>
      )}

      {club && enIntersaison(e) && (
        <section class="bandeau info-b">
          <span class="b-icone"><Trophy size={24} /></span>
          <div>
            <strong>Saison terminée</strong>
            <p>Le championnat est fini : découvre le bilan de ta saison avant de passer à la suivante.</p>
            <button class="jaune" onClick={() => aller('fin-saison')}>Voir le bilan de la saison</button>
            {!!archiveDe(e, e.saison)?.ballonDor?.nomines.length && <button class="secondaire" onClick={() => aller('ballon-dor')}>Soirée du Ballon d'Or</button>}
          </div>
        </section>
      )}

      <div class="hub-haut">
      {club && (
        <section class={`tuile-match${habillage(e, prochain)}`}>
          {prochain ? <ProchainMatch etat={e} m={prochain} club={club.id} /> : <p class="muet">Pas de match prévu pour le moment.</p>}
          {mercato ? <AvancerBureau ecran={route.ecran || 'tableau'} match={prochain?.jour} /> : (
            <button class="jaune gros" disabled={occupe} onClick={() => lancerContinuer(route.ecran || 'tableau')}>
              {occupe ? <><Hourglass size={18} class="ic" /> Simulation…</> : <><Play size={16} class="ic" fill="currentColor" /> {!prochain ? 'Continuer' : prochain.jour <= e.jour ? 'Préparer le match' : `Continuer · match dans ${prochain.jour - e.jour} j`}</>}
            </button>
          )}
        </section>
      )}

      <APasManquer etat={e} />

      {club && (
        <div class="tuiles">
          <a class="tuile" href={lien('effectif')}>
            <span class="t-titre">Effectif</span>
            <strong class="t-chiffre">{joueurs.length}</strong>
            <span class="t-sous">{blesses ? <><Ambulance size={13} class="ic" /> {blesses} blessé{blesses > 1 ? 's' : ''}</> : 'Aucun blessé'}{fatigues ? <> · <BatteryLow size={13} class="ic" /> {fatigues} fatigué{fatigues > 1 ? 's' : ''}</> : null}</span>
          </a>
          <a class="tuile" href={lien('tactique')}>
            <span class="t-titre">Tactique</span>
            <strong class="t-chiffre">{club.tactique.formation}</strong>
            <span class="t-sous">{club.tactique.style === 'offensif' ? <><Swords size={13} class="ic" /> Offensif</> : club.tactique.style === 'defensif' ? <><Shield size={13} class="ic" /> Défensif</> : <><Scale size={13} class="ic" /> Équilibré</>}</span>
          </a>
          <a class="tuile" href={lien('mercato')}>
            <span class="t-titre">Mercato</span>
            <strong class="t-chiffre">{mercato ? 'Ouvert' : 'Fermé'}</strong>
            <span class="t-sous">{mercato && fin !== null ? `jusqu'au ${formaterDate(fin)}` : 'Joueurs libres toujours dispo'}</span>
            {decisions > 0 && <span class="t-badge">{decisions}</span>}
          </a>
          <a class="tuile" href={lien(club.ligue ? `classements/${club.ligue}` : 'classements')}>
            <span class="t-titre">Classement</span>
            <strong class="t-chiffre">{rang ? `${rang}${rang === 1 ? 'er' : 'e'}` : '—'}</strong>
            <span class="t-sous">{ligne && ligne.j > 0 ? `${ligne.pts} pts · ${ligne.j} match${ligne.j > 1 ? 's' : ''}` : club.ligue ? nomCompetition(e, club.ligue) : ''}</span>
          </a>
          <a class="tuile" href={lien('monclub')}>
            <span class="t-titre">Finances</span>
            <strong class="t-chiffre">{montant(club.finances.solde)}</strong>
            <span class="t-sous">en caisse</span>
          </a>
          <a class="tuile" href={lien('entrainement')}>
            <span class="t-titre">Entraînement</span>
            <strong class="t-chiffre t-moyen">{PROGRAMMES[programmeDe(club)].nom}</strong>
            <span class="t-sous">{(club.academie?.length ?? 0) > 0 ? `${club.academie!.length} jeune${club.academie!.length > 1 ? 's' : ''} à l'académie` : 'Programme de la semaine'}</span>
          </a>
          {man.objectif && (
            <a class="tuile t-large" href={lien('monclub')}>
              <span class="t-titre">Direction</span>
              <strong class="t-chiffre t-moyen">{man.objectif.libelle}</strong>
              <span class="t-jauge"><i style={{ width: `${Math.round(man.confiance)}%`, background: man.confiance >= 60 ? '#3ddc84' : man.confiance >= 30 ? '#ffb84d' : '#ff6b6b' }} /></span>
              <span class="t-sous">Confiance {Math.round(man.confiance)}/100{e.config.licenciement && man.confiance < 30 ? <> · <TriangleAlert size={13} class="ic" /> place menacée</> : null}</span>
            </a>
          )}
        </div>
      )}
      </div>

      {club && derniers.length > 0 && (
        <section class="carte">
          <div class="entete-carte"><h3>Derniers résultats</h3><a href={lien('calendrier')}>Calendrier ›</a></div>
          <div class="series">
            {derniers.map((m) => {
              const r = resultat(m, club.id);
              const adv = m.dom === club.id ? m.ext : m.dom;
              return (
                <a key={m.id} href={lien(`match/${m.id}`)} class={`serie r-${r}`}>
                  <Ecusson club={e.clubs[adv]} taille={30} />
                  <strong>{scoreTexte(m)}</strong>
                  <span>{r === 'V' ? 'Victoire' : r === 'N' ? 'Nul' : 'Défaite'}</span>
                  <small>{m.dom === club.id ? 'vs' : 'à'} {e.clubs[adv].court}</small>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {bilan && debutSaison && (
        <Carte titre={`Bilan ${libelleSaison(bilan.saison)}`}>
          <p>{bilan.rang ? `${bilan.rang}e de ${nomCompetition(e, bilan.comp ?? '')}` : 'Saison terminée'} — objectif « {bilan.objectif} » {bilan.atteint ? <strong class="vert">atteint <CircleCheck size={16} class="ic" /></strong> : <strong class="rouge">manqué <CircleX size={16} class="ic" /></strong>}</p>
          <ul class="palmares-saison">
            {e.palmares.filter((p) => p.saison === bilan.saison && (p.vainqueur === club?.id || ORDRE_BILAN.includes(p.comp)))
              .sort((a, b) => cleBilan(a, club) - cleBilan(b, club)).map((p) => (
              <li key={p.comp}><span>{p.nom}</span> <NomClub etat={e} id={p.vainqueur} /></li>
            ))}
          </ul>
        </Carte>
      )}

      <div class="grille-2">
        {club?.ligue && (
          <Carte titre={nomCompetition(e, club.ligue)} action={<a href={lien(`classements/${club.ligue}`)}>Tout voir ›</a>}>
            <MiniClassement etat={e} comp={club.ligue} club={club.id} />
          </Carte>
        )}
        <Carte titre="Actualités" action={<a href={lien('actualites')}>Tout voir ›</a>}>
          {news.length === 0 ? <Vide>Rien de neuf.</Vide> : (
            <ul class="liste-actus">
              {news.map((a, i) => <li key={i}><small class="muet">{formaterDate(a.jour)}</small> {a.texte}</li>)}
            </ul>
          )}
        </Carte>
      </div>
    </div>
  );
}

// ───────────────────────── Événements importants ─────────────────────────

type Ton = 'rouge' | 'orange' | 'jaune' | 'vert' | 'bleu' | 'violet';
interface Presentation { Icone: typeof Mail; ton: Ton; chemin: string }

/** Habillage d'un message qu'on ne doit pas rater ; null pour les messages ordinaires. */
export function presenter(m: MessageBoite): Presentation | null {
  const fiche = m.joueur ? `joueur/${m.joueur}` : `boite/${m.id}`;
  if (m.categorie === 'medical') return { Icone: Ambulance, ton: 'rouge', chemin: fiche };
  if (m.categorie === 'joueur' && m.sujet.startsWith('Suspension')) return { Icone: Ban, ton: 'orange', chemin: fiche };
  if (m.categorie === 'direction') return { Icone: Target, ton: m.cle === 'confiance' ? 'rouge' : 'violet', chemin: 'monclub' };
  if (m.categorie === 'contrat' && m.sujet.endsWith('a prolongé !')) return { Icone: CircleCheck, ton: 'vert', chemin: fiche };
  if (m.cle?.startsWith('fins:')) return { Icone: FileSignature, ton: 'orange', chemin: 'effectif/fin' };
  if (m.categorie !== 'transfert') return null;
  if (m.sujet.endsWith('a signé !')) return { Icone: CircleCheck, ton: 'vert', chemin: m.lien ?? fiche };
  if (m.sujet.endsWith('a quitté le club')) return { Icone: Coins, ton: 'vert', chemin: m.lien ?? fiche };
  if (m.sujet.endsWith("c'est non")) return { Icone: CircleX, ton: 'rouge', chemin: m.lien ?? 'mercato/offres' };
  return { Icone: Mail, ton: 'jaune', chemin: m.lien ?? 'mercato' };
}

/** Marque les messages comme lus puis ouvre la page. */
export function ouvrirEtLire(chemin: string, messages: MessageBoite[]): void {
  for (const m of messages) if (!m.lu) commande({ type: 'lireMessage', message: m.id }, true);
  aller(chemin);
}

interface Alerte extends Presentation { cle: string; titre: string; ligne: string; messages: MessageBoite[]; /** club qui propose */ club?: string }

function alertes(e: EtatJeu): Alerte[] {
  const man = e.managers[MOI];
  const club = man.club ? e.clubs[man.club] : null;
  const attente = actionsEnAttente(e, MOI);
  const nonLus = messagesPour(e, MOI).filter((m) => !m.lu);
  const res: Alerte[] = [];
  const joueurs = club ? club.effectif.map((id) => e.joueurs[id]).filter(Boolean) : [];
  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

  // offres et négociations : ce qui attend une réponse
  const dossier = (joueur: string) => nonLus.filter((m) => m.categorie === 'transfert' && m.joueur === joueur && !/(a signé !|a quitté le club|c'est non)$/.test(m.sujet));
  for (const o of attente.offresRecues) {
    res.push({ cle: o.id, club: o.acheteur, Icone: Mail, ton: 'jaune', chemin: 'mercato/recues', messages: dossier(o.joueur),
      titre: `${o.type === 'pret' ? 'Prêt demandé' : 'Offre'} pour ${e.joueurs[o.joueur].nom}`,
      ligne: `${e.clubs[o.acheteur].nom}${o.type === 'pret' ? '' : ` · ${montant(o.montant)}`}` });
  }
  for (const o of attente.contrePropositions) {
    res.push({ cle: o.id, club: o.vendeur ?? undefined, Icone: ArrowLeftRight, ton: 'jaune', chemin: 'mercato/offres', messages: dossier(o.joueur),
      titre: `À toi de répondre : ${e.joueurs[o.joueur].nom}`,
      ligne: o.statut === 'contre_club' ? 'Contre-proposition du club' : 'Le joueur veut mieux' });
  }
  // club d'accord : le contrat reste à proposer (remplace le message « Accord du club pour X »)
  const mesDossiers = club ? e.offres.filter((o) => o.acheteur === club.id && offreActive(o)) : [];
  for (const o of mesDossiers) {
    if (o.statut !== 'attente_joueur' || o.reflexion || o.accordPrincipe || o.dialogue?.at(-1)?.qui !== 'club') continue;
    res.push({ cle: o.id, Icone: Handshake, ton: 'jaune', chemin: 'mercato/offres', messages: dossier(o.joueur),
      titre: `À toi de jouer : ${e.joueurs[o.joueur].nom}`, ligne: 'Accord du club, propose un contrat au joueur' });
  }
  // dossiers en réflexion : rien à faire, on rappelle le jour de la réponse
  for (const o of mesDossiers) {
    if (!o.reflexion) continue;
    const n = o.decision - e.jour;
    res.push({ cle: o.id, Icone: Hourglass, ton: 'bleu', chemin: 'mercato/offres', messages: dossier(o.joueur),
      titre: `En cours : ${e.joueurs[o.joueur].nom}`,
      ligne: `${o.statut === 'attente_club' ? 'Le club' : 'Le joueur'} réfléchit · réponse ${n > 1 ? `dans ${n} j` : delaiReponse(n)}` });
  }

  // conclusions pas encore vues
  for (const m of nonLus) {
    if (!/(a signé !|a prolongé !|a quitté le club|c'est non)$/.test(m.sujet) || e.jour - m.jour > 30) continue;
    res.push({ ...presenter(m)!, cle: m.id, titre: m.sujet, ligne: formaterDate(m.jour), messages: [m] });
  }

  // indisponibles
  for (const j of joueurs) {
    if (j.blessure && j.blessure.jusqua > e.jour) {
      res.push({ cle: `bl-${j.id}`, Icone: Ambulance, ton: 'rouge', chemin: `joueur/${j.id}`, titre: `${j.nom} blessé`,
        ligne: `${j.blessure.libelle} · encore ${pluriel(j.blessure.jusqua - e.jour, 'jour')}`,
        messages: nonLus.filter((m) => m.categorie === 'medical' && m.joueur === j.id) });
    }
    if (j.suspension && j.suspension > 0) {
      res.push({ cle: `su-${j.id}`, Icone: Ban, ton: 'orange', chemin: `joueur/${j.id}`, titre: `${j.nom} suspendu`,
        ligne: `${j.suspension} match${j.suspension > 1 ? 's' : ''} à purger`,
        messages: nonLus.filter((m) => m.joueur === j.id && m.sujet.startsWith('Suspension')) });
    }
  }

  // contrats qui finissent en juin : rappelés toute la saison, en orange quand le temps presse (janvier à juin)
  const fins = joueurs.filter((j) => !j.pret && j.contrat && j.contrat.fin === e.saison).sort((a, b) => b.note - a.note);
  if (fins.length) {
    res.push({ cle: 'contrats', Icone: FileSignature, ton: dateDe(e.jour).mois <= 6 ? 'orange' : 'bleu', chemin: fins.length === 1 ? `joueur/${fins[0].id}` : 'effectif/fin',
      titre: `${pluriel(fins.length, 'contrat')} à prolonger`,
      ligne: `Fin en juin : ${fins.slice(0, 3).map((j) => j.nom).join(', ')}${fins.length > 3 ? '…' : ''}`,
      messages: nonLus.filter((m) => m.categorie === 'contrat' && !m.reponses) });
  }

  // direction
  const direction = nonLus.filter((m) => m.categorie === 'direction');
  if (club && man.confiance < 35) {
    res.push({ cle: 'confiance', Icone: TriangleAlert, ton: 'rouge', chemin: 'monclub', titre: 'La direction est inquiète',
      ligne: `Confiance ${Math.round(man.confiance)}/100`, messages: direction.filter((m) => m.cle === 'confiance') });
  }
  // une seule carte par sujet (les objectifs des saisons passées restent dans la boîte)
  const uniques = [...new Map([...direction].sort((a, b) => a.jour - b.jour).map((m) => [m.sujet, m])).values()];
  for (const m of uniques) {
    if (m.cle !== 'confiance') res.push({ ...presenter(m)!, chemin: `boite/${m.id}`, cle: m.id, titre: m.sujet, ligne: m.expediteur, messages: [m] });
  }

  // messages qui demandent une réponse : même compte que « À traiter » dans la boîte
  const aDecider = messagesADecider(e, MOI);
  const questions = messagesPour(e, MOI).filter((m) => aDecider.has(m.id) && m.categorie !== 'transfert');
  if (questions.length) {
    res.push({ cle: 'questions', Icone: MessageSquare, ton: 'violet', chemin: questions.length === 1 ? `boite/${questions[0].id}` : 'boite',
      titre: `${pluriel(questions.length, 'message')} à traiter`, ligne: questions.slice(0, 3).map((m) => m.expediteur).join(', '),
      messages: questions.length === 1 ? questions : [] });
  }
  return res;
}

/** Le bloc en haut du Bureau : tout ce qui compte, en grandes cartes cliquables. */
function APasManquer({ etat }: { etat: EtatJeu }) {
  const liste = alertes(etat);
  const emplois = actionsEnAttente(etat, MOI).offresEmploi;
  if (!liste.length && !emplois.length) return null;
  return (
    <section class="apm">
      <h2><TriangleAlert size={20} class="ic" /> À ne pas manquer <span class="apm-n">{liste.length + emplois.length}</span></h2>
      <div class="apm-grille">
        {emplois.map((o) => (
          <div class="apm-carte ton-violet" key={o.id}>
            <span class="apm-icone"><Briefcase size={24} /></span>
            <span class="apm-texte"><strong>Offre d'emploi : <NomClub etat={etat} id={o.club} /></strong><span>{o.texte}</span></span>
            <span class="apm-boutons">
              <button class="jaune petit" onClick={() => commande({ type: 'emploi', offre: o.id, accepter: true })}>Accepter</button>
              <button class="secondaire petit" onClick={() => commande({ type: 'emploi', offre: o.id, accepter: false })}>Refuser</button>
              <BoutonClub id={o.club} />
            </span>
          </div>
        ))}
        {liste.map((a) => {
          const carte = (
            <button class={`apm-carte ton-${a.ton}`} key={a.cle} onClick={() => ouvrirEtLire(a.chemin, a.messages)}>
              <span class="apm-icone"><a.Icone size={24} /></span>
              <span class="apm-texte"><strong>{a.titre}</strong><span>{a.ligne}</span></span>
              <ChevronRight size={20} class="apm-fleche" />
            </button>
          );
          return a.club ? <div class="apm-avec-club" key={a.cle}>{carte}<BoutonClub id={a.club} classe="secondaire petit" libelle="Club" /></div> : carte;
        })}
      </div>
    </section>
  );
}

/** Identité visuelle de la grande tuile hors championnat (couleurs et motifs : « tm-… » dans style.css). */
const HABILLAGES = {
  LDC: { classe: 'tm-ldc', Icone: Crown, genre: "Coupe d'Europe" },
  LE: { classe: 'tm-le', Icone: Flame, genre: "Coupe d'Europe" },
  LC: { classe: 'tm-lc', Icone: Hexagon, genre: "Coupe d'Europe" },
  coupe: { classe: 'tm-coupe', Icone: Trophy, genre: 'Coupe nationale' },
  barrage: { classe: 'tm-barrage', Icone: ArrowUpDown, genre: 'Montée ou maintien' },
};

function habillageDe(etat: EtatJeu, comp: string) {
  const type = etat.competitions[comp]?.type;
  if (type === 'europe') return HABILLAGES[comp as 'LDC' | 'LE' | 'LC'];
  return type === 'coupe' || type === 'barrage' ? HABILLAGES[type] : null;
}

function habillage(etat: EtatJeu, m: Match | null): string {
  const h = m ? habillageDe(etat, m.comp) : null;
  return h ? ` tm-comp ${h.classe}${estFinale(etat, m!) ? ' tm-finale' : ''}` : '';
}

function ProchainMatch({ etat, m, club }: { etat: EtatJeu; m: Match; club: string }) {
  const [v, n, d] = coteAvantMatch(etat, m);
  const dom = m.dom === club;
  const comp = etat.competitions[m.comp];
  const forme = (id: string) => (comp ? classementAffiche(etat, comp) : []).find((l) => l.club === id)?.forme.slice(-5) ?? [];
  const h = habillageDe(etat, m.comp);
  const finale = estFinale(etat, m);
  return (
    <div class="prochain">
      {h ? (
        <header class="tm-bandeau">
          <span class="tm-embleme"><h.Icone size={28} /></span>
          <div>
            <p class="tm-genre">Prochain match · {h.genre}</p>
            <h2 class="tm-nom">{nomCompetition(etat, m.comp)}</h2>
          </div>
          {!finale && <strong class="tm-tour">{m.tour.replace(/ \((aller|retour)\)$/, ' · $1')}</strong>}
        </header>
      ) : <p class="tm-titre">Prochain match · {m.tour}</p>}
      {finale && <strong class="tm-mot">Finale</strong>}
      <p class="tm-date">{!h && `${nomCompetition(etat, m.comp)} · `}{formaterDate(m.jour, true)}{m.neutre ? ' · terrain neutre' : dom ? <> · <Building2 size={14} class="ic" /> à domicile</> : <> · <Plane size={14} class="ic" /> à l'extérieur</>}</p>
      <div class="affiche">
        {[m.dom, m.ext].map((id, i) => (
          <>
            {i === 1 && (finale ? <span class="tm-coupe-centre"><Trophee comp={m.comp} taille={84} /></span> : <span class="tm-vs">VS</span>)}
            <a class="equipe" href={lien(`club/${id}`)} key={id}>
              <span class="tm-rond"><Ecusson club={etat.clubs[id]} taille={finale ? 66 : 52} /></span>
              <strong>{etat.clubs[id].nom}</strong>
              <Division etat={etat} comp={m.comp} club={id} />
              <span class="forme-serie">{forme(id).map((r, k) => <span key={k} class={`pastille-res r-${r}`}>{r}</span>)}</span>
            </a>
          </>
        ))}
      </div>
      <div class="tm-chances" title="Chances avant le match">
        {/* même sens que l'affiche : l'équipe à domicile à gauche */}
        <div class="barre-cotes">
          <i class={dom ? 'c-v' : 'c-d'} style={{ width: `${v * 100}%` }} />
          <i class="c-n" style={{ width: `${n * 100}%` }} />
          <i class={dom ? 'c-d' : 'c-v'} style={{ width: `${d * 100}%` }} />
        </div>
        <p><span class={dom ? 'c-v' : 'c-d'}>{dom ? 'Victoire' : 'Défaite'} {pourcent(v)}</span><span class="c-n">Nul {pourcent(n)}</span><span class={dom ? 'c-d' : 'c-v'}>{dom ? 'Défaite' : 'Victoire'} {pourcent(d)}</span></p>
      </div>
    </div>
  );
}

export function LigneMatch({ etat, m, club }: { etat: EtatJeu; m: Match; club: string }) {
  const adv = m.dom === club ? m.ext : m.dom;
  const r = resultat(m, club);
  return (
    <li>
      <a href={lien(`match/${m.id}`)} class="ligne-match">
        <small class="muet date">{formaterDate(m.jour)}</small>
        <small class="comp">{m.comp}</small>
        <span class="adv">{m.dom === club ? '' : '@ '}<Ecusson club={etat.clubs[adv]} taille={16} /> {etat.clubs[adv]?.nom}</span>
        <span class="score">{scoreTexte(m)}</span>
        {r && <span class={`pastille-res r-${r}`}>{r}</span>}
      </a>
    </li>
  );
}
