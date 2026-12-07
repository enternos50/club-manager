/**
 * Démo en ligne de commande : une saison complète avec un club géré par un humain (scripté).
 * Usage : npm run demo -- --club olympique-de-marseille --graine demo
 */
import {
  actualitesPour, appliquerCommande, avancerJour, avancerJusquAuProchainMatch, cotesChampionnat, creerPartie, formaterDate,
  formaterMontant, libelleSaison, prochainMatch, type EtatJeu, type Match,
} from '../index';
import { chargerBase } from './sim-cli';

function arg(nom: string, defaut: string): string {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : defaut;
}

const clubId = arg('club', 'olympique-de-marseille');
const etat: EtatJeu = creerPartie(chargerBase(), {
  graine: arg('graine', 'demo'), mode: 'solo', managers: [{ id: 'moi', nom: 'Moi', club: clubId }],
});
const club = etat.clubs[clubId];
if (!club) throw new Error(`Club inconnu : ${clubId}`);
const ligue = club.ligue!;
const nom = (id: string) => etat.clubs[id]?.nom ?? id;

console.log(`\n⚠️  ${etat.avertissement}\n`);
console.log(`Saison ${libelleSaison(etat.saison)} — tu diriges ${club.nom} (${ligue}).`);
console.log(`Objectif du board : ${etat.managers.moi.objectif?.libelle}. Budget : ${formaterMontant(club.finances.solde)}.`);

const cotes = cotesChampionnat(etat, ligue, 300);
console.log('\nFavoris pour le titre :');
for (const c of cotes.slice(0, 5)) console.log(`  ${nom(c.club).padEnd(28)} ${(c.titre * 100).toFixed(0).padStart(3)} %`);
const nous = cotes.find((c) => c.club === clubId)!;
console.log(`  … ${club.nom} : titre ${(nous.titre * 100).toFixed(0)} %, top 4 ${(nous.top4 * 100).toFixed(0)} %, rang moyen ${nous.rangMoyen.toFixed(1)}`);

// Mercato scripté : une offre pour un bon joueur d'un club plus faible du même championnat.
const cible = Object.values(etat.joueurs)
  .filter((j) => j.clubId && j.clubId !== clubId && etat.clubs[j.clubId].ligue === ligue && j.age <= 27 && j.contrat)
  .sort((a, b) => b.note - a.note)
  .find((j) => etat.clubs[j.clubId!].reputation < club.reputation - 5 && j.valeur * 1.1 <= club.finances.solde * 0.5);
if (cible) {
  const montant = Math.round(cible.valeur * 1.1);
  const res = appliquerCommande(etat, 'moi', {
    type: 'offre',
    offre: { joueur: cible.id, type: 'transfert', montant, salaire: Math.round(cible.contrat!.salaire * 1.3), duree: 4, tempsDeJeu: 'titulaire' },
  });
  console.log(`\nMercato : offre de ${formaterMontant(montant)} pour ${cible.nom} (${cible.note}, ${nom(cible.clubId!)}) → ${res.message}`);
}

const ligneScore = (m: Match) => {
  const dom = m.dom === clubId, adv = nom(dom ? m.ext : m.dom);
  const [a, b] = m.score!;
  const [nousB, euxB] = dom ? [a, b] : [b, a];
  const res = nousB > euxB ? 'V' : nousB < euxB ? 'D' : m.tab ? ((dom ? m.tab[0] > m.tab[1] : m.tab[1] > m.tab[0]) ? 'V (tab)' : 'D (tab)') : 'N';
  return `${formaterDate(m.jour).padEnd(18)} ${m.comp.padEnd(5)} ${dom ? 'vs' : '@ '} ${adv.padEnd(28)} ${nousB}-${euxB}  ${res}`;
};

console.log('\nCalendrier joué :');
const saison = etat.saison;
while (etat.saison === saison) {
  const m = prochainMatch(etat, clubId);
  if (!m) { avancerJusquAuProchainMatch(etat, null, 400); if (!prochainMatch(etat, clubId)) break; continue; }
  avancerJusquAuProchainMatch(etat, clubId, 400);
  const joue = etat.matchs[m.id];
  if (joue?.joue) console.log('  ' + ligneScore(joue));
  // Tout le reste est automatique (compo, tactique) ; on accepte les réponses de l'ordinateur telles quelles.
}

// Fin de saison : on avance jusqu'au 1er juillet suivant.
while (etat.saison === saison) avancerJour(etat);

const champ = etat.palmares.filter((p) => p.saison === saison);
console.log(`\nPalmarès ${libelleSaison(saison)} :`);
for (const p of champ) console.log(`  ${p.nom.padEnd(28)} ${nom(p.vainqueur)}`);
const hist = etat.managers.moi.historique.at(-1);
if (hist) console.log(`\nBilan : ${hist.rang ?? '?'}e — objectif « ${hist.objectif} » ${hist.atteint ? 'atteint ✅' : 'manqué ❌'}. Confiance du board : ${etat.managers.moi.confiance.toFixed(0)}/100.`);
console.log(`Finances : ${formaterMontant(etat.clubs[clubId].finances.solde)}.`);
console.log('\nDernières actualités :');
for (const a of actualitesPour(etat, 'moi', 8)) console.log(`  [${formaterDate(a.jour)}] ${a.texte}`);
