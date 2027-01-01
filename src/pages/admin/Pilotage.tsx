import { useState, type FormEvent } from 'react';
import {
  annulerImport, apercuImport, appliquerImport, exporterFiches, exporterStatistiques, lireJournal, lireParametres, listerModeles, majModele, majParametre,
  statistiques, type Apercu, type Modele,
} from '../../api/admin';
import ChoixZone from '../../components/ChoixZone';
import Confirmer from '../../components/Confirmer';
import Etat from '../../components/Etat';
import Message, { Retour } from '../../components/Message';
import { libelleRole } from '../../lib/droits';
import { dateHeureFr, libelleDemande, libelleModeration, libelleStatutDemande } from '../../lib/format';
import { useAction, useCharge } from '../../lib/requetes';
import type { Role, StatutDemande, StatutModeration, TypeDemande } from '../../types';

/* ---------- Statistiques ---------- */

function Tableau({ titre, colonnes, lignes }: { titre: string; colonnes: string[]; lignes: (string | number)[][] }) {
  return (
    <>
      <h3>{titre}</h3>
      {!lignes.length ? <p className="petit">Aucune donnée.</p> : (
        <div className="defile">
          <table className="tableau">
            <thead><tr>{colonnes.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{lignes.map((l, i) => <tr key={i}>{l.map((x, n) => <td key={n}>{x}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function Statistiques() {
  const [jours, setJours] = useState(30);
  const charge = useCharge(() => statistiques(jours), [jours]);
  const action = useAction();
  const somme = (l: { total: number }[]) => l.reduce((n, x) => n + x.total, 0);
  return (
    <>
      <label>Période
        <select value={jours} onChange={(e) => setJours(Number(e.target.value))}>{[7, 30, 90, 365].map((n) => <option key={n} value={n}>{n} derniers jours</option>)}</select>
      </label>
      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(() => exporterStatistiques(jours, 'xlsx'))}>Exporter en Excel</button>
        <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(() => exporterStatistiques(jours, 'csv'))}>Exporter en CSV</button>
      </div>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(s) => (
          <>
            <div className="tuiles-chiffres">
              <div className="chiffre"><strong>{somme(s.fichesParZone)}</strong>Fiches publiées, au total</div>
              <div className="chiffre"><strong>{s.fichesActualisees}</strong>Fiches mises à jour</div>
              <div className="chiffre"><strong>{somme(s.inscriptions)}</strong>Inscriptions</div>
              <div className="chiffre"><strong>{somme(s.demandes)}</strong>Demandes</div>
              <div className="chiffre"><strong>{somme(s.avis)}</strong>Avis</div>
            </div>
            <Tableau titre="Fiches publiées par zone" colonnes={['Zone', 'Fiches']} lignes={s.fichesParZone.map((x) => [x.zone, x.total])} />
            <Tableau titre="Fiches publiées par catégorie" colonnes={['Catégorie', 'Fiches']} lignes={s.fichesParCategorie.map((x) => [x.categorie, x.total])} />
            <Tableau titre="Inscriptions" colonnes={['Rôle', 'Comptes']} lignes={s.inscriptions.map((x) => [libelleRole[x.role as Role] ?? x.role, x.total])} />
            <Tableau titre="Demandes" colonnes={['Type', 'Statut', 'Nombre']} lignes={s.demandes.map((x) => [libelleDemande[x.type as TypeDemande] ?? x.type, libelleStatutDemande[x.statut as StatutDemande] ?? x.statut, x.total])} />
            <Tableau titre="Avis" colonnes={['Statut', 'Nombre']} lignes={s.avis.map((x) => [libelleModeration[x.statut as StatutModeration] ?? x.statut, x.total])} />
            <Tableau titre="Recherches sans résultat" colonnes={['Recherche', 'Fois']} lignes={s.recherchesSansResultat.map((x) => [x.q, x.total])} />
            <Tableau titre="Agents" colonnes={['Agent', 'Collectes', 'Validées']} lignes={s.agents.map((x) => [x.nom, x.collectes, x.validees])} />
          </>
        )}
      </Etat>
    </>
  );
}

/* ---------- Import et export ---------- */

export function Echanges() {
  const action = useAction();
  const [zone, setZone] = useState('');
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [doublons, setDoublons] = useState(false);
  const [applique, setApplique] = useState<string | null>(null);
  return (
    <>
      <div className="carte">
        <h3>Exporter les fiches</h3>
        <label>Zone<ChoixZone vide="Toutes" valeur={zone} onChange={setZone} /></label>
        <p className="petit">Seuls les contacts publics sont exportés.</p>
        <div className="actions-formulaire">
          <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(() => exporterFiches('xlsx', zone))}>Excel</button>
          <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(() => exporterFiches('csv', zone))}>CSV</button>
        </div>
      </div>
      <div className="carte">
        <h3>Importer des fiches</h3>
        <p>Fichier CSV ou Excel, 2 000 lignes au plus. Colonnes : nom, categorie, zone, repere, telephone, description, lat, lng.</p>
        <input type="file" aria-label="Fichier à importer" accept=".csv,.xlsx" disabled={action.occupe} onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) { setApplique(null); setApercu(null); void action.lancer(() => apercuImport(f), undefined, setApercu); }
        }} />
        {apercu && (
          <>
            <Message>{apercu.total} ligne(s) lue(s) : {apercu.valides} prête(s), {apercu.erreurs.length} en erreur, {apercu.doublons.length} doublon(s) possible(s). Rien n’est encore importé.</Message>
            {apercu.erreurs.length > 0 && <details open><summary>Erreurs</summary><ul>{apercu.erreurs.slice(0, 100).map((x) => <li key={x.numero}>Ligne {x.numero} : {x.erreurs.join(' ')}</li>)}</ul></details>}
            {apercu.doublons.length > 0 && (
              <>
                <details><summary>Doublons possibles</summary><ul>{apercu.doublons.slice(0, 100).map((x) => <li key={x.numero}>Ligne {x.numero} : {x.doublons.join(', ')}</li>)}</ul></details>
                <label className="case"><input type="checkbox" checked={doublons} onChange={(e) => setDoublons(e.target.checked)} />Importer aussi les doublons possibles</label>
              </>
            )}
            <button type="button" className="btn-principal" disabled={action.occupe || (!apercu.valides && !(doublons && apercu.doublons.length))} onClick={() => action.lancer(() => appliquerImport(apercu.id, doublons), undefined, (r) => {
              setApplique(apercu.id); setApercu(null);
              action.setInfo({ type: 'succes', texte: `${r.creees} fiche(s) importée(s), à valider dans « Fiches ».` });
            })}>Importer</button>
          </>
        )}
        <Retour info={action.info} />
        {applique && <Confirmer libelle="Annuler cet import" question="Les fiches importées et jamais modifiées seront archivées." disabled={action.occupe}
          onConfirmer={() => action.lancer(() => annulerImport(applique), undefined, (r) => { setApplique(null); action.setInfo({ type: 'succes', texte: `${r.retirees} fiche(s) retirée(s), ${r.conservees} conservée(s).` }); })} />}
      </div>
    </>
  );
}

/* ---------- Modèles de messages ---------- */

export function Messages() {
  const charge = useCharge(listerModeles, []);
  return (
    <>
      <p className="petit">Gardez les mots entre accolades, comme {'{nom}'} : ils sont remplacés à l’envoi.</p>
      <Etat charge={charge}>
        {(l) => l.map((m) => (
          <details key={m.cle} className="element">
            <summary>{m.titre} <span className="badge">{m.cle.endsWith('.wo') ? 'Wolof' : 'Français'}</span>{m.personnalise && <span className="badge badge-info">Modifié</span>}</summary>
            <FormModele key={m.titre + m.corps} m={m} recharger={charge.recharger} />
          </details>
        ))}
      </Etat>
    </>
  );
}
function FormModele({ m, recharger }: { m: Modele; recharger: () => void }) {
  const [titre, setTitre] = useState(m.titre);
  const [corps, setCorps] = useState(m.corps);
  const action = useAction();
  return (
    <form className="formulaire" onSubmit={(e: FormEvent) => { e.preventDefault(); void action.lancer(() => majModele(m.cle, titre.trim(), corps.trim()), 'Message enregistré.', recharger); }}>
      <label>Titre<input required maxLength={120} value={titre} onChange={(e) => setTitre(e.target.value)} /></label>
      <label>Message<textarea required rows={3} maxLength={500} value={corps} onChange={(e) => setCorps(e.target.value)} /></label>
      <Retour info={action.info} />
      <button className="btn-secondaire" disabled={action.occupe}>Enregistrer</button>
    </form>
  );
}

/* ---------- Paramètres : valeurs par défaut du serveur quand rien n'est enregistré ---------- */

type Reglage = { cle: string; libelle: string; aide: string } & ({ defaut: number; min: number; max: number } | { defaut: boolean });
const REGLAGES: Reglage[] = [
  { cle: 'fiches.confirmation_jours', libelle: 'Jours avant de demander une confirmation', aide: 'Au-delà, la fiche est signalée « à confirmer ».', defaut: 180, min: 30, max: 730 },
  { cle: 'annuaire.masquer_apres_jours', libelle: 'Jours avant de masquer une fiche non confirmée', aide: '0 : jamais masquée.', defaut: 0, min: 0, max: 3650 },
  { cle: 'moderation.avis_a_priori', libelle: 'Relire les avis avant publication', aide: 'Sinon, ils sont publiés aussitôt.', defaut: true },
  { cle: 'messages.wolof', libelle: 'Envoyer les messages en wolof à ceux qui l’ont choisi', aide: 'Faites relire les textes avant d’activer.', defaut: false },
];

export function Parametres() {
  const charge = useCharge(lireParametres, []);
  const action = useAction();
  const enregistrer = (cle: string, v: number | boolean) => action.lancer(() => majParametre(cle, v), 'Paramètre enregistré.', charge.recharger);
  return (
    <>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(p) => REGLAGES.map((r) => {
          const valeur = p[r.cle] ?? r.defaut;
          return (
            <div key={r.cle} className="element">
              {typeof r.defaut === 'boolean' ? (
                <label className="case"><input type="checkbox" disabled={action.occupe} checked={!!valeur} onChange={(e) => enregistrer(r.cle, e.target.checked)} />{r.libelle}</label>
              ) : (
                <form key={String(valeur)} onSubmit={(e) => { e.preventDefault(); void enregistrer(r.cle, Number(new FormData(e.currentTarget).get('v'))); }}>
                  <label>{r.libelle}<input name="v" type="number" required min={'min' in r ? r.min : 0} max={'max' in r ? r.max : undefined} defaultValue={Number(valeur)} /></label>
                  <button className="btn-secondaire" disabled={action.occupe}>Enregistrer</button>
                </form>
              )}
              <p className="petit">{r.aide}</p>
            </div>
          );
        })}
      </Etat>
    </>
  );
}

/* ---------- Journal ---------- */

export function Journal() {
  const [page, setPage] = useState(1);
  const charge = useCharge(() => lireJournal(page), [page]);
  return (
    <Etat charge={charge}>
      {(l) => (
        <>
          <Tableau titre="Actions d’administration" colonnes={['Date', 'Action', 'Élément', 'Compte']} lignes={l.map((x) => [dateHeureFr(x.date), x.action, x.ressource, x.acteurId ?? 'Système'])} />
          <div className="pagination">
            <button type="button" className="btn-secondaire" disabled={page <= 1} onClick={() => setPage(page - 1)}>Plus récentes</button>
            <button type="button" className="btn-secondaire" disabled={l.length < 50} onClick={() => setPage(page + 1)}>Plus anciennes</button>
          </div>
        </>
      )}
    </Etat>
  );
}
