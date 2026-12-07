/** Navigation par l'adresse (#/ecran/param) : le bouton « retour » du téléphone fonctionne. */
import { useEffect, useState } from 'preact/hooks';

export interface Route { ecran: string; params: string[]; query: URLSearchParams }

function lire(): Route {
  const brut = location.hash.replace(/^#\/?/, '');
  const [chemin, q = ''] = brut.split('?');
  const morceaux = chemin.split('/').filter(Boolean).map(decodeURIComponent);
  return { ecran: morceaux[0] ?? '', params: morceaux.slice(1), query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(lire);
  useEffect(() => {
    const f = () => { setRoute(lire()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return route;
}

export function aller(chemin: string, remplacer = false): void {
  const cible = `#/${chemin}`;
  if (remplacer) { history.replaceState(null, '', cible); pile[pile.length - 1] = location.hash; }
  else location.hash = cible;
  if (remplacer) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function lien(chemin: string): string {
  return `#/${chemin}`;
}

// ── Retour ──
// Pile des adresses visitées dans l'app : « Retour » revient à la page précédente si elle est dans l'app,
// sinon à la page parente logique (ex. fiche joueur → effectif).
const pile: string[] = [location.hash];
window.addEventListener('hashchange', () => {
  const h = location.hash;
  if (pile.length > 1 && pile[pile.length - 2] === h) pile.pop();
  else if (pile[pile.length - 1] !== h) pile.push(h);
});

export function retour(parent: string): void {
  if (pile.length > 1) history.back();
  else aller(parent, true);
}
