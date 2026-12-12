import { describe, expect, it } from 'vitest';
import { aisance, compoAuto, feuilleDuMatch, placesDuOnze, postesFormation } from '../src/club/compo';
import { appliquerCommande } from '../src/commandes';
import { avancerJour, prochainMatch } from '../src/index';
import { disponible } from '../src/util';
import { cloner, nouvellePartie } from './aide';

const base = nouvellePartie({ mode: 'solo', difficulte: 'moyen', managers: [{ id: 'm1', nom: 'T', club: 'rc-lens' }] });
const FORMATIONS = ['4-4-2', '4-3-3', '3-5-2', '5-3-2', '4-5-1'] as const;

describe('composition par poste', () => {
  it("met un joueur hors poste seulement quand aucun joueur du poste n'est libre", () => {
    for (const f of FORMATIONS) {
      const club = base.clubs['rc-lens'];
      const onze = compoAuto(base, club, f).titulaires;
      const postes = postesFormation(f);
      expect(onze).toHaveLength(11);
      for (const p of placesDuOnze(base, onze, f)) {
        if (p.aisance === 'naturel' || p.aisance === 'secondaire') continue;
        const libres = club.effectif.map((id) => base.joueurs[id])
          .filter((j) => disponible(j, base.jour) && !onze.includes(j.id) && ['naturel', 'secondaire'].includes(aisance(j, p.poste)));
        expect(libres.map((j) => j.nom), `${f} ${p.poste}`).toEqual([]);
      }
      expect(postes).toHaveLength(11);
    }
  });

  it("aligne au coup d'envoi le onze annoncé, même avec un titulaire suspendu", () => {
    const etat = cloner(base);
    const club = etat.clubs['rc-lens'];
    const m = prochainMatch(etat, 'rc-lens')!;
    while (etat.jour < m.jour) avancerJour(etat);
    appliquerCommande(etat, 'm1', { type: 'compo', ...compoAuto(etat, club) });
    const absent = etat.joueurs[club.tactique.titulaires[2]];
    absent.suspension = 1;
    const annonce = feuilleDuMatch(etat, club);
    expect(annonce.titulaires).not.toContain(absent.id);
    expect(annonce.changements).toHaveLength(1);
    avancerJour(etat);
    const joue = etat.matchs[m.id].compos![m.dom === 'rc-lens' ? 'dom' : 'ext'].slice(0, 11);
    expect(joue).toEqual(annonce.titulaires);
  });
});
