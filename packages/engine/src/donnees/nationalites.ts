/**
 * Nationalités : nom français et « culture » (pour générer des prénoms cohérents).
 */
type Culture = 'fr' | 'en' | 'es' | 'pt' | 'it' | 'de' | 'nl' | 'nordic' | 'slave' | 'balkan' | 'turc' | 'grec'
  | 'afr_fr' | 'afr_en' | 'arabe' | 'latam' | 'jp' | 'kr' | 'int';

const TABLE: Record<string, [string, Culture]> = {
  Spain: ['Espagne', 'es'], France: ['France', 'fr'], Germany: ['Allemagne', 'de'], Italy: ['Italie', 'it'],
  England: ['Angleterre', 'en'], Netherlands: ['Pays-Bas', 'nl'], Brazil: ['Brésil', 'pt'], Portugal: ['Portugal', 'pt'],
  Belgium: ['Belgique', 'nl'], Denmark: ['Danemark', 'nordic'], Norway: ['Norvège', 'nordic'], Austria: ['Autriche', 'de'],
  Croatia: ['Croatie', 'balkan'], Sweden: ['Suède', 'nordic'], Argentina: ['Argentine', 'latam'], Switzerland: ['Suisse', 'de'],
  'Türkiye': ['Turquie', 'turc'], Senegal: ['Sénégal', 'afr_fr'], Poland: ['Pologne', 'slave'], Morocco: ['Maroc', 'arabe'],
  "Côte d'Ivoire": ["Côte d'Ivoire", 'afr_fr'], 'Republic of Ireland': ['Irlande', 'en'], Czechia: ['Tchéquie', 'slave'],
  Scotland: ['Écosse', 'en'], Nigeria: ['Nigeria', 'afr_en'], Ghana: ['Ghana', 'afr_en'], Serbia: ['Serbie', 'balkan'],
  'United States': ['États-Unis', 'en'], Japan: ['Japon', 'jp'], Greece: ['Grèce', 'grec'], Ukraine: ['Ukraine', 'slave'],
  Romania: ['Roumanie', 'balkan'], Mali: ['Mali', 'afr_fr'], Cameroon: ['Cameroun', 'afr_fr'], Algeria: ['Algérie', 'arabe'],
  Finland: ['Finlande', 'nordic'], Uruguay: ['Uruguay', 'latam'], Wales: ['Pays de Galles', 'en'], Australia: ['Australie', 'en'],
  Colombia: ['Colombie', 'latam'], Hungary: ['Hongrie', 'slave'], 'Bosnia and Herzegovina': ['Bosnie-Herzégovine', 'balkan'],
  Qatar: ['Qatar', 'arabe'], Mexico: ['Mexique', 'latam'], Albania: ['Albanie', 'balkan'], Slovakia: ['Slovaquie', 'slave'],
  'Congo DR': ['RD Congo', 'afr_fr'], Iceland: ['Islande', 'nordic'], Slovenia: ['Slovénie', 'balkan'], Kosovo: ['Kosovo', 'balkan'],
  Guinea: ['Guinée', 'afr_fr'], 'Korea Republic': ['Corée du Sud', 'kr'], Canada: ['Canada', 'en'], Georgia: ['Géorgie', 'slave'],
  Ecuador: ['Équateur', 'latam'], 'Northern Ireland': ['Irlande du Nord', 'en'], Tunisia: ['Tunisie', 'arabe'], Gambia: ['Gambie', 'afr_en'],
  'Burkina Faso': ['Burkina Faso', 'afr_fr'], Jamaica: ['Jamaïque', 'en'], Montenegro: ['Monténégro', 'balkan'], Angola: ['Angola', 'pt'],
  'Cabo Verde': ['Cap-Vert', 'pt'], Chile: ['Chili', 'latam'], 'Guinea-Bissau': ['Guinée-Bissau', 'pt'], Bulgaria: ['Bulgarie', 'balkan'],
  Russia: ['Russie', 'slave'], Suriname: ['Suriname', 'nl'], Cyprus: ['Chypre', 'grec'], Azerbaijan: ['Azerbaïdjan', 'turc'],
  Venezuela: ['Venezuela', 'latam'], Israel: ['Israël', 'int'], Gabon: ['Gabon', 'afr_fr'], Togo: ['Togo', 'afr_fr'],
  'New Zealand': ['Nouvelle-Zélande', 'en'], Indonesia: ['Indonésie', 'int'], 'South Africa': ['Afrique du Sud', 'afr_en'],
  Haiti: ['Haïti', 'afr_fr'], 'Sierra Leone': ['Sierra Leone', 'afr_en'], Zimbabwe: ['Zimbabwe', 'afr_en'], Luxembourg: ['Luxembourg', 'fr'],
  Comoros: ['Comores', 'afr_fr'], Mauritania: ['Mauritanie', 'arabe'], Paraguay: ['Paraguay', 'latam'],
  'Dominican Republic': ['République dominicaine', 'latam'], 'North Macedonia': ['Macédoine du Nord', 'balkan'], Congo: ['Congo', 'afr_fr'],
  Kenya: ['Kenya', 'afr_en'], Benin: ['Bénin', 'afr_fr'], Egypt: ['Égypte', 'arabe'], 'Central African Republic': ['Centrafrique', 'afr_fr'],
  Panama: ['Panama', 'latam'], 'Equatorial Guinea': ['Guinée équatoriale', 'afr_fr'], Armenia: ['Arménie', 'slave'], Zambia: ['Zambie', 'afr_en'],
  Madagascar: ['Madagascar', 'afr_fr'], 'Costa Rica': ['Costa Rica', 'latam'], Iraq: ['Irak', 'arabe'], Peru: ['Pérou', 'latam'],
  'Saudi Arabia': ['Arabie saoudite', 'arabe'], Lithuania: ['Lituanie', 'slave'], Latvia: ['Lettonie', 'slave'], Estonia: ['Estonie', 'slave'],
  Iran: ['Iran', 'int'], Liberia: ['Liberia', 'afr_en'], Uzbekistan: ['Ouzbékistan', 'int'], Mozambique: ['Mozambique', 'pt'], Libya: ['Libye', 'arabe'],
};

export function nationaliteFr(nat: string): string {
  return TABLE[nat]?.[0] ?? nat;
}

export function cultureDe(nat: string): Culture {
  return TABLE[nat]?.[1] ?? 'int';
}

export const PRENOMS: Record<Culture, string[]> = {
  fr: ['Lucas', 'Hugo', 'Théo', 'Nathan', 'Enzo', 'Louis', 'Mathis', 'Noah', 'Jules', 'Tom', 'Maxime', 'Clément', 'Baptiste', 'Romain', 'Antoine', 'Valentin', 'Quentin', 'Kylian', 'Rayan', 'Adrien', 'Florian', 'Corentin', 'Bastien', 'Yanis', 'Matteo', 'Evan', 'Gabin', 'Loïc'],
  en: ['Jack', 'Harry', 'Oliver', 'George', 'Charlie', 'James', 'Callum', 'Josh', 'Lewis', 'Ryan', 'Connor', 'Kieran', 'Jamie', 'Ben', 'Sam', 'Liam', 'Mason', 'Tyler', 'Jordan', 'Luke', 'Reece', 'Alfie', 'Archie', 'Ethan', 'Owen', 'Declan'],
  es: ['Pablo', 'Álvaro', 'Hugo', 'Sergio', 'Javier', 'Diego', 'Adrián', 'Marcos', 'Iker', 'Unai', 'Rubén', 'Raúl', 'Carlos', 'Mario', 'Dani', 'Pedro', 'Víctor', 'Aitor', 'Óscar', 'Jorge', 'Gonzalo', 'Íñigo', 'Pau', 'Nico', 'Marc', 'Alejandro'],
  pt: ['João', 'Pedro', 'Tiago', 'Rafael', 'Diogo', 'Gonçalo', 'Bruno', 'Rúben', 'André', 'Lucas', 'Gabriel', 'Matheus', 'Vitor', 'Felipe', 'Rodrigo', 'Gustavo', 'Thiago', 'Luís', 'Nuno', 'Bernardo', 'Caio', 'Renan', 'Igor', 'Danilo'],
  it: ['Lorenzo', 'Matteo', 'Alessandro', 'Federico', 'Davide', 'Andrea', 'Marco', 'Luca', 'Giacomo', 'Riccardo', 'Nicolò', 'Simone', 'Gianluca', 'Stefano', 'Tommaso', 'Edoardo', 'Filippo', 'Pietro', 'Samuele', 'Manuel', 'Christian', 'Mattia', 'Gabriele', 'Daniele'],
  de: ['Leon', 'Lukas', 'Jonas', 'Felix', 'Maximilian', 'Paul', 'Niklas', 'Tim', 'Jannik', 'Florian', 'Kevin', 'Julian', 'Moritz', 'Tobias', 'Fabian', 'Luca', 'Finn', 'Nico', 'Marvin', 'Dominik', 'Kai', 'Jamal', 'Sebastian', 'Benedikt'],
  nl: ['Daan', 'Sem', 'Lars', 'Bram', 'Thijs', 'Jesse', 'Ruben', 'Stijn', 'Milan', 'Joey', 'Jens', 'Wout', 'Sven', 'Tygo', 'Jurriën', 'Kees', 'Senne', 'Arne', 'Jorthy', 'Mats', 'Teun', 'Xavi', 'Quinten', 'Romano'],
  nordic: ['Oscar', 'Emil', 'William', 'Elias', 'Oliver', 'Magnus', 'Mikkel', 'Rasmus', 'Kasper', 'Andreas', 'Jonas', 'Sander', 'Erling', 'Viktor', 'Anton', 'Isak', 'Alexander', 'Joakim', 'Kristoffer', 'Mathias', 'Frederik', 'Gustav', 'Aron', 'Eirik'],
  slave: ['Jakub', 'Kamil', 'Mateusz', 'Piotr', 'Tomáš', 'Ondřej', 'Adam', 'Patrik', 'Dominik', 'Oleksandr', 'Mykola', 'Artem', 'Dmytro', 'Bartosz', 'Krzysztof', 'Lukáš', 'Martin', 'Vladimir', 'Ivan', 'Marek', 'Dávid', 'Roland', 'Giorgi', 'Levan'],
  balkan: ['Luka', 'Ivan', 'Marko', 'Nikola', 'Josip', 'Mateo', 'Ante', 'Filip', 'Stefan', 'Dušan', 'Aleksandar', 'Milan', 'Edin', 'Amar', 'Armin', 'Andrei', 'Rareș', 'Ianis', 'Kristijan', 'Bruno', 'Lovro', 'Elseid', 'Arbër', 'Nemanja'],
  turc: ['Arda', 'Kerem', 'Emre', 'Mert', 'Burak', 'Can', 'Yusuf', 'Ozan', 'Kaan', 'Berkay', 'Cengiz', 'Hakan', 'Ferdi', 'Orkun', 'Eren', 'Semih', 'Barış', 'Enes', 'Oğuz', 'Umut'],
  grec: ['Giorgos', 'Konstantinos', 'Dimitris', 'Nikos', 'Christos', 'Vangelis', 'Kostas', 'Giannis', 'Fotis', 'Tasos', 'Petros', 'Andreas', 'Stavros', 'Lefteris'],
  afr_fr: ['Moussa', 'Ibrahima', 'Mamadou', 'Cheikh', 'Abdoulaye', 'Ousmane', 'Sékou', 'Amadou', 'Seydou', 'Lamine', 'Boubacar', 'Yves', 'Serge', 'Christian', 'Franck', 'Wilfried', 'Ismaël', 'Habib', 'Pape', 'Kalidou', 'Désiré', 'Jean-Philippe', 'Arnaud', 'Junior'],
  afr_en: ['Chidi', 'Emeka', 'Samuel', 'Victor', 'Kelechi', 'Ademola', 'Kwame', 'Kofi', 'Thomas', 'Joseph', 'Ebenezer', 'Ibrahim', 'Musa', 'Alex', 'Ola', 'Tunde', 'Daniel', 'Abdul', 'Mohammed', 'Paul'],
  arabe: ['Youssef', 'Achraf', 'Hakim', 'Sofiane', 'Ismaël', 'Riyad', 'Amine', 'Bilal', 'Nayef', 'Karim', 'Hamza', 'Anass', 'Ilias', 'Zakaria', 'Mehdi', 'Rayan', 'Adam', 'Saïd', 'Walid', 'Yassine', 'Omar', 'Ayoub'],
  latam: ['Juan', 'Santiago', 'Matías', 'Nicolás', 'Facundo', 'Lautaro', 'Julián', 'Enzo', 'Thiago', 'Agustín', 'Federico', 'Rodrigo', 'Luis', 'Jhon', 'Andrés', 'Cristian', 'Franco', 'Valentín', 'Darwin', 'Alexis', 'Ángel', 'Gonzalo'],
  jp: ['Takumi', 'Kaoru', 'Daichi', 'Ritsu', 'Takefusa', 'Wataru', 'Ko', 'Ao', 'Kyogo', 'Daizen', 'Hiroki', 'Junya', 'Yuki', 'Kento', 'Sota', 'Ayase'],
  kr: ['Min-jae', 'Heung-min', 'Kang-in', 'Hee-chan', 'Gue-sung', 'Jae-sung', 'In-beom', 'Seung-ho', 'Woo-yeong', 'Jun-ho'],
  int: ['Adam', 'David', 'Daniel', 'Alex', 'Leo', 'Michael', 'Noah', 'Samuel', 'Gabriel', 'Ali', 'Omar', 'Elias', 'Ari', 'Rafael'],
};

/** Noms de secours si aucune nationalité n'est connue. */
export const NOMS_SECOURS: Record<Culture, string[]> = {
  fr: ['Martin', 'Bernard', 'Dubois', 'Lefèvre', 'Moreau', 'Laurent', 'Garnier', 'Roux', 'Fournier', 'Girard', 'Bonnet', 'Lambert', 'Fontaine', 'Chevalier', 'Morel', 'Perrin', 'Rousseau', 'Blanc', 'Guérin', 'Faure'],
  en: ['Smith', 'Taylor', 'Brown', 'Wilson', 'Walker', 'Wright', 'Hughes', 'Clarke', 'Hall', 'Turner', 'Cooper', 'Ward', 'Morris', 'Bennett', 'Hayes', 'Barnes'],
  es: ['García', 'Martínez', 'López', 'Sánchez', 'Romero', 'Navarro', 'Torres', 'Domínguez', 'Gil', 'Serrano', 'Molina', 'Ortega', 'Delgado', 'Castro'],
  pt: ['Silva', 'Santos', 'Ferreira', 'Pereira', 'Oliveira', 'Costa', 'Rodrigues', 'Martins', 'Sousa', 'Lopes', 'Carvalho', 'Gomes'],
  it: ['Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco', 'Bruno', 'Gallo', 'Conti', 'Mancini'],
  de: ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Hoffmann', 'Koch', 'Richter', 'Wolf', 'Neumann', 'Krüger'],
  nl: ['de Jong', 'Jansen', 'de Vries', 'van den Berg', 'Bakker', 'Visser', 'Smit', 'Meijer', 'Mulder', 'Bos', 'Peeters', 'Maes', 'Claes', 'Wouters'],
  nordic: ['Hansen', 'Johansen', 'Nielsen', 'Larsen', 'Andersen', 'Pedersen', 'Eriksson', 'Lindqvist', 'Berg', 'Holm', 'Dahl', 'Lund'],
  slave: ['Nowak', 'Kowalski', 'Wiśniewski', 'Novák', 'Svoboda', 'Dvořák', 'Kovalenko', 'Shevchenko', 'Bondarenko', 'Horváth', 'Kiss'],
  balkan: ['Horvat', 'Kovačić', 'Babić', 'Jovanović', 'Petrović', 'Nikolić', 'Popescu', 'Ionescu', 'Hodžić', 'Krasniqi', 'Berisha'],
  turc: ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Aydın', 'Öztürk', 'Arslan', 'Doğan'],
  grec: ['Papadopoulos', 'Georgiou', 'Nikolaou', 'Pappas', 'Dimitriou', 'Konstantinou', 'Ioannou'],
  afr_fr: ['Diallo', 'Traoré', 'Koné', 'Diop', 'Ndiaye', 'Camara', 'Sangaré', 'Kouassi', 'Touré', 'Mbaye', 'Fofana', 'Bamba'],
  afr_en: ['Okafor', 'Adeyemi', 'Mensah', 'Boateng', 'Owusu', 'Eze', 'Nwosu', 'Asante', 'Osei', 'Ogunleye'],
  arabe: ['Benali', 'El Amrani', 'Haddad', 'Mansouri', 'Bennani', 'Belkacem', 'Saidi', 'Ziani', 'Hassan', 'Ibrahim'],
  latam: ['González', 'Rodríguez', 'Fernández', 'Gómez', 'Díaz', 'Pérez', 'Álvarez', 'Ramírez', 'Suárez', 'Vargas', 'Herrera'],
  jp: ['Tanaka', 'Suzuki', 'Takahashi', 'Watanabe', 'Itō', 'Yamamoto', 'Nakamura', 'Kobayashi'],
  kr: ['Kim', 'Lee', 'Park', 'Choi', 'Jung', 'Kang', 'Cho', 'Yoon'],
  int: ['Cohen', 'Levi', 'Rahimov', 'Santoso', 'Tan', 'Nazarov'],
};

/** Nationalités tirées pour les jeunes d'un pays donné (la plupart sont du pays, les autres viennent d'ailleurs). */
export const NATIONALITE_PAYS: Record<string, string> = {
  FRA: 'France', ENG: 'England', ESP: 'Spain', ITA: 'Italy', GER: 'Germany', POR: 'Portugal', NED: 'Netherlands',
  TUR: 'Türkiye', BEL: 'Belgium', SCO: 'Scotland', GRE: 'Greece', AUT: 'Austria', SUI: 'Switzerland', CZE: 'Czechia',
  DEN: 'Denmark', NOR: 'Norway', SWE: 'Sweden', POL: 'Poland', CRO: 'Croatia', ROU: 'Romania', UKR: 'Ukraine',
  HUN: 'Hungary', AZE: 'Azerbaijan', CYP: 'Cyprus', FIN: 'Finland', IRL: 'Republic of Ireland',
};

/** Nationalités « étrangères » fréquentes dans les centres de formation, par pays. */
export const NATIONALITES_IMMIGRATION: Record<string, string[]> = {
  FRA: ['Senegal', "Côte d'Ivoire", 'Mali', 'Cameroon', 'Algeria', 'Morocco', 'Congo DR', 'Guinea', 'Portugal'],
  ENG: ['Republic of Ireland', 'Scotland', 'Wales', 'Nigeria', 'Ghana', 'Jamaica'],
  ESP: ['Argentina', 'Morocco', 'Brazil', 'Uruguay', 'Colombia'],
  ITA: ['Argentina', 'Brazil', 'Albania', 'Nigeria', 'Uruguay'],
  GER: ['Türkiye', 'Poland', 'Croatia', 'Austria', 'Ghana', 'Kosovo'],
  DEFAUT: ['Brazil', 'Nigeria', 'Ghana', 'Senegal', 'Argentina', 'Croatia', 'Serbia'],
};
