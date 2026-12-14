/**
 * Modèle de données du jeu. Tout est sérialisable en JSON (pas de classes, pas de Map) :
 * l'état complet d'une partie se sauvegarde tel quel.
 */

export type Ligne = 'G' | 'D' | 'M' | 'A';
export type ClubId = string;
export type JoueurId = string;
export type MatchId = string;
export type ManagerId = string;
export type CompId = string;

export type Formation = '4-4-2' | '4-3-3' | '3-5-2' | '5-3-2' | '4-5-1';
export type Style = 'offensif' | 'equilibre' | 'defensif';
export type Entrainement = 'repos' | 'normal' | 'intensif';
export type NiveauBlessures = 'rares' | 'realistes' | 'regulieres';
export type NiveauClubCree = 'faible' | 'moyen' | 'fort';
/** Difficulté choisie à la création de la partie, fixée ensuite. */
export type Difficulte = 'debutant' | 'moyen' | 'difficile';
export type ProgrammeEntrainement = 'equilibre' | 'physique' | 'tactique' | 'technique' | 'finition' | 'defense' | 'repos';
/** Attributs de carte : VIT TIR PAS DRI DEF PHY (champ) ; PLO MAI PIE REF VIT PLA (gardiens). */
export type CleAttributJoueur = string;
export type TempsDeJeu = 'titulaire' | 'rotation' | 'remplacant' | 'espoir';

// ───────────────────────── Joueurs ─────────────────────────

export interface Traits {
  /** professionnalisme : multiplie la progression (0,6 – 1,4) */
  pro: number;
  /** fragilité : multiplie le risque de blessure (0,6 – 1,8) */
  fragilite: number;
  /** condition physique : ralentit le déclin et la fatigue (0,75 – 1,3) */
  physique: number;
  /** ambition 0-1 : sensibilité au prestige du club */
  ambition: number;
  /** loyauté 0-1 : attachement au club actuel */
  loyaute: number;
}

export interface Contrat {
  salaire: number; // € par an
  /** dernière saison couverte (le contrat expire le 30 juin de fin+1) */
  fin: number;
  clause: number | null;
  primeBut: number;
}

export interface Pret {
  clubPreteur: ClubId;
  fin: number; // jour de retour
  /** part du salaire payée par le club qui accueille (0-1) */
  partSalaire: number;
  optionAchat: number | null;
  obligationAchat: boolean;
  minutesDebut: number;
  noteDebut: number;
  /** décision du club d'accueil humain de lever l'option d'achat */
  optionLevee?: boolean;
  /** option au moins égale au plancher (ou prêt déjà revu) */
  optionRevue?: boolean;
  /** prêt d'un jeune du centre de formation (absent pour les prêts ordinaires) */
  academie?: { debut: number; role: RolePret; dernierSuivi?: number };
}

/** temps de jeu promis par le club qui accueille un jeune prêté */
export type RolePret = 'titulaire' | 'rotation' | 'remplacant';

/** réponse d'un club à une recherche de prêt pour un jeune de l'académie */
export interface PropositionPretJeune {
  club: ClubId;
  role: RolePret;
  /** part du salaire payée par le club d'accueil (0-1) */
  partSalaire: number;
}

export interface Blessure {
  libelle: string;
  debut: number;
  jusqua: number;
  jours: number;
}

export interface StatsSaison {
  saison: number;
  clubId: ClubId | null;
  matchs: number;
  titularisations: number;
  minutes: number;
  buts: number;
  passes: number;
  sommeNotes: number;
  blessures: number;
  jaunes?: number;
  rouges?: number;
}

export interface Joueur {
  id: JoueurId;
  nom: string;
  nomComplet: string;
  nationalite: string; // nom anglais (source), traduit à l'affichage
  age: number;
  ligne: Ligne;
  postes: string[];
  note: number; // note actuelle (réel, affichée arrondie)
  plafond: number; // potentiel réel, caché
  biaisMarche: number; // erreur d'appréciation « publique » du potentiel
  traits: Traits;
  energie: number; // 0-100
  forme: number; // -3 … +3
  moral: number; // 0-100
  /** moyenne glissante de la part de minutes jouées (0-1) */
  tempsJeu: number;
  /** moyenne glissante de (note de match - note attendue) */
  perf: number;
  moisBanc: number;
  clubId: ClubId | null;
  contrat: Contrat | null;
  pret: Pret | null;
  blessure: Blessure | null;
  historiqueBlessures: number[]; // jours de début des blessures
  enVente: boolean;
  prixVente: number | null;
  enPret: boolean; // proposé au prêt
  valeur: number;
  stats: StatsSaison;
  carriere: (StatsSaison & { note: number })[];
  /** connaissance du joueur par les clubs humains (0-100) */
  connaissance: Record<ClubId, number>;
  libreDepuis: number | null;
  jeune: boolean; // issu d'un centre de formation inventé
  genere: boolean; // joueur inventé
  refusNegociationJusqua: number;
  /** pourquoi il a refusé de prolonger (valable tant qu'il refuse de discuter) */
  refusRaison?: string;
  /** discussion de prolongation en cours : patience restante, oubliée après `jusqua` */
  patienceProlongation?: { jusqua: number; reste: number };
  arrivee: number; // jour d'arrivée au club
  /** Dernier club vendeur : il ne cherche pas à racheter le joueur avant un moment. */
  ancienClub?: { club: ClubId; jour: number };
  /** Clubs de l'ordinateur ayant déjà fait une offre à un manager pour ce joueur pendant le mercato en cours. */
  courtisans?: { mercato: string; clubs: ClubId[] };
  /** matchs de suspension restants (absent = 0) */
  suspension?: number;
  /** cartons jaunes cumulés cette saison avant suspension (absent = 0) */
  cumulJaunes?: number;
  /** écart d'attributs gagné ou perdu à l'entraînement (borné ±6) */
  bonusAttributs?: Record<CleAttributJoueur, number>;
  /** attribut travaillé en priorité (entraînement individuel) */
  focus?: CleAttributJoueur | null;
  /** total des points d'attributs gagnés cette saison à l'entraînement */
  gainSaison?: { saison: number; total: number };
}

// ───────────────────────── Clubs ─────────────────────────

export interface Installations {
  stade: number; // 1-5
  formation: number;
  medical: number;
  recrutement: number;
}

export interface Tactique {
  formation: Formation;
  style: Style;
  entrainement: Entrainement;
  titulaires: JoueurId[];
  remplacants: JoueurId[];
  /** composition choisie par l'ordinateur à chaque match */
  auto: boolean;
  /** false : pas de changements de fatigue automatiques en match (défaut : oui) ; les blessés restent remplacés */
  changementsAuto?: boolean;
  /** programme d'entraînement de la semaine (défaut : équilibré) */
  programme?: ProgrammeEntrainement;
  /** bonus de force d'équipe gagné par le travail tactique (0 – 0,5) */
  bonusTactique?: number;
  /** compositions enregistrées par le manager (absent dans les anciennes sauvegardes) */
  compos?: CompoEnregistree[];
}

export interface CompoEnregistree {
  id: string;
  nom: string;
  formation: Formation;
  style: Style;
  titulaires: JoueurId[];
  remplacants: JoueurId[];
}

export interface Finances {
  solde: number;
  budgetSalarial: number; // masse salariale annuelle autorisée
  revenusCommerciaux: number; // € par an
  droitsTV: number; // € par an (versés chaque semaine)
  parachute: number; // € par an (après une relégation)
  saison: { recettes: Record<string, number>; depenses: Record<string, number> };
  /** gros mouvements d'un club humain (montant négatif : dépense) ; absent dans les anciennes sauvegardes */
  journal?: { jour: number; poste: string; montant: number }[];
}

export interface ClubCreeInfos {
  ville: string;
  logo: { forme: string; couleurs: string[]; symbole: string };
  maillots: { domicile: Maillot; exterieur: Maillot };
}
export interface Maillot { couleurs: [string, string]; motif: 'uni' | 'rayures' | 'cerceaux' | 'moities' }

export interface Club {
  id: ClubId;
  nom: string;
  court: string;
  pays: string;
  /** championnat actuel (null = club européen invité) */
  ligue: CompId | null;
  couleurs: [string, string];
  stade: { nom: string; capacite: number };
  reserve: boolean;
  reputation: number; // 0-100
  installations: Installations;
  finances: Finances;
  effectif: JoueurId[];
  tactique: Tactique;
  manager: ManagerId | null;
  cree: ClubCreeInfos | null;
  /** historique des classements */
  historique: { saison: number; comp: CompId; rang: number }[];
  /** jeunes du centre de formation (clubs gérés par un humain) */
  academie?: JeuneAcademie[];
  /**
   * Entraîneur de l'ordinateur (club IA). Toujours null pour un club humain (`manager` renseigné) ;
   * null sur un club IA = poste vacant. Absent dans les anciennes sauvegardes.
   */
  entraineur?: EntraineurId | null;
  /** jour depuis lequel le poste d'entraîneur est vacant (club IA sans entraîneur) */
  vacantDepuis?: number;
}

/** Jeune du centre de formation : pas encore un joueur de l'effectif professionnel. */
export interface JeuneAcademie {
  id: string;
  nom: string;
  nomComplet: string;
  nationalite: string;
  age: number;
  ligne: Ligne;
  postes: string[];
  note: number;
  /** potentiel réel, caché */
  plafond: number;
  /** qualité réelle à l'arrivée (0 faible … 4 exceptionnel), cachée */
  classe: number;
  traits: Traits;
  /** connaissance du jeune par le club (0-100) : resserre la fourchette de potentiel */
  connaissance: number;
  arrivee: number;
  /** jour limite pour le promouvoir ou le libérer (à 19 ans) */
  echeance?: number;
  enPret?: boolean;
  /** recherche d'un vrai prêt : réponses attendues le jour `reponse`, valables jusqu'à `expire` (fin du mercato) */
  recherchePret?: { demande: number; reponse: number; propositions?: PropositionPretJeune[]; expire?: number; message?: string };
}

// ───────────────────────── Matchs et compétitions ─────────────────────────

export type TypeEvenementMatch = 'but' | 'occasion' | 'arret' | 'poteau' | 'blessure' | 'remplacement' | 'tab' | 'jaune' | 'rouge' | 'penalty';

export interface EvenementMatch {
  /** minute affichée ; pendant le temps additionnel, celle de la fin de période (45, 90, 105, 120) */
  minute: number;
  /** minute de temps additionnel (« 90+3 » : minute 90, ajout 3), absent sinon */
  ajout?: number;
  type: TypeEvenementMatch;
  club: ClubId;
  joueur?: JoueurId;
  passeur?: JoueurId;
  remplace?: JoueurId;
  reussi?: boolean;
  /** 'rouge' : true si c'est un second carton jaune (précédé d'un événement 'jaune') */
  secondeJaune?: boolean;
  /** 'but' : true si marqué sur penalty (précédé d'un événement 'penalty' réussi) */
  penalty?: boolean;
  /** 'penalty' : défenseur qui commet la faute (club = équipe qui tire) */
  fautif?: JoueurId;
  /** 'blessure' : nature de la blessure (absent sur les matchs joués avant son ajout) */
  libelle?: string;
}

export interface Match {
  id: MatchId;
  comp: CompId;
  tour: string;
  jour: number;
  dom: ClubId;
  ext: ClubId;
  neutre: boolean;
  joue: boolean;
  score: [number, number] | null;
  prolongation: boolean;
  tab: [number, number] | null;
  /** match aller lié (match retour d'une double confrontation) */
  aller: MatchId | null;
  /** double confrontation ou match unique à élimination : il faut un vainqueur */
  elimination: boolean;
  evenements: EvenementMatch[];
  compos: { dom: JoueurId[]; ext: JoueurId[] } | null;
  notes: Record<JoueurId, number> | null;
  cotes: [number, number, number] | null; // V/N/D vues du domicile
  /** changements faits en direct par un manager humain (tactique, remplacements) */
  interventions?: Intervention[];
  /** minutes de temps additionnel de chaque période (2, ou 4 avec la prolongation) ; absent sur les anciens matchs */
  tempsAdditionnel?: number[];
  /** décisions des entraîneurs de l'ordinateur (stockées seulement si un club humain joue le match ou en finale) */
  consignes?: { minute: number; club: ClubId; texte: string }[];
}

/** Changement fait en direct : à partir de `minute`, le club joue avec ces onze, cette formation et ce style. */
export interface Intervention {
  /** instant du match (voir `instantMatch` : 90+3 s'écrit 90,03) */
  minute: number;
  club: ClubId;
  formation: Formation;
  style: Style;
  /** les onze sur le terrain, dans l'ordre des postes de la formation ; les nouveaux entrent depuis le banc */
  titulaires: JoueurId[];
}

export interface LigneClassement {
  club: ClubId;
  j: number; g: number; n: number; p: number; bp: number; bc: number; pts: number;
  forme: ('V' | 'N' | 'D')[];
}

export type TypeCompetition = 'championnat' | 'coupe' | 'europe' | 'barrage';

export interface Zone { de: number; a: number; type: 'ldc' | 'europe' | 'conference' | 'barrage' | 'relegation' | 'montee' }

export interface Competition {
  id: CompId;
  type: TypeCompetition;
  nom: string;
  pays: string | null;
  division: 1 | 2 | null;
  saison: number;
  clubs: ClubId[];
  matchs: MatchId[];
  classement: LigneClassement[];
  zones: Zone[];
  /** état d'avancement pour les coupes : tours restants à tirer */
  tours: TourCoupe[];
  tourActuel: number;
  vainqueur: ClubId | null;
  termine: boolean;
  /** coefficients de chapeaux pour l'Europe */
  chapeaux: ClubId[][];
}

export interface TourCoupe {
  nom: string;
  jours: number[]; // 1 jour (match sec) ou 2 (aller-retour)
  final: boolean;
  qualifies: ClubId[]; // clubs qualifiés pour ce tour (avant tirage)
  exemptes: ClubId[];
  confrontations: { a: ClubId; b: ClubId; matchs: MatchId[]; vainqueur: ClubId | null }[];
}

// ───────────────────────── Marché ─────────────────────────

export type TypeOffre = 'transfert' | 'pret' | 'libre' | 'clause';
export type StatutOffre =
  | 'attente_club' | 'contre_club' | 'attente_joueur' | 'contre_joueur'
  | 'acceptee_club' | 'refusee' | 'expiree' | 'retiree' | 'conclue' | 'refusee_joueur';

export interface Offre {
  id: string;
  joueur: JoueurId;
  acheteur: ClubId;
  vendeur: ClubId | null;
  type: TypeOffre;
  montant: number;
  salaire: number;
  /** Prime à la signature versée au joueur (pas au club vendeur). */
  primeSignature?: number;
  duree: number; // saisons
  tempsDeJeu: TempsDeJeu;
  pret: { partSalaire: number; optionAchat: number | null; obligationAchat: boolean } | null;
  statut: StatutOffre;
  creee: number;
  decision: number; // jour où la prochaine décision tombe
  contreMontant: number | null;
  contreSalaire: number | null;
  echanges: number;
  journal: { jour: number; texte: string }[];
  /** négociation en direct : répliques, patience restante de l'interlocuteur, première offre reçue */
  dialogue?: { qui: 'moi' | 'club' | 'joueur'; texte: string }[];
  patience?: number;
  offreInitiale?: number;
  /** l'interlocuteur a demandé du temps : il répondra le jour `decision` */
  reflexion?: boolean;
  /** le joueur est d'accord sur le contrat, il compare avec les autres clubs avant de signer */
  accordPrincipe?: boolean;
  /** pourquoi le joueur (ou le club) a accepté ou refusé, affiché au manager */
  raison?: string;
}

export interface OffreEmploi {
  id: string;
  manager: ManagerId;
  club: ClubId;
  expire: number;
  texte: string;
}

// ───────────────────────── Managers, board, actualités ─────────────────────────

export interface Manager {
  id: ManagerId;
  nom: string;
  club: ClubId | null;
  reputation: number;
  confiance: number; // 0-100
  objectif: Objectif | null;
  licencie: boolean;
  historique: { saison: number; club: ClubId; comp: CompId | null; rang: number | null; objectif: string; atteint: boolean | null }[];
  /** fiche de carrière d'entraîneur (classement historique, Panthéon) ; absente dans les anciennes sauvegardes */
  entraineur?: EntraineurId;
}

export interface Objectif {
  type: 'titre' | 'ldc' | 'europe' | 'milieu' | 'maintien' | 'montee' | 'haut';
  rangCible: number;
  libelle: string;
}

export interface Actualite {
  jour: number;
  type: string;
  texte: string;
  clubs: ClubId[];
  /** visible seulement par ce manager (null = public) */
  prive: ManagerId | null;
  /** entraîneur concerné (lien vers sa fiche) */
  entraineur?: EntraineurId;
}

// ───────────────────────── Boîte mail ─────────────────────────

export type CategorieBoite = 'joueur' | 'contrat' | 'recrutement' | 'transfert' | 'direction' | 'medical' | 'presse' | 'scouting' | 'formation' | 'adjoint';

export interface MessageBoite {
  id: string;
  jour: number;
  manager: ManagerId;
  categorie: CategorieBoite;
  /** nom affiché : joueur, « Direction du club », « Staff médical », « Agent de X »… */
  expediteur: string;
  joueur?: JoueurId;
  sujet: string;
  corps: string;
  lu: boolean;
  reponses?: { id: string; texte: string }[];
  reponseChoisie?: string;
  /** route de l'interface, par exemple « joueur/j123 » ou « mercato/recues » */
  lien?: string;
  /** club auteur d'une proposition ou concerné : sa fiche s'ouvre depuis le message */
  club?: ClubId;
  /** engagement en cours (promesse faite au joueur) */
  suite?: { type: string; jusqua?: number; donnees?: Record<string, unknown> };
  /** clé interne pour éviter les doublons (même type de message sur la même cause) */
  cle?: string;
}

// ───────────────────────── Configuration et état ─────────────────────────

export interface ClubCreeConfig {
  manager: ManagerId;
  remplace: ClubId;
  nom: string;
  court: string;
  ville: string;
  couleurs: [string, string];
  logo: { forme: string; couleurs: string[]; symbole: string };
  maillots: { domicile: Maillot; exterieur: Maillot };
  stade: { nom: string; capacite: number };
}

export interface ConfigPartie {
  graine: number | string;
  mode: 'solo' | 'multi' | 'spectateur';
  blessures: NiveauBlessures;
  licenciement: boolean;
  niveauClubCree: NiveauClubCree;
  /** absent dans les anciennes sauvegardes : « moyen » */
  difficulte?: Difficulte;
  managers: { id: ManagerId; nom: string; club?: ClubId }[];
  clubsCrees: ClubCreeConfig[];
}

export interface Palmares {
  saison: number;
  comp: CompId;
  nom: string;
  vainqueur: ClubId;
  finaliste?: ClubId;
}

export interface EtatJeu {
  version: number;
  config: ConfigPartie;
  graine: string;
  jour: number;
  saison: number;
  avertissement: string;
  joueurs: Record<JoueurId, Joueur>;
  clubs: Record<ClubId, Club>;
  competitions: Record<CompId, Competition>;
  matchs: Record<MatchId, Match>;
  offres: Offre[];
  offresEmploi: OffreEmploi[];
  managers: Record<ManagerId, Manager>;
  actualites: Actualite[];
  /** boîte mail des managers humains */
  boite: MessageBoite[];
  /** recruteurs et missions de scouting par manager */
  scouting?: Record<ManagerId, EtatScouting>;
  /** suivi des conférences de presse par manager */
  presse?: Record<ManagerId, { derniere: number; pression: number; vues: string[] }>;
  palmares: Palmares[];
  /** compteurs pour générer des identifiants uniques */
  compteurs: { joueur: number; offre: number; match: number; entraineur?: number };
  /** statistiques globales (utilisées par les tests d'équilibre) */
  stats: StatsGlobales;
  /** qualifiés européens pour la saison suivante */
  qualifiesEurope: Record<'LDC' | 'LE' | 'LC', ClubId[]>;
  /** noms de famille par nationalité (pour les joueurs inventés) */
  nomsParNationalite: Record<string, string[]>;
  /** archives des saisons terminées, de la plus ancienne à la plus récente (absent sur les anciennes parties) */
  archives?: ArchiveSaison[];
  /** effectif et finances des clubs humains au début de la saison (pour l'archive) */
  suivis?: Record<ClubId, SuiviSaison>;
  /** tous les entraîneurs (ordinateur, humains, libres, retraités) ; absent dans les anciennes sauvegardes */
  entraineurs?: Record<EntraineurId, Entraineur>;
  /** membres du Panthéon des entraîneurs, dans l'ordre d'intronisation */
  pantheon?: EntraineurId[];
}

// ───────────────────────── Archives de saison ─────────────────────────

/** Photo d'un club humain au début de sa saison : sert à mesurer arrivées, départs, progression et finances. */
export interface SuiviSaison {
  saison: number;
  jour: number;
  solde: number;
  /** `pretDe` : joueur prêté au club par ce club (il repartira à la fin du prêt) */
  effectif: { id: JoueurId; nom: string; age: number; ligne: Ligne; note: number; valeur: number; pretDe?: ClubId }[];
  /** true si la photo a été prise en cours de saison (ancienne partie, nouveau club) : arrivées et départs incomplets */
  partiel?: boolean;
}

/** Joueur cité dans une archive : son nom reste lisible même après sa retraite. */
export interface JoueurArchive { nom: string; club: ClubId | null; ligne: Ligne; age: number; note: number }

export interface StatJoueurArchive { joueur: JoueurId; club: ClubId; matchs: number; buts: number; passes: number; note: number }

export interface ClassementArchive {
  comp: CompId;
  nom: string;
  type: TypeCompetition;
  pays: string | null;
  division: 1 | 2 | null;
  /** classement final (championnat) ou de la phase de ligue (Europe) */
  lignes: Omit<LigneClassement, 'forme'>[];
  zones: Zone[];
}

export interface CoupeArchive {
  comp: CompId;
  nom: string;
  type: TypeCompetition;
  pays: string | null;
  vainqueur: ClubId | null;
  finaliste: ClubId | null;
  tours: {
    nom: string;
    confrontations: { a: ClubId; b: ClubId; vainqueur: ClubId | null; matchs: { dom: ClubId; ext: ClubId; score: [number, number] | null; tab: [number, number] | null; prolongation: boolean }[] }[];
  }[];
}

export interface StatsCompArchive { comp: CompId; buteurs: StatJoueurArchive[]; passeurs: StatJoueurArchive[]; notes: StatJoueurArchive[] }

/**
 * Récompenses d'un championnat. Note moyenne : il faut avoir joué au moins la moitié des matchs du joueur le plus utilisé
 * (`matchsMin`). Meilleur jeune : 21 ans ou moins. Onze type (grands championnats seulement) : la formation qui réunit
 * la meilleure somme de notes, joueurs rangés G, D, M, A.
 */
export interface RecompensesCompArchive {
  comp: CompId;
  matchsMin: number;
  meilleurJoueur: StatJoueurArchive | null;
  meilleurJeune: StatJoueurArchive | null;
  meilleurButeur: StatJoueurArchive | null;
  meilleurPasseur: StatJoueurArchive | null;
  meilleurGardien: StatJoueurArchive | null;
  onze: { formation: Formation; joueurs: (StatJoueurArchive & { ligne: Ligne })[] } | null;
}

/** Récompenses d'un club humain (null si personne ne remplit les conditions, ou si le suivi du club manquait). */
export interface RecompensesClubArchive {
  /** meilleure note moyenne sur les matchs officiels du club (au moins la moitié des matchs du joueur le plus utilisé) */
  joueurSaison: StatJoueurArchive | null;
  /** jeune (21 ans ou moins) présent toute la saison qui a le plus progressé */
  revelation: { joueur: JoueurId; debut: number; fin: number } | null;
  /** joueur arrivé depuis la photo de début de saison : meilleure note moyenne (même minimum de matchs) */
  recrue: StatJoueurArchive | null;
}

export interface MouvementArchive {
  joueur: JoueurId;
  nom: string;
  /** club d'où il vient (arrivée) ou où il va (départ) ; null = sans club */
  autre: ClubId | null;
  type: 'transfert' | 'pret' | 'libre' | 'clause' | 'retour-pret' | 'fin-pret' | 'fin-contrat' | 'retraite' | 'formation' | 'autre';
  montant: number;
}

/** Saison d'un club géré par un humain. */
export interface ClubArchive {
  club: ClubId;
  nom: string;
  court: string;
  couleurs: [string, string];
  logo: ClubCreeInfos['logo'] | null;
  manager: ManagerId;
  /** le manager a été licencié à l'issue de la saison */
  licencie: boolean;
  comp: CompId | null;
  rang: number | null;
  nbClubs: number;
  mouvement: 'montee' | 'descente' | null;
  /** championnat de la saison suivante */
  prochaineLigue: CompId | null;
  europe: 'LDC' | 'LE' | 'LC' | null;
  objectif: string | null;
  atteint: boolean | null;
  matchs: { joues: number; v: number; n: number; d: number; bp: number; bc: number };
  /** résultat dans chaque compétition disputée */
  parcours: { comp: CompId; nom: string; type: TypeCompetition; rang: number | null; tour: string | null; vainqueur: boolean; finaliste: boolean }[];
  /** statistiques de tous les joueurs ayant joué pour le club */
  joueurs: StatJoueurArchive[];
  /** note moyenne des 16 meilleurs et valeur totale de l'effectif, au début et à la fin */
  effectif: { debut: { note: number; valeur: number } | null; fin: { note: number; valeur: number } };
  /** joueurs de 21 ans ou moins présents toute la saison : note au début et à la fin */
  jeunes: { joueur: JoueurId; nom: string; age: number; ligne: Ligne; debut: number; fin: number }[];
  /** complété le 1er juillet (null avant) */
  arrivees: MouvementArchive[] | null;
  departs: MouvementArchive[] | null;
  finances: { soldeDebut: number | null; soldeFin: number; recettes: Record<string, number>; depenses: Record<string, number> } | null;
  recompenses: RecompensesClubArchive;
  /** false si le suivi du club manquait (ancienne partie, club repris en cours de saison) */
  complet: boolean;
}

export interface ArchiveSaison {
  version: 1;
  saison: number;
  /** jour de création (fin du championnat) */
  jour: number;
  /** true une fois complétée au 1er juillet (mouvements et finances) */
  close: boolean;
  championnats: ClassementArchive[];
  /** phases de ligue des coupes d'Europe */
  phasesLigue: ClassementArchive[];
  coupes: CoupeArchive[];
  stats: StatsCompArchive[];
  /** récompenses de chaque championnat */
  recompenses: RecompensesCompArchive[];
  qualifiesEurope: Record<'LDC' | 'LE' | 'LC', ClubId[]>;
  montees: ClubId[];
  descentes: ClubId[];
  /** noms et fiches des joueurs cités */
  joueurs: Record<JoueurId, JoueurArchive>;
  /** noms des clubs cités, au moment de la saison */
  clubs: Record<ClubId, { nom: string; court: string; couleurs: [string, string] }>;
  /** clubs gérés par un humain */
  humains: Record<ClubId, ClubArchive>;
  /** cérémonie de fin de saison : page atteinte par chaque manager, et s'il l'a vue jusqu'au bout */
  ceremonie?: Record<ManagerId, { page: number; finie: boolean }>;
  /** Ballon d'Or de la saison (absent des archives d'avant son ajout ; aucun nommé : non décerné) */
  ballonDor?: BallonDorSaison;
  /** soirée du Ballon d'Or : étape atteinte par chaque manager */
  ballonDorVu?: Record<ManagerId, { page: number; finie: boolean }>;
}

/** Un nommé au Ballon d'Or : ses chiffres sur tous les matchs officiels de la saison. */
export interface NomineBallonDor {
  joueur: JoueurId;
  nom: string;
  club: ClubId;
  ligne: Ligne;
  age: number;
  matchs: number;
  buts: number;
  passes: number;
  note: number;
  sansButEncaisse: number;
  /** compétitions remportées en y prenant une vraie part */
  titres: CompId[];
  points: number;
}

/** Les nommés, du vainqueur au dernier. */
export interface BallonDorSaison { nomines: NomineBallonDor[] }

export interface StatsGlobales {
  blessures: number;
  joursBlessure: number;
  retraites: number;
  jeunes: number;
  transferts: number;
  prets: number;
  libres: number;
  depuisSaison: number;
  /** marché des entraîneurs (indicateurs d'équilibre) ; absent dans les anciennes sauvegardes */
  entraineurs?: StatsEntraineurs;
}

export interface StatsEntraineurs {
  /** arrivées d'un entraîneur dans un club (nominations) */
  changements: number;
  licenciements: number;
  retraites: number;
  /** entraîneurs créés (noms inventés, anciens joueurs, adjoints) */
  nouveaux: number;
  refus: number;
  /** jours de vacance cumulés des postes pourvus */
  joursVacance: number;
  /** postes vacants pourvus (dénominateur de la durée moyenne de vacance) */
  pourvus: number;
  /** anciens joueurs devenus entraîneurs */
  reconversions: number;
  /** adjoints promus */
  adjoints: number;
  /** coachs à nom inventé créés (nouvelles générations) */
  inventes: number;
  /** actualités publiques « entraîneur » publiées */
  actualites: number;
}

// ───────────────────────── Scouting ─────────────────────────

export interface Recruteur {
  id: string;
  nom: string;
  /** 1 (stagiaire) à 4 (réseau mondial) */
  niveau: number;
  embauche: number;
}

export interface MissionScouting {
  id: string;
  recruteur: string;
  /** pays (nom de nationalité), championnat (id de compétition) ou profil */
  cible: { type: 'pays' | 'ligue' | 'profil'; valeur?: string; ligne?: Ligne; ageMax?: number; valeurMax?: number };
  libelle: string;
  debut: number;
  semaines: number;
  restantes: number;
  /** joueurs repérés avec leur intérêt */
  trouvailles: { joueur: JoueurId; score: number }[];
  /** une piste chaude a déjà été signalée pendant cette mission */
  chaude?: boolean;
}

export interface RapportScouting {
  id: string;
  mission: string;
  libelle: string;
  recruteur: string;
  jour: number;
  joueurs: JoueurId[];
}

export interface EtatScouting {
  recruteurs: Recruteur[];
  missions: MissionScouting[];
  rapports: RapportScouting[];
  /** joueurs suivis (shortlist) */
  suivis: JoueurId[];
  compteur: number;
}

// ───────────────────────── Entraîneurs ─────────────────────────

/** 'e123' (ordinateur), 'eh-<managerId>' (humain), 'r-<clubId>' (vrai entraîneur 2025-26) */
export type EntraineurId = string;
export type StatutEntraineur = 'poste' | 'libre' | 'retraite';
export type ProfilAmbition = 'carrieriste' | 'equilibre' | 'fidele';
export type PalierEntraineur = 'prometteur' | 'moyen' | 'experimente' | 'reconnu' | 'mondial';

export interface BilanVND { j: number; v: number; n: number; d: number; bp: number; bc: number }

export interface PeriodeEntraineur {
  club: ClubId;
  /** jours */
  debut: number;
  fin: number | null;
  saisonDebut: number;
  saisonFin: number | null;
  /** matchs officiels avec ce club */
  bilan: BilanVND;
  titres: number;
  motifFin?: 'licencie' | 'depart' | 'fin-contrat' | 'remplace-humain' | 'retraite';
}

export interface TitreEntraineur { saison: number; comp: CompId; nom: string; club: ClubId; age: number; exploit?: boolean }
export interface DistinctionEntraineur { saison: number; type: 'annee-championnat' | 'annee-europe'; comp?: CompId; club: ClubId }

export interface RecordsEntraineur {
  /** meilleure série sans défaite (tous matchs officiels) */
  serieSansDefaite: number;
  /** interne, non affiché */
  serieEnCours: number;
  plusLargeVictoire: { ecart: number; score: [number, number]; adversaire: ClubId; saison: number } | null;
  /** saisons dans un même club */
  plusLonguePeriode: number;
}

export interface PosteEntraineur {
  club: ClubId;
  /** jour d'arrivée */
  depuis: number;
  /** saison de fin de contrat */
  finContrat: number;
  /** €/an, indicatif (compris dans le « fonctionnement » du club, jamais débité en plus) */
  salaire: number;
  /** 0-100, direction (ordinateur seulement) */
  confiance: number;
  objectif: Objectif | null;
  /** matchs dirigés au club (période de grâce) */
  matchsAuClub: number;
}

/** Carrière d'un entraîneur avant 2025-26 (voir `Entraineur.avant`). */
export interface CarriereAvant {
  matchs: number;
  /** ancien format : total des titres (affichage seul) */
  titres?: number;
  championnats?: number;
  coupes?: number;
  ldc?: number;
  /** autres titres européens (Ligue Europa, Conférence, Coupe des coupes) */
  europe?: number;
}

export interface Entraineur {
  id: EntraineurId;
  nom: string;
  nomComplet: string;
  /** même format que les joueurs (nom anglais du pays) */
  nationalite: string;
  age: number;
  /** 1-99 */
  reputation: number;
  /** 20-95 (humain : 0, ignorée) */
  competence: number;
  /** plafond de compétence (caché) */
  potentiel: number;
  ambition: ProfilAmbition;
  /** style préféré */
  style: Style;
  /** double l'effet sur la progression des 23 ans et moins */
  formateur: boolean;
  statut: StatutEntraineur;
  club: ClubId | null;
  poste: PosteEntraineur | null;
  /** jour */
  libreDepuis?: number;
  /** saison du dernier changement de club (un seul par saison) */
  dernierMouvement?: number;
  /** saison du dernier licenciement */
  licencieSaison?: number;
  /** carrière d'un manager humain */
  manager?: ManagerId;
  /** issu du fichier des vrais entraîneurs 2025-26 */
  reel?: boolean;
  /** instantané pris à la retraite du joueur (le joueur n'existe plus dans `etat.joueurs`) */
  ancienJoueur?: {
    joueur: JoueurId; dernierClub: ClubId | null; matchs: number; buts: number;
    noteMax: number; ligne: Ligne; saisonRetraite: number;
  };
  origine: 'initial' | 'reel' | 'nouveau' | 'ancien-joueur' | 'adjoint' | 'humain';
  /** total (= somme des périodes) */
  carriere: BilanVND;
  periodes: PeriodeEntraineur[];
  titres: TitreEntraineur[];
  distinctions: DistinctionEntraineur[];
  records: RecordsEntraineur;
  /** matchs dirigés pendant la saison en cours avec le club actuel (évolution annuelle, distinctions) */
  saisonEnCours?: { saison: number; club: ClubId; j: number };
  /**
   * carrière d'entraîneur principal avant 2025-26. Ancien format (`matchs` et `titres` seuls, valeurs fabriquées) :
   * affichage seul. Nouveau format (`championnats` renseigné, vraie carrière du fichier des entraîneurs réels) :
   * compte en partie dans le score de carrière et pour la longévité (voir pantheon.ts).
   */
  avant?: CarriereAvant;
  retraite?: { saison: number; age: number };
  pantheon?: { saison: number; score: number };
}
