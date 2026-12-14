/**
 * Bouton « fiche du club » des propositions (offres, prêts, offres d'emploi) : la fiche s'ouvre par-dessus
 * l'écran en cours, et « Retour » la referme en laissant la proposition exactement où elle était.
 */
import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { Building2, ChevronLeft } from 'lucide-preact';
import { useJeu } from '../jeu/session';
import { EcranClub } from '../ecrans/club';
import { Modale } from './commun';
import '../negociation.css';

export function BoutonClub({ id, libelle = 'Fiche du club', classe = 'petit secondaire', children }: {
  id: string; libelle?: string; classe?: string; children?: ComponentChildren;
}) {
  const { etat } = useJeu();
  const [ouverte, setOuverte] = useState(false);
  const club = etat?.clubs[id];

  // un lien suivi depuis la fiche (un joueur, un entraîneur) la referme
  useEffect(() => {
    if (!ouverte) return;
    const fermer = () => setOuverte(false);
    window.addEventListener('hashchange', fermer);
    return () => window.removeEventListener('hashchange', fermer);
  }, [ouverte]);

  if (!club) return null;
  return (
    <>
      {/* souvent posé sur une carte cliquable : le clic ne doit pas ouvrir la négociation en dessous */}
      <button type="button" class={`bouton-club ${classe}`} title={`Fiche de ${club.nom}`} aria-label={`Fiche de ${club.nom}`}
        onClick={(ev) => { ev.stopPropagation(); setOuverte(true); }} onKeyDown={(ev) => ev.stopPropagation()}>
        {children ?? <><Building2 size={15} class="ic" /> {libelle}</>}
      </button>
      {ouverte && createPortal(
        <Modale titre={club.nom} fermer={() => setOuverte(false)} large>
          <button type="button" class="secondaire petit fiche-club-retour" onClick={() => setOuverte(false)}><ChevronLeft size={16} class="ic" /> Retour</button>
          <EcranClub id={id} moi={false} />
        </Modale>,
        document.body,
      )}
    </>
  );
}
