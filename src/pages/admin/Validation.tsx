import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  decider, deciderRevendication, decisionsFiche, fichesParStatut, fusionnerFiches, listerDoublons, listerRevendications, type Decision,
} from '../../api/admin';
import { mediasFiche } from '../../api/client';
import AvecMotif, { type Choix } from '../../components/AvecMotif';
import Etat from '../../components/Etat';
import { MediaPrive } from '../../components/Media';
import Message, { Retour } from '../../components/Message';
import Pagination from '../../components/Pagination';
import { dateFr, dateHeureFr, jours, libelleContact, libelleStatut } from '../../lib/format';
import { useReferentiels } from '../../lib/referentiels';
import { useAction, useCharge } from '../../lib/requetes';
import type { Fiche, StatutFiche } from '../../types';

export function Fiches() {
  const { nomZone, nomCategorie } = useReferentiels();
  const [statut, setStatut] = useState<StatutFiche>('soumise');
  const [page, setPage] = useState(1);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const charge = useCharge(() => fichesParStatut(statut, page), [statut, page]);
  const action = useAction();
  const trancher = (f: Fiche, d: Decision, motif?: string) => action.lancer(() => decider(f.id, d, motif), `Décision enregistrée pour « ${f.nom} ».`, () => { setOuverte(null); charge.recharger(); });

  return (
    <>
      <label>Statut
        <select value={statut} onChange={(e) => { setStatut(e.target.value as StatutFiche); setPage(1); }}>
          {Object.entries(libelleStatut).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(r) => (
          <>
            {!r.items.length && <Message>Aucune fiche à ce statut.</Message>}
            <ul className="espace-liste">
              {r.items.map((f) => (
                <li key={f.id} className="element">
                  <button type="button" className="lien-bouton" aria-expanded={ouverte === f.id} onClick={() => setOuverte(ouverte === f.id ? null : f.id)}>{f.nom}</button>
                  <p className="meta">{f.categorieIds.map(nomCategorie).join(' · ')}, {nomZone(f.zoneId)}, mise à jour le {dateFr(f.dateMaj)}{f.creeeParAgentId && ', recensée par un agent'}</p>
                  {ouverte === f.id && <Detail f={f} occupe={action.occupe} trancher={trancher} />}
                </li>
              ))}
            </ul>
            <Pagination page={r.page} parPage={r.parPage} total={r.total} onChange={setPage} />
          </>
        )}
      </Etat>
    </>
  );
}

function Detail({ f, occupe, trancher }: { f: Fiche; occupe: boolean; trancher: (f: Fiche, d: Decision, motif?: string) => void }) {
  const historique = useCharge(() => decisionsFiche(f.id), [f.id]);
  const medias = useCharge(() => mediasFiche(f.id), [f.id]);
  const choix: Choix[] = f.statut === 'soumise' ? [
    { libelle: 'Publier', motif: 'aucun', principal: true, agir: () => trancher(f, 'publier') },
    { libelle: 'Demander une correction', motif: 'requis', agir: (m) => trancher(f, 'corriger', m) },
    { libelle: 'Refuser', motif: 'requis', agir: (m) => trancher(f, 'refuser', m) },
  ] : f.statut === 'publiee' ? [{ libelle: 'Suspendre', motif: 'requis', agir: (m) => trancher(f, 'suspendre', m) }]
    : f.statut === 'suspendue' ? [{ libelle: 'Remettre en ligne', motif: 'aucun', principal: true, agir: () => trancher(f, 'publier') }] : [];
  const horaires = f.horaires.filter((h) => !h.ferme).map((h) => `${jours[h.jour]} ${h.ouverture} à ${h.fermeture}`).join(', ');
  return (
    <>
      {f.description && <p>{f.description}</p>}
      <dl className="details">
        <dt>Lieu</dt><dd>{[f.repere, f.adresse].filter(Boolean).join(', ')}{f.adressePrivee && ' (privé)'}</dd>
        {f.contacts.map((c) => <div key={c.type + c.valeur} style={{ display: 'contents' }}><dt>{libelleContact[c.type]}</dt><dd>{c.valeur}{!c.public && ' (privé)'}</dd></div>)}
        {horaires && <><dt>Horaires</dt><dd>{horaires}</dd></>}
        {f.motifDecision && <><dt>Dernier motif</dt><dd>{f.motifDecision}</dd></>}
      </dl>
      {!!medias.data?.length && <div className="galerie">{medias.data.map((m) => <MediaPrive key={m.id} url={m.url} mime={m.mime} alt={m.usage} />)}</div>}
      <p><Link to={`/fiche/${f.id}`}>Voir la fiche complète</Link></p>
      {choix.length > 0 && <AvecMotif choix={choix} disabled={occupe} />}
      {!!historique.data?.length && (
        <>
          <h3>Décisions passées</h3>
          <ul className="liste-simple">{historique.data.map((d) => <li key={d.id}>{dateHeureFr(d.date)} : {d.decision}{d.motif && `, ${d.motif}`}</li>)}</ul>
        </>
      )}
    </>
  );
}

export function Revendications() {
  const charge = useCharge(listerRevendications, []);
  const action = useAction();
  const trancher = (id: string, accepter: boolean, motif?: string) => action.lancer(() => deciderRevendication(id, accepter, motif), accepter ? 'La fiche a maintenant un responsable.' : 'Demande refusée.', charge.recharger);
  return (
    <>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(l) => (l.length ? (
          <ul className="espace-liste">
            {l.map((r) => (
              <li key={r.id} className="element">
                <Link className="element-titre" to={`/fiche/${r.ficheId}`}>{r.ficheNom}</Link>
                <p>{r.demandeur}, {r.contact}, le {dateFr(r.date)}</p>
                <p>{r.message}</p>
                {r.preuves.length > 0 ? <div className="galerie">{r.preuves.map((p, i) => <MediaPrive key={p} url={p} alt={`Justificatif ${i + 1}`} />)}</div> : <p className="petit">Aucun justificatif.</p>}
                <AvecMotif disabled={action.occupe} choix={[
                  { libelle: 'Accepter', motif: 'aucun', principal: true, agir: () => trancher(r.id, true) },
                  { libelle: 'Refuser', motif: 'requis', agir: (m) => trancher(r.id, false, m) },
                ]} />
              </li>
            ))}
          </ul>
        ) : <Message>Aucune revendication en attente.</Message>)}
      </Etat>
    </>
  );
}

export function Doublons() {
  const charge = useCharge(listerDoublons, []);
  const action = useAction();
  const fusionner = (garde: string, doublon: string, motif = '') => action.lancer(() => fusionnerFiches(garde, doublon, motif), 'Fiches fusionnées.', charge.recharger);
  return (
    <>
      <p className="petit">La fiche conservée reçoit les avis, favoris et demandes de l’autre, qui est archivée.</p>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(l) => (l.length ? (
          <ul className="espace-liste">
            {l.map((d) => (
              <li key={d.a + d.b} className="element">
                <p>A : <Link to={`/fiche/${d.a}`}>{d.nomA}</Link></p>
                <p>B : <Link to={`/fiche/${d.b}`}>{d.nomB}</Link></p>
                <p className="badges">{d.motifs.map((m) => <span key={m} className="badge">{m === 'telephone' ? 'Même numéro' : 'Nom et lieu proches'}</span>)}</p>
                <AvecMotif disabled={action.occupe} libelleMotif="Motif de la fusion" choix={[
                  { libelle: 'Garder A et archiver B', motif: 'requis', agir: (m) => fusionner(d.a, d.b, m) },
                  { libelle: 'Garder B et archiver A', motif: 'requis', agir: (m) => fusionner(d.b, d.a, m) },
                ]} />
              </li>
            ))}
          </ul>
        ) : <Message>Aucun doublon probable.</Message>)}
      </Etat>
    </>
  );
}
