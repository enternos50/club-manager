/**
 * Le coach adjoint : une analyse de l'effectif au début de chaque mercato (1er juillet et 1er janvier).
 * Points forts, points faibles, postes à renforcer, joueurs à recruter et à faire progresser,
 * à partir de l'effectif réel et des résultats (saison passée en été, classement actuel en hiver).
 */
import { CHAMPIONNATS } from '../competitions/creation';
import { rangDans } from '../competitions/competition';
import { budgetDisponible } from '../marche/offres';
import { plafondPercu } from '../marche/valeur';
import { moyenne } from '../util';
import type { Club, EtatJeu, Joueur, Ligne } from '../types';

const NOMS: Record<Ligne, string> = { G: 'gardien', D: 'défense', M: 'milieu', A: 'attaque' };
const TITULAIRES: Record<Ligne, number> = { G: 1, D: 4, M: 4, A: 2 };
/** effectif souhaité par ligne (titulaires + remplaçants de niveau correct) */
const PROFONDEUR: Record<Ligne, number> = { G: 2, D: 7, M: 7, A: 4 };

export interface AnalyseAdjoint {
  resultats: string;
  forces: string[];
  faiblesses: string[];
  renforcer: Ligne[];
  recruter: { id: string; nom: string; age: number; note: number; ligne: Ligne; situation: string }[];
  progresser: string[];
}

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '').replace('.', ',')} M€` : `${Math.round(n / 1e3)} k€`);

export function analyseAdjoint(etat: EtatJeu, club: Club, ete: boolean): AnalyseAdjoint {
  const joueurs = club.effectif.map((id) => etat.joueurs[id]).filter((j): j is Joueur => !!j && j.clubId === club.id);
  const parLigne = (l: Ligne) => joueurs.filter((j) => j.ligne === l).sort((a, b) => b.note - a.note);
  const titulaires = (l: Ligne) => parLigne(l).slice(0, TITULAIRES[l]);
  const niveauLigne = (l: Ligne) => moyenne(titulaires(l).map((j) => j.note)) || 0;
  const lignes: Ligne[] = ['G', 'D', 'M', 'A'];
  const onze = lignes.flatMap(titulaires);
  const niveau = moyenne(onze.map((j) => j.note));

  // Résultats
  let resultats = '';
  const comp = club.ligue ? etat.competitions[club.ligue] : null;
  if (ete) {
    const h = club.historique.filter((x) => x.saison === etat.saison - 1 && CHAMPIONNATS[x.comp]).at(-1);
    resultats = h ? `La saison passée, nous avons terminé ${h.rang === 1 ? '1ers' : `${h.rang}es`} de ${CHAMPIONNATS[h.comp].nom}.` : 'Nouvelle saison, nouveau départ.';
  } else if (comp && comp.classement.length) {
    const rang = rangDans(comp, club.id);
    const l = comp.classement[rang - 1];
    const rangAtt = [...comp.classement].sort((a, b) => b.bp - a.bp).findIndex((x) => x.club === club.id) + 1;
    const rangDef = [...comp.classement].sort((a, b) => a.bc - b.bc).findIndex((x) => x.club === club.id) + 1;
    resultats = `À mi-saison, nous sommes ${rang === 1 ? '1ers' : `${rang}es`} avec ${l.pts} points. Attaque : ${l.bp} buts (${rangAtt}e du championnat), défense : ${l.bc} encaissés (${rangDef}e).`;
    if (rangAtt <= 4) resultats += ' Notre attaque est une des meilleures.';
    if (rangDef >= comp.classement.length - 4) resultats += ' Nous encaissons beaucoup trop.';
  }

  // Forces et faiblesses par ligne
  const tri = [...lignes].sort((a, b) => niveauLigne(b) - niveauLigne(a));
  const forces: string[] = [];
  const faiblesses: string[] = [];
  const meilleur = tri[0];
  if (niveauLigne(meilleur) >= niveau + 1) forces.push(`Notre ${NOMS[meilleur]} est notre point fort (${titulaires(meilleur).map((j) => j.nom).join(', ')}).`);
  const star = [...joueurs].sort((a, b) => b.note - a.note)[0];
  if (star) forces.push(`${star.nom} (${Math.round(star.note)}) est notre meilleur joueur.`);
  const jeunesTalents = joueurs.filter((j) => j.age <= 23 && plafondPercu(j) - j.note >= 6);
  if (jeunesTalents.length >= 3) forces.push(`Beaucoup de jeunes à fort potentiel : l'avenir est prometteur.`);

  const faible = tri[tri.length - 1];
  if (niveauLigne(faible) <= niveau - 1) faiblesses.push(`Notre ${NOMS[faible]} est en dessous du reste de l'équipe (${Math.round(niveauLigne(faible))} de moyenne, contre ${Math.round(niveau)}).`);
  const manques = lignes.filter((l) => parLigne(l).filter((j) => j.note >= niveau - 7).length < PROFONDEUR[l]);
  for (const l of manques) faiblesses.push(`Pas assez de profondeur en ${NOMS[l]} : une blessure et on manque de solutions.`);
  const ageOnze = moyenne(onze.map((j) => j.age));
  if (ageOnze >= 29.5) faiblesses.push(`Le onze type est vieillissant (${ageOnze.toFixed(1)} ans de moyenne).`);
  const finContrat = joueurs.filter((j) => j.contrat?.fin === etat.saison && onze.includes(j));
  if (finContrat.length) faiblesses.push(`Contrat qui se termine en juin pour ${finContrat.map((j) => j.nom).join(', ')} : à prolonger ou à vendre.`);
  if (!faiblesses.length) faiblesses.push('Pas de point faible évident : l\'effectif est équilibré.');

  // Postes à renforcer : la ligne la plus faible, puis celles qui manquent de profondeur
  const renforcer = [...new Set([...(niveauLigne(faible) <= niveau - 1 ? [faible] : []), ...manques])].slice(0, 2);
  if (!renforcer.length) renforcer.push(faible);

  // Joueurs à recruter : disponibles, dans nos moyens, et meilleurs que notre moins bon titulaire au poste
  const budget = budgetDisponible(etat, club);
  const recruter: AnalyseAdjoint['recruter'] = [];
  for (const l of renforcer) {
    const seuil = titulaires(l).at(-1)?.note ?? niveau - 5;
    const pistes = Object.values(etat.joueurs).filter((j) => j.ligne === l && j.clubId !== club.id && !j.pret && j.age <= 31
      && j.note > seuil + 1 && j.note <= niveau + 6
      && (j.clubId === null || j.enVente || j.contrat?.fin === etat.saison)
      && !(j.clubId && etat.clubs[j.clubId]?.manager && !j.enVente)
      && (j.clubId === null ? true : j.valeur <= Math.max(budget, 0) * 1.1))
      .sort((a, b) => b.note + (b.age <= 24 ? 1.5 : 0) - (a.note + (a.age <= 24 ? 1.5 : 0)));
    for (const j of pistes.slice(0, 2)) {
      recruter.push({
        id: j.id, nom: j.nom, age: j.age, note: Math.round(j.note), ligne: l,
        situation: j.clubId === null ? 'libre' : j.enVente ? `en vente (${etat.clubs[j.clubId!].court}, ~${fmt(j.valeur)})` : `fin de contrat (${etat.clubs[j.clubId!].court})`,
      });
    }
  }

  // Joueurs à faire progresser
  const progresser = jeunesTalents.sort((a, b) => (plafondPercu(b) - b.note) - (plafondPercu(a) - a.note)).slice(0, 3)
    .map((j) => `${j.nom} (${j.age} ans, ${Math.round(j.note)}) : gros potentiel${j.tempsJeu < 0.35 ? ', il lui faut du temps de jeu' : ', continue à le faire jouer'}.`);
  const espoir = [...(club.academie ?? [])].sort((a, b) => b.note - a.note)[0];
  if (espoir) progresser.push(`Au centre de formation, ${espoir.nom} (${espoir.age} ans) est le plus avancé.`);

  return { resultats, forces, faiblesses, renforcer, recruter, progresser };
}

/** Texte du message de l'adjoint. */
export function texteAnalyse(a: AnalyseAdjoint, budget: number): string {
  const l: string[] = [];
  if (a.resultats) l.push(a.resultats, '');
  l.push('Points forts :', ...a.forces.map((x) => `• ${x}`), '');
  l.push('Points faibles :', ...a.faiblesses.map((x) => `• ${x}`), '');
  l.push(`Postes à renforcer : ${a.renforcer.map((x) => NOMS[x]).join(', ')}. Budget transferts disponible : ${budget > 0 ? fmt(budget) : 'aucun'}.`, '');
  if (a.recruter.length) l.push('Pistes de recrutement :', ...a.recruter.map((r) => `• ${r.nom} (${r.age} ans, ${r.note}, ${NOMS[r.ligne]}) : ${r.situation}`), '');
  else l.push('Je n\'ai pas trouvé de joueur disponible dans nos moyens qui améliorerait le onze : regarde du côté des recruteurs.', '');
  if (a.progresser.length) l.push('À faire progresser :', ...a.progresser.map((x) => `• ${x}`));
  return l.join('\n').trim();
}
