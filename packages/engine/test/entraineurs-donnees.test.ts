/**
 * Entraîneurs, lot 1 : fichier des vrais entraîneurs, génération initiale, invariant « club humain »,
 * migration d'une ancienne sauvegarde, déterminisme et aller-retour JSON.
 */
import { describe, expect, it } from 'vitest';
import { avancerJour, creerPartie, deserialiser, mettreAJourPartie, serialiser, type EtatJeu } from '../src/index';
import { validerReels, type EntraineurReel } from '../src/entraineurs/generation';
import { base2025, cloner, entraineurs2025, moyenne, nouvellePartie } from './aide';

const ia = (etat: EtatJeu) => Object.values(etat.entraineurs!).filter((e) => !e.manager);

function correlation(xs: number[], ys: number[]): number {
  const mx = moyenne(xs), my = moyenne(ys);
  let a = 0, b = 0, c = 0;
  xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); b += (x - mx) ** 2; c += (ys[i] - my) ** 2; });
  return a / Math.sqrt(b * c);
}

describe('entraîneurs : données et génération', () => {
  const etat = nouvellePartie({ graine: 'coachs' });

  it('le fichier livré est valide : au moins 200 entrées, aucun club inconnu', () => {
    const reels = entraineurs2025();
    const clubs = new Set(base2025().clubs.map((c) => c.id));
    expect(reels.every((r) => clubs.has(r.club))).toBe(true);
    expect(validerReels(etat, reels).length).toBeGreaterThanOrEqual(200);
  });

  it('les vrais entraîneurs sont chargés et leur stature convertie', () => {
    const reels = ia(etat).filter((e) => e.reel);
    expect(reels.filter((e) => e.statut === 'poste').length).toBeGreaterThanOrEqual(200);
    const parStature = (s: number) => entraineurs2025().filter((r) => r.stature === s).map((r) => etat.entraineurs![`r-${r.club}`]).filter(Boolean);
    const s5 = parStature(5), s3 = parStature(3), s1 = parStature(1);
    expect(s5.every((e) => e.reputation >= 84 && e.competence >= 76)).toBe(true);
    expect(s1.every((e) => e.reputation <= 38)).toBe(true);
    expect(moyenne(s5.map((e) => e.competence))).toBeGreaterThan(moyenne(s3.map((e) => e.competence)));
    expect(moyenne(s3.map((e) => e.competence))).toBeGreaterThan(moyenne(s1.map((e) => e.competence)));
    for (const e of reels) {
      expect(e.competence).toBeGreaterThanOrEqual(25);
      expect(e.competence).toBeLessThanOrEqual(95);
      expect(e.reputation).toBeGreaterThanOrEqual(5);
      expect(e.reputation).toBeLessThanOrEqual(97);
      expect(e.avant).toBeDefined();
      expect(e.nom.length).toBeGreaterThan(2);
    }
    // moyenne raisonnable en D1 (la conception vise environ 62)
    const d1 = reels.filter((e) => e.club && ['L1', 'PL', 'LIGA', 'SA', 'BL'].includes(etat.clubs[e.club].ligue ?? ''));
    expect(moyenne(d1.map((e) => e.competence))).toBeGreaterThan(56);
    expect(moyenne(d1.map((e) => e.competence))).toBeLessThan(70);
  });

  it('un coach par club de l’ordinateur, aucun sur un club humain ; le vrai coach d’un club humain est libre', () => {
    const e = nouvellePartie({ graine: 'coachs-humain', mode: 'solo', managers: [{ id: 'moi', nom: 'Moi', club: 'paris-saint-germain' }] });
    for (const c of Object.values(e.clubs)) {
      if (c.manager) expect(c.entraineur).toBeNull();
      else expect(c.entraineur && e.entraineurs![c.entraineur].club).toBe(c.id);
    }
    const reel = e.entraineurs!['r-paris-saint-germain'];
    expect(reel.statut).toBe('libre');
    const humain = e.entraineurs![e.managers.moi.entraineur!];
    expect(humain.manager).toBe('moi');
    expect(humain.periodes).toHaveLength(1);
    expect(humain.periodes[0]).toMatchObject({ club: 'paris-saint-germain', fin: null });
  });

  it('noms inventés uniques, compétence corrélée au club, âges plausibles, vivier de libres ≈ 22 %', () => {
    const joueurs = new Set(Object.values(etat.joueurs).map((j) => j.nomComplet));
    const inventes = ia(etat).filter((e) => !e.reel);
    expect(inventes.length).toBeGreaterThan(40);
    expect(inventes.filter((e) => joueurs.has(e.nomComplet)).length).toBe(0);
    const enPoste = ia(etat).filter((e) => e.statut === 'poste');
    expect(correlation(enPoste.map((e) => e.competence), enPoste.map((e) => etat.clubs[e.club!].reputation))).toBeGreaterThan(0.5);
    for (const e of inventes.filter((x) => x.statut === 'poste')) {
      expect(e.age).toBeGreaterThanOrEqual(33);
      expect(e.age).toBeLessThanOrEqual(70);
    }
    expect(ia(etat).every((e) => e.age <= 74)).toBe(true);
    const libres = ia(etat).filter((e) => e.statut === 'libre').length;
    const n = Object.keys(etat.clubs).length;
    expect(libres / n).toBeGreaterThan(0.18);
    expect(libres / n).toBeLessThan(0.26);
    // quelques coachs libres renommés pour les grands clubs
    expect(ia(etat).filter((e) => e.statut === 'libre' && e.reputation >= 60).length).toBeGreaterThanOrEqual(4);
  });

  it('fichier de test : entrées valides chargées, entrées invalides ignorées ; sans fichier, tous les coachs sont inventés', () => {
    const factice = [
      { club: 'aj-auxerre', nom: 'Jean Essai', nationalite: 'France', naissance: 1980, stature: 3 },
      { club: 'aj-auxerre', nom: 'Doublon Club', nationalite: 'France', naissance: 1980, stature: 3 },
      { club: 'club-inconnu', nom: 'Personne Ici', nationalite: 'France', naissance: 1980, stature: 2 },
      { club: 'fc-lorient', nom: 'Trop Grand', nationalite: 'France', naissance: 1980, stature: 7 },
      { club: 'fc-metz', nom: 'Trop Vieux', nationalite: 'France', naissance: 1930, stature: 2 },
      { club: 'fc-nantes', nationalite: 'France', naissance: 1975, stature: 2 },
    ] as unknown as EntraineurReel[];
    const e = creerPartie(base2025(), { graine: 'factice', mode: 'spectateur' }, factice);
    expect(validerReels(e, factice)).toHaveLength(1);
    const reels = ia(e).filter((x) => x.reel);
    expect(reels).toHaveLength(1);
    expect(reels[0]).toMatchObject({ id: 'r-aj-auxerre', nomComplet: 'Jean Essai', nom: 'J. Essai', club: 'aj-auxerre', origine: 'reel' });
    expect(reels[0].age).toBe(2025 - 1980);
    // repli : pas de fichier
    const sans = creerPartie(base2025(), { graine: 'factice', mode: 'spectateur' });
    expect(ia(sans).some((x) => x.reel)).toBe(false);
    expect(Object.values(sans.clubs).every((c) => !!c.entraineur)).toBe(true);
  });

  it('déterministe ; aller-retour JSON sans perte', () => {
    const a = nouvellePartie({ graine: 'coachs' });
    expect(JSON.stringify(a.entraineurs)).toBe(JSON.stringify(etat.entraineurs));
    const copie = deserialiser(serialiser(etat));
    expect(copie.entraineurs).toEqual(etat.entraineurs);
    expect(copie.pantheon).toEqual([]);
  });
});

/** Ancienne sauvegarde : tout ce qui concerne les entraîneurs est retiré. */
function sansEntraineurs(etat: EtatJeu): EtatJeu {
  const e = cloner(etat);
  delete e.entraineurs;
  delete e.pantheon;
  delete e.stats.entraineurs;
  delete e.compteurs.entraineur;
  for (const c of Object.values(e.clubs)) { delete c.entraineur; delete c.vacantDepuis; }
  for (const m of Object.values(e.managers)) delete m.entraineur;
  for (const a of e.actualites) delete a.entraineur;
  return e;
}

describe('entraîneurs : migration d’une ancienne sauvegarde', () => {
  it('génère les coachs, reprend la carrière du humain, identique sur deux exécutions', () => {
    const etat = nouvellePartie({ graine: 'migration', mode: 'solo', licenciement: false, managers: [{ id: 'moi', nom: 'Moi', club: 'stade-rennais' }] });
    for (let i = 0; i < 30; i++) avancerJour(etat);
    const ancienne = sansEntraineurs(etat);
    // deux saisons passées : une à Lorient, une à Rennes (champion de Ligue 1 cette année-là)
    ancienne.managers.moi.historique = [
      { saison: 2023, club: 'fc-lorient', comp: 'L1', rang: 9, objectif: '', atteint: true },
      { saison: 2024, club: 'stade-rennais', comp: 'L1', rang: 1, objectif: '', atteint: true },
    ];
    ancienne.palmares.push({ saison: 2024, comp: 'L1', nom: 'Ligue 1', vainqueur: 'stade-rennais' });
    const a = cloner(ancienne), b = cloner(ancienne);
    mettreAJourPartie(a, entraineurs2025());
    mettreAJourPartie(b, entraineurs2025());
    expect(serialiser(a)).toBe(serialiser(b));
    expect(Object.values(a.clubs).every((c) => (c.manager ? c.entraineur === null : !!c.entraineur))).toBe(true);
    expect(a.pantheon).toEqual([]);
    expect(a.stats.entraineurs).toBeDefined();
    const h = a.entraineurs![a.managers.moi.entraineur!];
    expect(h.periodes.map((p) => [p.club, p.saisonDebut, p.saisonFin])).toEqual([['fc-lorient', 2023, 2023], ['stade-rennais', 2024, null]]);
    expect(h.titres.map((t) => `${t.comp} ${t.saison}`)).toEqual(['L1 2024']);
    expect(h.carriere.j).toBe(0);
    // la partie continue normalement
    for (let i = 0; i < 20; i++) avancerJour(a);
    expect(a.entraineurs![a.managers.moi.entraineur!].carriere.j).toBeGreaterThan(0);
    // une partie déjà à jour n'est pas modifiée
    const c = cloner(etat);
    mettreAJourPartie(c, entraineurs2025());
    expect(JSON.stringify(c.entraineurs)).toBe(JSON.stringify(etat.entraineurs));
  });
});

describe('entraîneurs : carrière d’avant 2025 (champ « avant » du fichier)', () => {
  const factice = [
    { club: 'aj-auxerre', nom: 'Jean Essai', nationalite: 'France', naissance: 1965, stature: 4, avant: { matchs: 900, championnats: 3, coupes: 2, ldc: 1, europe: 0 } },
    { club: 'fc-lorient', nom: 'Paul Incomplet', nationalite: 'France', naissance: 1970, stature: 3, avant: { matchs: 400, championnats: 1 } },
    { club: 'fc-metz', nom: 'Luc Negatif', nationalite: 'France', naissance: 1970, stature: 2, avant: { matchs: -5, championnats: 0, coupes: 0, ldc: 0, europe: 0 } },
    { club: 'fc-nantes', nom: 'Marc Sans', nationalite: 'France', naissance: 1975, stature: 2 },
  ] as unknown as EntraineurReel[];

  it('validé, chargé à la création ; incomplet ou invalide : ignoré (l’entrée reste valable, ancien format estimé)', () => {
    const etat = creerPartie(base2025(), { graine: 'avant', mode: 'spectateur' }, factice);
    expect(validerReels(etat, factice)).toHaveLength(4);
    const e = (club: string) => etat.entraineurs![`r-${club}`];
    expect(e('aj-auxerre').avant).toEqual({ matchs: 900, championnats: 3, coupes: 2, ldc: 1, europe: 0, titres: 6 });
    for (const c of ['fc-lorient', 'fc-metz', 'fc-nantes']) {
      expect(e(c).avant?.championnats, c).toBeUndefined();
      expect(typeof e(c).avant?.matchs).toBe('number');
    }
  });

  it('partie existante : la carrière du fichier est reprise à la mise à jour (une seule fois), les autres fiches ne bougent pas', () => {
    const sansAvant = factice.map(({ avant, ...x }) => { void avant; return x; }) as EntraineurReel[];
    const etat = creerPartie(base2025(), { graine: 'avant', mode: 'spectateur' }, sansAvant);
    for (let i = 0; i < 3; i++) avancerJour(etat);
    const ancien = cloner(etat.entraineurs!['r-aj-auxerre'].avant);
    expect(ancien?.championnats).toBeUndefined();
    const avantMaj = cloner(etat);
    mettreAJourPartie(etat, factice);
    expect(etat.entraineurs!['r-aj-auxerre'].avant).toEqual({ matchs: 900, championnats: 3, coupes: 2, ldc: 1, europe: 0, titres: 6 });
    expect(etat.entraineurs!['r-fc-nantes'].avant).toEqual(avantMaj.entraineurs!['r-fc-nantes'].avant);
    // idempotent
    const une = serialiser(etat);
    mettreAJourPartie(etat, factice);
    expect(serialiser(etat)).toBe(une);
    // ancienne sauvegarde au format { matchs, titres } : relue sans erreur
    const copie = deserialiser(serialiser(avantMaj));
    mettreAJourPartie(copie);
    expect(copie.entraineurs!['r-aj-auxerre'].avant).toEqual(ancien);
  });
});
