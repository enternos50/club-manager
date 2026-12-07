/**
 * Simulation longue en ligne de commande, avec rapport d'équilibre.
 * Usage : npm run sim -- --saisons 20 --graine 42 --blessures rares
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerPartie, simulerSaisons, type DonneesBase, type NiveauBlessures } from '../index';
import { indicateurs, instantane, type IndicateursSaison } from './rapport';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

export function chargerBase(): DonneesBase {
  return JSON.parse(readFileSync(join(RACINE, 'data/base-2025-26.json'), 'utf8')) as DonneesBase;
}

function arg(nom: string, defaut: string): string {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : defaut;
}

function main() {
  const saisons = Number(arg('saisons', '20'));
  const graine = arg('graine', '42');
  const blessures = arg('blessures', 'rares') as NiveauBlessures;
  const t0 = Date.now();
  const etat = creerPartie(chargerBase(), { graine, mode: 'spectateur', blessures });
  console.log(`Partie créée en ${Date.now() - t0} ms (${Object.keys(etat.joueurs).length} joueurs).`);
  const lignes: IndicateursSaison[] = [];
  let avant = instantane(etat);
  simulerSaisons(etat, saisons, (e) => {
    const ind = indicateurs(e, avant);
    avant = instantane(e);
    lignes.push(ind);
    console.log(`${ind.saison}: notes D1 ${ind.noteMoyenneTitulairesD1.toFixed(1)} | max ${ind.noteMax.toFixed(1)} | ≥90 ${ind.joueurs90} | ≥85 ${ind.joueurs85} | blessures/tit ${ind.blessuresParTitulaire.toFixed(2)} (${ind.dureeMoyenneBlessure.toFixed(1)} j) | retraites ${ind.retraites} | jeunes ${ind.jeunes} | transferts ${ind.transferts} prêts ${ind.prets} libres ${ind.signaturesLibres} | joueurs ${ind.joueurs} (libres ${ind.libres}) | effectifs ${ind.tailleEffectifMin}-${ind.tailleEffectifMax} | solde médian D1 ${(ind.soldeMedianD1 / 1e6).toFixed(0)} M€ [${(ind.soldeMin / 1e6).toFixed(0)} ; ${(ind.soldeMax / 1e6).toFixed(0)}] | buts/match ${ind.butsParMatch.toFixed(2)} | ${(Date.now() - t0) / 1000}s`);
    console.log('   champions : ' + ['L1', 'PL', 'LIGA', 'SA', 'BL', 'LDC', 'LE', 'LC'].map((c) => `${c} ${ind.champions[c] ?? '-'}`).join(', '));
  });
  const dossier = join(RACINE, 'rapports');
  mkdirSync(dossier, { recursive: true });
  const fichier = join(dossier, `simulation-${saisons}-saisons-${blessures}-${graine}.json`);
  writeFileSync(fichier, JSON.stringify(lignes, null, 1));
  console.log(`Terminé en ${((Date.now() - t0) / 1000).toFixed(1)} s. Rapport : ${fichier}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
