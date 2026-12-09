import { describe, expect, it } from 'vitest';
import { avancerJour, messagesPour } from '../src/index';
import { jourDe } from '../src/dates';
import { nouvellePartie } from './aide';

describe('coach adjoint', () => {
  it("analyse l'effectif à l'ouverture des mercatos d'hiver et d'été", () => {
    const etat = nouvellePartie({ mode: 'solo', managers: [{ id: 'm1', nom: 'T', club: 'olympique-de-marseille' }] });
    const s = etat.saison;
    while (etat.jour <= jourDe(s + 1, 1, 1)) avancerJour(etat);
    const tous = messagesPour(etat, 'm1').filter((m) => m.categorie === 'adjoint');
    expect(tous).toHaveLength(2); // dès le début de partie (1er juillet), puis en janvier
    const hiver = tous.filter((m) => m.sujet.includes('hiver'));
    expect(hiver).toHaveLength(1);
    expect(hiver[0].corps).toContain('À mi-saison');
    expect(hiver[0].corps).toContain('Points forts');
    expect(hiver[0].corps).toContain('Postes à renforcer');
    while (etat.jour <= jourDe(s + 1, 7, 1)) avancerJour(etat);
    const ete = messagesPour(etat, 'm1').filter((m) => m.categorie === 'adjoint');
    expect(ete).toHaveLength(3);
    expect(ete.some((m) => m.corps.includes('La saison passée'))).toBe(true);
  });
});
