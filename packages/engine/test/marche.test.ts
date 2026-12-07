import { beforeAll, describe, expect, it } from 'vitest';
import { jourDe, mercatoOuvert } from '../src/dates';
import { prixDemande, reponseClubTransfert, salaireDemande, utiliteOffre } from '../src/marche/negociation';
import { conclure, deposerOffre, finDesPrets, libererJoueur, traiterOffres } from '../src/marche/offres';
import { calculerValeur, salaireMarche } from '../src/marche/valeur';
import type { EtatJeu, Joueur, Offre } from '../src/types';
import { mettreAJourPartie } from '../src/partie';
import { cloner, nouvellePartie } from './aide';

let etatBase: EtatJeu;
beforeAll(() => { etatBase = nouvellePartie(); });

/** Un joueur « moyen » de l'effectif (ni star ni dernier). */
function joueurMoyen(etat: EtatJeu, clubId: string): Joueur {
  const js = etat.clubs[clubId].effectif.map((id) => etat.joueurs[id]).filter((j) => j.ligne === 'M').sort((a, b) => b.note - a.note);
  return js[2];
}

function riche(etat: EtatJeu, ...clubs: string[]) {
  for (const c of clubs) etat.clubs[c].finances.solde = 5e9;
}

function avancer(etat: EtatJeu, jours: number) {
  for (let i = 0; i < jours; i++) { traiterOffres(etat); etat.jour++; }
}

describe('valeur marchande', () => {
  const modele = (etat: EtatJeu, p: Partial<Joueur>): Joueur => ({ ...cloner(joueurMoyen(etat, 'as-monaco')), biaisMarche: 0, forme: 0, tempsJeu: 0.6, blessure: null, historiqueBlessures: [], ...p });

  it('croît avec la note', () => {
    let avant = 0;
    for (let note = 55; note <= 92; note += 3) {
      const v = calculerValeur(modele(etatBase, { age: 27, note, plafond: note, contrat: { salaire: 1e6, fin: 2028, clause: null, primeBut: 0 } }), 2025);
      expect(v).toBeGreaterThan(avant);
      avant = v;
    }
  });

  it('plus élevée pour un jeune à fort potentiel', () => {
    const c = { salaire: 1e6, fin: 2028, clause: null, primeBut: 0 };
    const jeune = calculerValeur(modele(etatBase, { age: 19, note: 72, plafond: 87, contrat: c }), 2025);
    const confirme = calculerValeur(modele(etatBase, { age: 27, note: 72, plafond: 72, contrat: c }), 2025);
    const jeuneSansPotentiel = calculerValeur(modele(etatBase, { age: 19, note: 72, plafond: 72, contrat: c }), 2025);
    expect(jeune).toBeGreaterThan(confirme * 1.5);
    expect(jeune).toBeGreaterThan(jeuneSansPotentiel);
  });

  it('plus faible en fin de contrat, et pour un vétéran', () => {
    const v = (fin: number, age = 27) => calculerValeur(modele(etatBase, { age, note: 78, plafond: 78, contrat: { salaire: 1e6, fin, clause: null, primeBut: 0 } }), 2025);
    expect(v(2025)).toBeLessThan(v(2026));
    expect(v(2026)).toBeLessThan(v(2028));
    expect(v(2028, 33)).toBeLessThan(v(2028, 27));
  });

  it('le salaire de marché croît avec la note et dépend du championnat', () => {
    const j1 = modele(etatBase, { age: 27, note: 70, plafond: 70 });
    const j2 = modele(etatBase, { age: 27, note: 85, plafond: 85 });
    expect(salaireMarche(j2, etatBase.clubs['liverpool'])).toBeGreaterThan(salaireMarche(j1, etatBase.clubs['liverpool']));
    expect(salaireMarche(j2, etatBase.clubs['liverpool'])).toBeGreaterThan(salaireMarche(j2, etatBase.clubs['as-monaco']));
  });
});

describe('réponse du club vendeur', () => {
  const offre = (etat: EtatJeu, j: Joueur, acheteur: string, montant: number): Offre => ({
    id: 'o-test', joueur: j.id, acheteur, vendeur: j.clubId, type: 'transfert', montant, salaire: 1e6, duree: 3,
    tempsDeJeu: 'rotation', pret: null, statut: 'attente_club', creee: etat.jour, decision: etat.jour, contreMontant: null,
    contreSalaire: null, echanges: 0, journal: [],
  });

  it('accepte au prix demandé, contre-propose entre 80 et 100 %, refuse une offre au rabais', () => {
    const etat = cloner(etatBase);
    const j = joueurMoyen(etat, 'as-monaco');
    const vendeur = etat.clubs['as-monaco'];
    const prix = prixDemande(etat, j, vendeur, etat.clubs['liverpool']);
    expect(prix).toBeGreaterThan(0);
    expect(reponseClubTransfert(etat, offre(etat, j, 'liverpool', prix), vendeur).type).toBe('accepte');
    expect(reponseClubTransfert(etat, offre(etat, j, 'liverpool', prix * 1.3), vendeur).type).toBe('accepte');
    for (const f of [0.81, 0.9, 0.99]) {
      const rep = reponseClubTransfert(etat, offre(etat, j, 'liverpool', prix * f), vendeur);
      expect(rep.type).toBe('contre');
      if (rep.type === 'contre') {
        expect(rep.montant).toBeGreaterThan(prix * f);
        expect(rep.montant).toBeGreaterThanOrEqual(prix * 0.9);
      }
    }
    expect(reponseClubTransfert(etat, offre(etat, j, 'liverpool', prix * 0.7), vendeur).type).toBe('refuse');
    expect(reponseClubTransfert(etat, offre(etat, j, 'liverpool', prix * 0.3), vendeur).type).toBe('refuse');
  });

  it('un titulaire coûte plus cher qu\'un remplaçant (par rapport à sa valeur)', () => {
    const etat = cloner(etatBase);
    const club = etat.clubs['as-monaco'];
    const tri = club.effectif.map((id) => etat.joueurs[id]).sort((a, b) => b.note - a.note);
    const ratio = (j: Joueur) => prixDemande(etat, j, club, null) / j.valeur;
    expect(ratio(tri[0])).toBeGreaterThan(ratio(tri[tri.length - 1]));
  });
});

describe('cycle des offres', () => {
  it('la clause libératoire court-circuite le club', () => {
    const etat = cloner(etatBase);
    const j = Object.values(etat.joueurs).find((x) => x.clubId && etat.clubs[x.clubId].ligue === 'LIGA' && x.contrat?.clause)!;
    expect(j).toBeDefined();
    riche(etat, 'liverpool');
    const o = deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'clause', montant: 1, salaire: 1e6, duree: 3 });
    expect(typeof o).not.toBe('string');
    const offre = o as Offre;
    expect(offre.statut).toBe('attente_joueur');
    expect(offre.montant).toBe(j.contrat!.clause);
    expect(offre.vendeur).toBe(j.clubId);
  });

  it('pas de clause → offre refusée immédiatement', () => {
    const etat = cloner(etatBase);
    const j = Object.values(etat.joueurs).find((x) => x.clubId && x.contrat && !x.contrat.clause)!;
    riche(etat, 'liverpool');
    expect(typeof deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'clause', montant: 1, salaire: 1e6, duree: 3 })).toBe('string');
  });

  it('deux offres concurrentes : une seule aboutit', () => {
    const etat = cloner(etatBase);
    const j = joueurMoyen(etat, 'as-monaco');
    riche(etat, 'liverpool', 'real-madrid');
    const prix = Math.max(prixDemande(etat, j, etat.clubs['as-monaco'], etat.clubs['liverpool']), prixDemande(etat, j, etat.clubs['as-monaco'], etat.clubs['real-madrid']));
    const salaire = 10 * Math.max(salaireDemande(etat, j, etat.clubs['liverpool']), salaireDemande(etat, j, etat.clubs['real-madrid']));
    const o1 = deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'transfert', montant: prix * 1.05, salaire, duree: 4 }) as Offre;
    const o2 = deposerOffre(etat, 'real-madrid', { joueur: j.id, type: 'transfert', montant: prix * 1.05, salaire, duree: 4 }) as Offre;
    expect(typeof o1).toBe('object');
    expect(typeof o2).toBe('object');
    avancer(etat, 10);
    const conclues = [o1, o2].filter((o) => o.statut === 'conclue');
    expect(conclues).toHaveLength(1);
    const gagnant = conclues[0];
    expect(j.clubId).toBe(gagnant.acheteur);
    expect(etat.clubs[gagnant.acheteur].effectif).toContain(j.id);
    expect(etat.clubs['as-monaco'].effectif).not.toContain(j.id);
    expect(j.contrat!.fin).toBe(etat.saison + 4 - 1);
    const perdant = gagnant === o1 ? o2 : o1;
    expect(['refusee_joueur', 'expiree', 'refusee']).toContain(perdant.statut);
    expect(etat.clubs[perdant.acheteur].effectif).not.toContain(j.id);
  });

  it('transfert conclu : l\'argent passe de l\'acheteur au vendeur', () => {
    const etat = cloner(etatBase);
    const j = joueurMoyen(etat, 'as-monaco');
    riche(etat, 'liverpool');
    const avantA = etat.clubs['liverpool'].finances.solde, avantV = etat.clubs['as-monaco'].finances.solde;
    const o = deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'transfert', montant: 20e6, salaire: 5e6, duree: 3 }) as Offre;
    conclure(etat, o);
    expect(o.statut).toBe('conclue');
    expect(etat.clubs['liverpool'].finances.solde).toBe(avantA - 20e6);
    expect(etat.clubs['as-monaco'].finances.solde).toBe(avantV + 20e6);
  });

  it('prêt : conclure crée le prêt, le joueur revient à la fin', () => {
    const etat = cloner(etatBase);
    const j = joueurMoyen(etat, 'liverpool');
    j.enPret = true;
    riche(etat, 'aj-auxerre');
    const o = deposerOffre(etat, 'aj-auxerre', { joueur: j.id, type: 'pret', montant: 0, salaire: j.contrat!.salaire, duree: 1, pret: { partSalaire: 1, optionAchat: null, obligationAchat: false } }) as Offre;
    expect(typeof o).toBe('object');
    conclure(etat, o);
    expect(o.statut).toBe('conclue');
    expect(j.pret).not.toBeNull();
    expect(j.pret!.clubPreteur).toBe('liverpool');
    expect(j.clubId).toBe('aj-auxerre');
    expect(etat.clubs['aj-auxerre'].effectif).toContain(j.id);
    expect(j.pret!.fin).toBe(jourDe(etat.saison + 1, 6, 30));
    // impossible de négocier un joueur prêté
    riche(etat, 'real-madrid');
    expect(typeof deposerOffre(etat, 'real-madrid', { joueur: j.id, type: 'transfert', montant: 1e6, salaire: 1e6, duree: 2 })).toBe('string');
    etat.jour = j.pret!.fin;
    finDesPrets(etat, () => false);
    expect(j.pret).toBeNull();
    expect(j.clubId).toBe('liverpool');
    expect(etat.clubs['liverpool'].effectif).toContain(j.id);
    expect(etat.clubs['aj-auxerre'].effectif).not.toContain(j.id);
  });

  it('un joueur libre peut signer hors mercato', () => {
    const etat = cloner(etatBase);
    etat.jour = jourDe(2025, 10, 15);
    expect(mercatoOuvert(etat.jour)).toBeNull();
    const j = joueurMoyen(etat, 'as-monaco');
    libererJoueur(etat, etat.clubs['as-monaco'], j);
    expect(j.clubId).toBeNull();
    riche(etat, 'aj-auxerre');
    const o = deposerOffre(etat, 'aj-auxerre', { joueur: j.id, type: 'transfert', montant: 0, salaire: 10 * salaireDemande(etat, j, etat.clubs['aj-auxerre']), duree: 2 }) as Offre;
    expect(typeof o).toBe('object');
    expect(o.type).toBe('libre');
    avancer(etat, 5);
    expect(o.statut).toBe('conclue');
    expect(j.clubId).toBe('aj-auxerre');
    expect(j.libreDepuis).toBeNull();
  });

  it("un joueur libre ne coûte que son salaire et sa prime à la signature", () => {
    const etat = cloner(etatBase);
    const j = joueurMoyen(etat, 'as-monaco');
    libererJoueur(etat, etat.clubs['as-monaco'], j);
    const club = etat.clubs['aj-auxerre'];
    club.finances.solde = 3e6;
    const salaire = 3 * salaireDemande(etat, j, club);
    // Une prime au-delà de la trésorerie est refusée.
    expect(typeof deposerOffre(etat, club.id, { joueur: j.id, type: 'libre', montant: 50e6, salaire, primeSignature: 4e6, duree: 2 })).toBe('string');
    const o = deposerOffre(etat, club.id, { joueur: j.id, type: 'libre', montant: 50e6, salaire, primeSignature: 1e6, duree: 2 }) as Offre;
    expect(o.montant).toBe(0);
    expect(o.primeSignature).toBe(1e6);
    const avant = club.finances.solde;
    conclure(etat, o);
    expect(j.clubId).toBe(club.id);
    expect(avant - club.finances.solde).toBeCloseTo(1e6, -3);
  });

  it('une prime à la signature rend une offre plus attractive', () => {
    const etat = cloner(etatBase);
    const j = joueurMoyen(etat, 'as-monaco');
    libererJoueur(etat, etat.clubs['as-monaco'], j);
    const salaire = salaireDemande(etat, j, etat.clubs['aj-auxerre']) * 0.7;
    riche(etat, 'aj-auxerre');
    const o = deposerOffre(etat, 'aj-auxerre', { joueur: j.id, type: 'libre', montant: 0, salaire, duree: 3 }) as Offre;
    const sans = utiliteOffre(etat, o);
    o.primeSignature = salaire * 2;
    expect(utiliteOffre(etat, o)).toBeGreaterThan(sans + 0.2);
  });

  it('dès le premier jour, des joueurs sont à vendre ou à prêter', () => {
    const js = Object.values(etatBase.joueurs).filter((j) => j.clubId && !etatBase.clubs[j.clubId].manager);
    expect(js.filter((j) => j.enVente).length).toBeGreaterThan(200);
    expect(js.filter((j) => j.enPret).length).toBeGreaterThan(200);
    // Les clubs humains ne mettent rien en vente à leur place.
    const humains = Object.values(etatBase.joueurs).filter((j) => j.clubId && etatBase.clubs[j.clubId].manager);
    expect(humains.some((j) => j.enVente || j.enPret)).toBe(false);
  });

  it("une ancienne sauvegarde sans joueur sur le marché est remplie à l'ouverture", () => {
    const etat = cloner(etatBase);
    for (const j of Object.values(etat.joueurs)) { j.enVente = false; j.enPret = false; }
    mettreAJourPartie(etat);
    expect(Object.values(etat.joueurs).filter((j) => j.enVente).length).toBeGreaterThan(200);
  });

  it('hors mercato, une offre de transfert est refusée', () => {
    const etat = cloner(etatBase);
    etat.jour = jourDe(2025, 10, 15);
    const j = joueurMoyen(etat, 'as-monaco');
    riche(etat, 'liverpool');
    const res = deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'transfert', montant: 50e6, salaire: 5e6, duree: 3 });
    expect(typeof res).toBe('string');
    // et le mercato d'hiver rouvre en janvier
    etat.jour = jourDe(2026, 1, 10);
    expect(typeof deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'transfert', montant: 50e6, salaire: 5e6, duree: 3 })).toBe('object');
  });

  it('une négociation ouverte expire à la fermeture du mercato', () => {
    const etat = cloner(etatBase);
    etat.jour = jourDe(2025, 8, 30);
    const j = joueurMoyen(etat, 'as-monaco');
    riche(etat, 'liverpool');
    const o = deposerOffre(etat, 'liverpool', { joueur: j.id, type: 'transfert', montant: 1e5, salaire: 1e6, duree: 3 }) as Offre;
    o.decision = etat.jour + 10; // pas de décision avant la fermeture
    avancer(etat, 4);
    expect(o.statut).toBe('expiree');
  });

  it('fonds insuffisants → offre refusée', () => {
    const etat = cloner(etatBase);
    const j = joueurMoyen(etat, 'as-monaco');
    etat.clubs['aj-auxerre'].finances.solde = 1e6;
    expect(typeof deposerOffre(etat, 'aj-auxerre', { joueur: j.id, type: 'transfert', montant: 50e6, salaire: 1e6, duree: 3 })).toBe('string');
  });
});
