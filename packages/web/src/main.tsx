import { render } from 'preact';
import { App } from './app';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { reprendreApresRechargement } from './jeu/enligne';

render(<App />, document.getElementById('app')!);
reprendreApresRechargement();

// Hors connexion et installation (seulement dans la version construite).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

// Outils de test (version de développement uniquement).
if (import.meta.env.DEV) {
  void import('./jeu/session').then((s) => { (window as unknown as { __session: typeof s }).__session = s; });
}
