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
  if (remplacer) history.replaceState(null, '', cible);
  else location.hash = cible;
  if (remplacer) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function lien(chemin: string): string {
  return `#/${chemin}`;
}
