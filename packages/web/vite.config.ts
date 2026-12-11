import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

/**
 * Génère sw.js à la construction : le service worker met en cache tous les fichiers de l'app
 * dès la première visite (jeu jouable hors connexion), et sa version change à chaque construction.
 */
function serviceWorker(): Plugin {
  return {
    name: 'club-manager-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const publics = readdirSync(join(__dirname, 'public')).map((f) => `./${f}`);
      const construits = Object.keys(bundle).map((f) => `./${f}`);
      const fichiers = ['./', './index.html', ...new Set([...publics, ...construits])].filter((f) => !f.endsWith('.map'));
      // le contenu des fichiers publics compte aussi : leurs noms ne changent pas (icônes, manifeste)
      const empreinte = createHash('sha1').update(fichiers.join('|'));
      for (const f of publics) empreinte.update(readFileSync(join(__dirname, 'public', f)));
      const version = empreinte.digest('hex').slice(0, 10);
      const source = readFileSync(join(__dirname, 'sw-modele.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__FICHIERS__', JSON.stringify(fichiers));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Version affichée en bas de l'accueil : commit construit + date, pour vérifier qu'on a la dernière version. */
function versionJeu(): string {
  let commit = 'dev';
  try { commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* hors dépôt git */ }
  const d = new Date();
  const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return `${commit} · ${date}`;
}

// base relative : l'app fonctionne quel que soit le dossier d'hébergement (Pages, sous-dossier…)
export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker()],
  define: { 'import.meta.env.VITE_VERSION_JEU': JSON.stringify(versionJeu()) },
  // lucide-preact tire preact 11 à la racine : une seule copie, sinon ses icônes ne s'affichent pas
  resolve: { dedupe: ['preact'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
