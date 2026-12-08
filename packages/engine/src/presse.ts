/**
 * Conférences de presse : avant les grands matchs (derby, choc au sommet, demi-finale ou finale de coupe,
 * soirée européenne) et après les résultats marquants (lourde victoire ou défaite, séries).
 * Chaque conférence est un message de la boîte (catégorie « presse ») avec trois réponses.
 * Au plus une par semaine et par manager.
 */
import { ajouterMessage } from './boite';
import { borner, rng, type Rng } from './rng';
import type { Club, EtatJeu, Joueur, ManagerId, Match, MessageBoite } from './types';

export const DELAI_PRESSE = 7;

type Situation = 'derby' | 'sommet' | 'coupe' | 'europe' | 'gros-score' | 'lourde-defaite' | 'serie-victoires' | 'serie-defaites';

const DERBYS: [string, string][] = [
  ['paris-saint-germain', 'olympique-de-marseille'], ['paris-saint-germain', 'paris-fc'], ['ogc-nice', 'as-monaco'],
  ['olympique-lyonnais', 'olympique-de-marseille'], ['manchester-city', 'manchester-united'], ['liverpool', 'everton'],
  ['arsenal', 'tottenham-hotspur'], ['arsenal', 'chelsea'], ['chelsea', 'tottenham-hotspur'], ['real-madrid', 'atletico-madrid'],
  ['real-madrid', 'fc-barcelone'], ['fc-seville', 'real-betis'], ['athletic-club', 'real-sociedad'], ['ac-milan', 'inter-milan'],
  ['inter-milan', 'juventus'], ['as-rome', 'lazio-rome'], ['juventus', 'torino'], ['fc-cologne', 'monchengladbach'],
  ['werder-breme', 'hambourg-sv'], ['borussia-dortmund', 'bayern-munich'], ['newcastle-united', 'sunderland'], ['valence-cf', 'villarreal-cf'],
];

export function estDerby(a: string, b: string): boolean {
  return DERBYS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

function etatPresse(etat: EtatJeu, manager: ManagerId) {
  etat.presse ??= {};
  return (etat.presse[manager] ??= { derniere: -999, pression: 0, vues: [] });
}

function matchsDe(etat: EtatJeu, club: string, jour: number): Match[] {
  return Object.values(etat.matchs).filter((m) => m.jour === jour && (m.dom === club || m.ext === club));
}

const joueursDe = (etat: EtatJeu, club: Club): Joueur[] => club.effectif.map((id) => etat.joueurs[id]).filter((j): j is Joueur => !!j);

// ───────────────────────── Détection ─────────────────────────

interface Sujet { situation: Situation; adversaire: Club; domicile: boolean; match: Match; joueur?: Joueur; n?: number; priorite: number }

function sujetAvant(etat: EtatJeu, club: Club): Sujet | null {
  const m = matchsDe(etat, club.id, etat.jour + 1).find((x) => !x.joue);
  if (!m) return null;
  const adversaire = etat.clubs[m.dom === club.id ? m.ext : m.dom];
  if (!adversaire) return null;
  const comp = etat.competitions[m.comp];
  const base = { adversaire, domicile: m.dom === club.id, match: m };
  if (comp?.type === 'coupe' && /finale|demi/i.test(m.tour)) return { ...base, situation: 'coupe', priorite: /finale/i.test(m.tour) && !/demi/i.test(m.tour) ? 9 : 7 };
  if (estDerby(club.id, adversaire.id)) return { ...base, situation: 'derby', priorite: 8 };
  if (comp?.type === 'championnat') {
    const rang = (id: string) => comp.classement.findIndex((l) => l.club === id) + 1;
    const joues = comp.classement.find((l) => l.club === club.id)?.j ?? 0;
    if (joues >= 6 && rang(club.id) <= 3 && rang(adversaire.id) <= 3) return { ...base, situation: 'sommet', priorite: 7 };
  }
  if (comp?.type === 'europe') {
    const tardif = comp.tourActuel >= 0;
    return { ...base, situation: 'europe', priorite: tardif ? 8 : 5 };
  }
  return null;
}

function sujetApres(etat: EtatJeu, club: Club, r: Rng): Sujet | null {
  const m = matchsDe(etat, club.id, etat.jour).find((x) => x.joue && x.score && x.compos && x.notes);
  if (!m || !m.score) return null;
  const adversaire = etat.clubs[m.dom === club.id ? m.ext : m.dom];
  const cote = m.dom === club.id ? 0 : 1;
  const pour = m.score[cote], contre = m.score[1 - cote];
  const base = { adversaire, domicile: cote === 0, match: m };
  const comp = etat.competitions[m.comp];
  const forme = comp?.type === 'championnat' ? comp.classement.find((l) => l.club === club.id)?.forme ?? [] : [];
  const serie = (c: 'V' | 'D') => { let n = 0; for (let i = forme.length - 1; i >= 0 && forme[i] === c; i--) n++; return n; };
  const mien = new Set(m.compos![cote === 0 ? 'dom' : 'ext']);
  const notes = [...mien].map((id) => ({ j: etat.joueurs[id], n: m.notes![id] ?? 6 })).filter((x) => x.j && x.j.clubId === club.id);
  if (!notes.length) return null;
  const meilleur = [...notes].sort((a, b) => b.n - a.n)[0].j;
  const pire = [...notes].sort((a, b) => a.n - b.n)[0].j;
  if (serie('D') >= 3) return { ...base, situation: 'serie-defaites', n: serie('D'), joueur: pire, priorite: 8 };
  if (pour - contre <= -3) return { ...base, situation: 'lourde-defaite', joueur: pire, priorite: 8 };
  if (serie('V') >= 4) return { ...base, situation: 'serie-victoires', n: serie('V'), joueur: meilleur, priorite: 6 };
  if (pour - contre >= 3) return { ...base, situation: 'gros-score', joueur: meilleur, priorite: 6 };
  void r;
  return null;
}

// ───────────────────────── Questions ─────────────────────────

type Ton = 'confiant' | 'prudent' | 'agressif' | 'proteger' | 'critiquer' | 'assume' | 'eloge' | 'collectif';

interface Question { sujet: string; corps: string; reponses: { id: Ton; texte: string }[] }

function construire(s: Sujet, club: Club, r: Rng): Question {
  const adv = s.adversaire.court;
  const moi = club.court;
  const lieu = s.domicile ? `à domicile face à ${adv}` : `sur le terrain de ${adv}`;
  const nom = s.joueur?.nom ?? 'votre joueur';
  const vote = (xs: string[]) => r.choisir(xs);
  switch (s.situation) {
    case 'derby':
      return {
        sujet: `Conférence de presse : le derby contre ${adv}`,
        corps: vote([
          `Coach, demain c'est le derby ${lieu}. L'ambiance va être électrique : dans quel état d'esprit abordez-vous ce match ?`,
          `Un derby ${s.domicile ? 'à la maison' : 'chez le voisin'} contre ${adv}, ça ne ressemble à aucun autre match. Vous le sentez comment, ce rendez-vous ?`,
          `${moi} - ${adv}, c'est le match que tout le monde attend. Est-ce que la pression est différente cette semaine ?`,
        ]),
        reponses: [
          { id: 'confiant', texte: vote(['Nous sommes prêts, nous irons le gagner.', "Mes joueurs sont en confiance, c'est nous qui ferons la différence."]) },
          { id: 'prudent', texte: vote(["Un derby, ça ne se prépare pas comme un autre match. On reste humbles et concentrés.", "Respect pour l'adversaire : tout peut arriver dans ce genre de match."]) },
          { id: 'agressif', texte: vote([`${adv} est peut-être favori sur le papier, mais pas sur le terrain.`, `Ils parlent beaucoup du côté de ${adv}. Nous répondrons sur la pelouse.`]) },
        ],
      };
    case 'sommet':
      return {
        sujet: `Conférence de presse : le choc contre ${adv}`,
        corps: vote([
          `Coach, ${moi} reçoit ${adv} dans un choc entre deux prétendants au titre. Ce match peut-il déjà faire basculer la saison ?`,
          `Duel au sommet demain contre ${adv} : est-ce un match à ne pas perdre ?`,
          `Les deux meilleures équipes du moment se retrouvent. Vous attendez-vous à un match fermé ?`,
        ]),
        reponses: [
          { id: 'confiant', texte: vote(['Nous sommes en haut du classement pour de bonnes raisons. Nous voulons gagner.', 'Ce genre de match, on aime ça : nous serons à la hauteur.']) },
          { id: 'prudent', texte: vote(["Ce n'est qu'un match parmi trente-huit, mais nous le préparons avec sérieux.", 'Rien ne se décide en un soir. Nous gardons la tête froide.']) },
          { id: 'agressif', texte: vote([`${adv} est bon, mais je ne les ai pas vus gagner contre des équipes comme la nôtre.`, `Nous n'avons pas peur de ${adv}, bien au contraire.`]) },
        ],
      };
    case 'coupe':
      return {
        sujet: `Conférence de presse : ${s.match.tour.toLowerCase()} contre ${adv}`,
        corps: vote([
          `Coach, une ${/finale/i.test(s.match.tour) ? 'finale' : 'demi-finale'} de coupe contre ${adv} : vous rêvez d'un trophée ?`,
          `La coupe vous tend les bras. Comment gérez-vous un match où tout se joue en quatre-vingt-dix minutes ?`,
          `${adv} se dresse devant ${moi} dans cette coupe. Êtes-vous favori ?`,
        ]),
        reponses: [
          { id: 'confiant', texte: vote(['Oui, nous voulons ce trophée et nous irons le chercher.', 'Nous sommes là pour aller au bout.']) },
          { id: 'prudent', texte: vote(['La coupe est cruelle : nous respectons tout le monde.', "Il n'y a pas de favori dans un match comme celui-là."]) },
          { id: 'agressif', texte: vote([`${adv} devra être meilleur que nous pour passer.`, "Peu importe l'adversaire, nous voulons gagner."]) },
        ],
      };
    case 'europe':
      return {
        sujet: `Conférence de presse : soirée européenne contre ${adv}`,
        corps: vote([
          `Coach, ${moi} affronte ${adv} en Europe ${lieu}. Que représente ce match pour le club ?`,
          `Une nouvelle soirée de coupe d'Europe contre ${adv}. Quelles sont vos ambitions sur la scène continentale ?`,
          `${adv} n'est pas un inconnu pour vous. Comment comptez-vous l'aborder ?`,
        ]),
        reponses: [
          { id: 'confiant', texte: vote(["Nous avons l'ambition d'aller loin dans cette compétition.", 'Nous sommes capables de battre n\'importe qui.']) },
          { id: 'prudent', texte: vote(["L'Europe demande de l'humilité : nous allons les respecter.", 'Il faudra être solides et efficaces.']) },
          { id: 'agressif', texte: vote([`${adv} n'a pas le niveau d'un favori, nous allons le montrer.`, 'Nous ne venons pas pour faire de la figuration.']) },
        ],
      };
    case 'gros-score':
      return {
        sujet: `Conférence de presse : après le succès contre ${adv}`,
        corps: vote([
          `Large victoire contre ${adv} ! Coach, ${nom} a été éblouissant. Est-ce votre meilleur match de la saison ?`,
          `Une démonstration face à ${adv}. Est-ce un message envoyé au reste du championnat ?`,
          `${nom} a brillé ce soir. Est-il l'homme de cette victoire ?`,
        ]),
        reponses: [
          { id: 'eloge', texte: vote([`${nom} a été remarquable, il mérite tous les éloges.`, `Quand ${nom} joue comme ça, nous sommes difficiles à battre.`]) },
          { id: 'collectif', texte: vote(["C'est avant tout une victoire du collectif.", 'Chacun a fait son travail, il ne faut pas isoler un joueur.']) },
          { id: 'prudent', texte: vote(['Très bien, mais nous gardons les pieds sur terre. Le prochain match sera difficile.', 'On savoure une soirée et on se remet au travail.']) },
        ],
      };
    case 'lourde-defaite':
      return {
        sujet: `Conférence de presse : après la défaite contre ${adv}`,
        corps: vote([
          `Lourde défaite contre ${adv} ce soir. Coach, ${nom} a semblé en difficulté. Que lui dites-vous ?`,
          `Une soirée très difficile pour ${moi}. Qui porte la responsabilité de ce résultat ? ${nom} en particulier est passé à côté.`,
          `Le score est sévère. ${nom} était loin de son niveau : comptez-vous le garder dans le onze ?`,
        ]),
        reponses: [
          { id: 'proteger', texte: vote([`Je ne laisserai personne s'en prendre à ${nom} : nous avons perdu ensemble.`, `${nom} a travaillé dur, il aura ma confiance.`]) },
          { id: 'critiquer', texte: vote([`${nom} n'était pas à son niveau, il devra se remettre en question.`, `On ne peut pas tolérer un tel match de la part de ${nom}.`]) },
          { id: 'assume', texte: vote(["Je prends la responsabilité de cette défaite.", "C'est à moi de trouver les solutions. Les joueurs n'y sont pour rien."]) },
        ],
      };
    case 'serie-victoires':
      return {
        sujet: `Conférence de presse : ${s.n} victoires d'affilée`,
        corps: vote([
          `${s.n} victoires de suite ! Coach, ${moi} est-il candidat à plus que ses objectifs initiaux ?`,
          `La série continue après ${adv}. Quel est le secret de cette réussite ?`,
          `${nom} est en grande forme. Cette série peut-elle vous mener loin ?`,
        ]),
        reponses: [
          { id: 'confiant', texte: vote(['Nous sommes sur une dynamique formidable et nous voulons la prolonger.', 'Nous avons les moyens de viser plus haut.']) },
          { id: 'prudent', texte: vote(["Pas d'euphorie : une série peut s'arrêter très vite.", 'Les objectifs restent les mêmes, on prend les matchs un par un.']) },
          { id: 'eloge', texte: vote([`${nom} et ses coéquipiers méritent ce qui leur arrive.`, 'Mes joueurs travaillent énormément et cela se voit.']) },
        ],
      };
    default:
      return {
        sujet: `Conférence de presse : ${s.n} défaites de suite`,
        corps: vote([
          `${s.n} défaites consécutives, coach. Votre avenir est-il menacé ?`,
          `${moi} s'enfonce. Faut-il craindre une crise ?`,
          `Après ${adv}, la série noire continue. Avez-vous perdu votre vestiaire ?`,
        ]),
        reponses: [
          { id: 'confiant', texte: vote(['Je crois en mes joueurs, nous allons sortir de cette série.', 'Le travail finira par payer, je suis confiant.']) },
          { id: 'assume', texte: vote(["Je suis le premier responsable et j'assume.", 'Les résultats ne sont pas bons, je prends ma part.']) },
          { id: 'critiquer', texte: vote(['Certains joueurs doivent se réveiller, et vite.', "Il va falloir plus d'engagement de la part de tout le monde."]) },
        ],
      };
  }
}

// ───────────────────────── Génération ─────────────────────────

/** À appeler chaque jour, après les matchs : crée au plus une conférence par semaine et par manager humain. */
export function presseJour(etat: EtatJeu): void {
  for (const man of Object.values(etat.managers)) {
    if (!man.club) continue;
    const club = etat.clubs[man.club];
    if (!club || club.manager !== man.id) continue;
    const p = etatPresse(etat, man.id);
    resoudrePression(etat, man.id, club, p);
    if (etat.jour - p.derniere < DELAI_PRESSE) continue;
    const r = rng(etat.graine, 'presse', man.id, etat.jour);
    const apres = sujetApres(etat, club, r);
    const avant = sujetAvant(etat, club);
    const sujet = [apres, avant].filter((x): x is Sujet => !!x).sort((a, b) => b.priorite - a.priorite)[0];
    if (!sujet || !r.chance(sujet.priorite >= 8 ? 0.8 : 0.55)) continue;
    const q = construire(sujet, club, r);
    p.derniere = etat.jour;
    ajouterMessage(etat, {
      manager: man.id, categorie: 'presse', expediteur: r.choisir(['Journaliste de L\'Équipe', 'Journaliste de Canal Sport', 'Envoyé spécial de Foot Radio', 'Correspondant de la presse locale']),
      joueur: sujet.joueur?.id, sujet: q.sujet, corps: q.corps, reponses: q.reponses,
      cle: `presse:${sujet.situation}`,
    });
  }
}

/** Les attentes créées par la conférence précédente pèsent sur le prochain résultat. */
function resoudrePression(etat: EtatJeu, manager: ManagerId, club: Club, p: { pression: number }): void {
  if (!p.pression) return;
  const m = matchsDe(etat, club.id, etat.jour).find((x) => x.joue && x.score);
  if (!m || !m.score) return;
  const cote = m.dom === club.id ? 0 : 1;
  const d = m.score[cote] - m.score[1 - cote];
  const man = etat.managers[manager];
  if (d > 0 && p.pression > 0) man.confiance = borner(man.confiance + 0.3 * p.pression, 0, 100);
  else if (d < 0 && p.pression > 0) man.confiance = borner(man.confiance - 0.4 * p.pression, 0, 100);
  p.pression = 0;
}

// ───────────────────────── Réponses ─────────────────────────

interface Effet { equipe: number; joueur: number; direction: number; pression: number }
export const EFFETS_PRESSE: Record<Ton, Effet> = {
  confiant: { equipe: 2, joueur: 0, direction: 1, pression: 6 },
  prudent: { equipe: 1, joueur: 0, direction: 1, pression: 0 },
  agressif: { equipe: 3, joueur: 0, direction: -0.5, pression: 4 },
  proteger: { equipe: 1, joueur: 8, direction: 0, pression: 0 },
  critiquer: { equipe: 0, joueur: -10, direction: 1, pression: 0 },
  assume: { equipe: 2, joueur: 3, direction: 0.5, pression: 3 },
  eloge: { equipe: 1, joueur: 6, direction: 0.5, pression: 2 },
  collectif: { equipe: 3, joueur: -1, direction: 0.5, pression: 0 },
};

/** Applique la réponse à une conférence de presse. Renvoie null si le message n'en est pas une. */
export function repondrePresse(etat: EtatJeu, manager: ManagerId, id: string, reponse: string): { ok: boolean; message: string } | null {
  const m: MessageBoite | undefined = (etat.boite ?? []).find((x) => x.id === id && x.manager === manager);
  if (!m || m.categorie !== 'presse') return null;
  if (m.reponseChoisie) return { ok: false, message: 'Tu as déjà répondu à cette question.' };
  const choix = m.reponses?.find((r) => r.id === reponse);
  if (!choix) return { ok: false, message: 'Réponse inconnue.' };
  const e = EFFETS_PRESSE[reponse as Ton];
  const man = etat.managers[manager];
  const club = man?.club ? etat.clubs[man.club] : null;
  m.reponseChoisie = choix.id;
  m.lu = true;
  if (e && club && man) {
    for (const j of joueursDe(etat, club)) j.moral = borner(j.moral + e.equipe, 5, 100);
    const vedette = m.joueur ? etat.joueurs[m.joueur] : undefined;
    if (vedette && vedette.clubId === club.id) vedette.moral = borner(vedette.moral + e.joueur, 5, 100);
    man.confiance = borner(man.confiance + e.direction, 0, 100);
    etatPresse(etat, manager).pression += e.pression;
  }
  return { ok: true, message: 'Réponse donnée aux journalistes.' };
}
