import { useState } from 'preact/hooks';
import { Ambulance, ArrowUpRight, ChevronDown, ChevronUp, Coins, FileText, Repeat, Send, Ban } from 'lucide-preact';
import { estimation, nationaliteFr, salaireDemande, type EtatJeu, type Joueur } from '@club-manager/engine';
import { Barre, Ecusson, Forme, Ligne, montant, Note, poste } from './commun';
import { aller } from './routeur';

type Colonne = 'note' | 'age' | 'pot' | 'energie' | 'valeur' | 'contrat' | 'salaire' | 'club' | 'nom' | 'ligne' | 'stats';

const ORDRE_LIGNE = { G: 0, D: 1, M: 2, A: 3 };

export interface OptionsTable {
  /** club du manager (pour l'estimation du potentiel) */
  monClub: string | null;
  energie?: boolean;
  salaire?: boolean;
  /** colonne « salaire demandé » : ce que le joueur réclamerait pour venir dans ce club */
  demandePour?: string;
  club?: boolean;
  stats?: boolean;
  limite?: number;
  /** tri initial (par défaut : par poste) */
  triNote?: boolean;
}

export function iconesStatut(etat: EtatJeu, j: Joueur, monClub: string | null) {
  const res = [];
  if (j.refusNegociationJusqua > etat.jour) {
    const jours = j.refusNegociationJusqua - etat.jour;
    const quoi = j.clubId === monClub ? 'Refuse de prolonger' : 'Ne veut plus discuter';
    res.push(<span title={`${quoi} (encore ${jours} j)`} class="statut refus"><Ban size={12} class="ic" /> refus {jours}j</span>);
  }
  if (j.suspension && j.suspension > 0) res.push(<span title={`Suspendu pour ${j.suspension} match(s)`} class="statut rouge"><i class="carton rouge" /> {j.suspension}</span>);
  if (j.blessure && j.blessure.jusqua > etat.jour) res.push(<span title={`${j.blessure.libelle} (${j.blessure.jusqua - etat.jour} j)`} class="statut rouge"><Ambulance size={14} class="ic" /> {j.blessure.jusqua - etat.jour}j</span>);
  if (j.pret && j.pret.clubPreteur === monClub) res.push(<span title={`Prêté à ${etat.clubs[j.clubId!]?.nom}`} class="statut"><ArrowUpRight size={14} class="ic" /> prêté</span>);
  else if (j.pret) res.push(<span title={`Prêté par ${etat.clubs[j.pret.clubPreteur]?.nom}`} class="statut"><Repeat size={14} class="ic" /></span>);
  if (j.enVente) res.push(<span title="Sur la liste des transferts" class="statut"><Coins size={14} class="ic" /></span>);
  if (j.enPret) res.push(<span title="Proposé au prêt" class="statut"><Send size={14} class="ic" /></span>);
  if (j.contrat && j.contrat.fin <= etat.saison && j.clubId === monClub) res.push(<span title="Contrat se terminant en fin de saison" class="statut orange"><FileText size={14} class="ic" /></span>);
  return res;
}

export function TableJoueurs({ etat, joueurs, options }: { etat: EtatJeu; joueurs: Joueur[]; options: OptionsTable }) {
  const [tri, setTri] = useState<{ col: Colonne; desc: boolean }>(options.triNote ? { col: 'note', desc: true } : { col: 'ligne', desc: false });
  const est = (j: Joueur) => (options.monClub ? estimation(etat, options.monClub, j) : null);
  const clubDemande = options.demandePour ? etat.clubs[options.demandePour] : null;
  const demande = (j: Joueur) => (clubDemande ? salaireDemande(etat, j, clubDemande) : 0);
  const cle = (j: Joueur): number | string => {
    switch (tri.col) {
      case 'note': return j.note;
      case 'age': return j.age;
      case 'pot': { const x = est(j); return x ? (x.min + x.max) / 2 : 0; }
      case 'energie': return j.energie;
      case 'valeur': return j.valeur;
      case 'contrat': return j.contrat?.fin ?? 0;
      case 'salaire': return options.demandePour ? demande(j) : j.contrat?.salaire ?? 0;
      case 'club': return j.clubId ? etat.clubs[j.clubId]?.nom ?? '' : '';
      case 'nom': return j.nom;
      case 'stats': return j.stats.buts * 100 + j.stats.matchs;
      default: return ORDRE_LIGNE[j.ligne] * 1000 - j.note;
    }
  };
  const tries = [...joueurs].sort((a, b) => {
    const x = cle(a), y = cle(b);
    const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number);
    return tri.desc ? -c : c;
  }).slice(0, options.limite ?? 500);

  const th = (col: Colonne, libelle: string, classe = '') => (
    <th class={`triable ${classe} ${tri.col === col ? 'trie' : ''}`} onClick={() => setTri({ col, desc: tri.col === col ? !tri.desc : col !== 'nom' && col !== 'ligne' && col !== 'age' && col !== 'club' })}>
      {libelle}{tri.col === col ? (tri.desc ? <ChevronDown size={14} class="ic" /> : <ChevronUp size={14} class="ic" />) : null}
    </th>
  );

  return (
    <div class="table-defile">
      <table class="table joueurs">
        <thead>
          <tr>
            {th('ligne', 'Pos')}
            {th('nom', 'Nom')}
            {options.club && th('club', 'Club', 'cache-mobile')}
            {th('age', 'Âge', 'num')}
            {th('note', 'Note', 'num')}
            {options.monClub && th('pot', 'Pot.', 'num')}
            {options.energie && th('energie', 'Énergie', 'cache-mobile')}
            {options.stats && th('stats', 'M / B / P', 'num cache-mobile')}
            {th('valeur', 'Valeur', 'num')}
            {th('contrat', 'Contrat', 'num cache-mobile')}
            {options.salaire && th('salaire', 'Salaire', 'num cache-mobile')}
            {clubDemande && th('salaire', 'Salaire demandé', 'num')}
          </tr>
        </thead>
        <tbody>
          {tries.map((j) => {
            const x = est(j);
            return (
              <tr key={j.id} class="cliquable" onClick={() => aller(`joueur/${j.id}`)}>
                <td><Ligne l={j.ligne} /> <small class="muet">{poste(j)}</small></td>
                <td class="nom">
                  <span>{j.nom}</span>{options.energie && <Forme f={j.forme} />}
                  <small class="muet nat">{nationaliteFr(j.nationalite)}</small>
                  {iconesStatut(etat, j, options.monClub)}
                </td>
                {options.club && <td class="cache-mobile">{j.clubId ? <span class="nom-club"><Ecusson club={etat.clubs[j.clubId]} taille={16} /> {etat.clubs[j.clubId]?.court}</span> : <span class="muet">Libre</span>}</td>}
                <td class="num">{j.age}</td>
                <td class="num"><Note n={j.note} petit /></td>
                {options.monClub && <td class="num muet">{x ? (x.type === 'potentiel' ? (x.min === x.max ? `${x.min}` : `${x.min}-${x.max}`) : `↘${x.max}`) : ''}</td>}
                {options.energie && <td class="cache-mobile"><Barre valeur={j.energie} /></td>}
                {options.stats && <td class="num cache-mobile">{j.stats.matchs} / {j.stats.buts} / {j.stats.passes}</td>}
                <td class="num">{montant(j.valeur)}</td>
                <td class="num cache-mobile">{j.contrat ? j.contrat.fin + 1 : '–'}</td>
                {options.salaire && <td class="num cache-mobile">{j.contrat ? montant(j.contrat.salaire) : '–'}</td>}
                {clubDemande && <td class="num">{montant(demande(j))}/an</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {joueurs.length > tries.length && <p class="muet">… {joueurs.length - tries.length} autres joueurs (affine la recherche).</p>}
      {tries.length > 0 && <p class="muet legende"><Coins size={14} class="ic" /> à vendre · <Send size={14} class="ic" /> à prêter · <Repeat size={14} class="ic" /> prêté · <Ambulance size={14} class="ic" /> blessé · <FileText size={14} class="ic" /> fin de contrat en juin</p>}
    </div>
  );
}
