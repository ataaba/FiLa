import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ajouterMedia, corrigerCollecte, envoyerCollecte, fichesDansZone, getFichePrivee, mesCollectes } from '../api/client';
import { HorsLigneError } from '../api/http';
import { useAuth } from '../auth/AuthContext';
import ChoixZone from '../components/ChoixZone';
import Etat from '../components/Etat';
import FicheForm from '../components/FicheForm';
import Message, { Retour } from '../components/Message';
import { aujourdhui, libelleStatut, versBrouillon } from '../lib/format';
import { enregistrerLocale, lireLocale, nouvelIdLocal, supprimerLocale, type StatutLocal } from '../lib/offline';
import { useAction, useCharge } from '../lib/requetes';
import type { FicheDraft } from '../types';

/** Collecte terrain. Un agent ne publie jamais : la fiche passe toujours par la validation. */
export default function Recensement() {
  const { collecteId, localId } = useParams();
  return collecteId ? <Envoyee key={collecteId} id={collecteId} /> : <Saisie key={localId ?? 'nouveau'} localId={localId} />;
}

function Saisie({ localId }: { localId?: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const agentId = user?.id ?? '';
  const [locale] = useState(() => (localId ? lireLocale(agentId, localId) : undefined));
  const [id] = useState(() => locale?.id ?? nouvelIdLocal());
  const [consentementDate] = useState(() => locale?.consentementDate ?? aujourdhui());
  const [resultat, setResultat] = useState<{ ficheId: string; doublons: { id: string; nom: string }[] } | null>(null);
  const action = useAction();

  if (localId && !locale) return <Message>Ce brouillon n’est plus sur l’appareil. <Link to="/espace">Retour</Link></Message>;

  const garder = (fiche: FicheDraft, statut: StatutLocal) => enregistrerLocale({ id, agentId, fiche, consentementDate, statut });

  const sauver = (fiche: FicheDraft, soumettre: boolean) => {
    if (!soumettre) {
      garder(fiche, 'brouillon');
      return action.setInfo({ type: 'succes', texte: 'Brouillon enregistré sur l’appareil. Il ne sera envoyé que lorsque vous le soumettrez.' });
    }
    void action.lancer(async () => {
      try {
        const r = await envoyerCollecte({ cleClient: id, consentementDate, fiche });
        supprimerLocale(id);
        return r;
      } catch (e) {
        if (!(e instanceof HorsLigneError)) throw e;
        garder(fiche, 'a_envoyer');
        return null;
      }
    }, undefined, (r) => {
      if (r) setResultat({ ficheId: r.ficheId, doublons: r.doublonsPossibles });
      else navigate('/espace');
    });
  };

  if (resultat) {
    return (
      <section>
        <h1>Fiche envoyée</h1>
        <Message type="succes">La fiche attend la validation.</Message>
        {resultat.doublons.length > 0 && (
          <Message>Fiches proches déjà enregistrées : {resultat.doublons.map((d) => d.nom).join(', ')}. L’équipe vérifiera s’il s’agit d’un doublon.</Message>
        )}
        <Photos ficheId={resultat.ficheId} />
        <Link className="btn-principal" to="/espace">Terminer</Link>
      </section>
    );
  }

  return (
    <section>
      <h1>{locale ? 'Reprendre le recensement' : 'Nouveau recensement'}</h1>
      <p className="petit">Sans réseau, la fiche soumise est gardée sur l’appareil et part à la reconnexion.</p>
      {locale?.erreur && <Message type="erreur">{locale.erreur}</Message>}
      <DejaPresentes />
      <FicheForm mode="agent" initial={locale?.fiche} consentementInitial={!!locale} envoiEnCours={action.occupe} onSubmit={sauver} />
      <Retour info={action.info} />
    </section>
  );
}

/** Pour éviter de recenser deux fois le même lieu. */
function DejaPresentes() {
  const [zone, setZone] = useState('');
  const charge = useCharge(() => (zone ? fichesDansZone(zone) : Promise.resolve([])), [zone]);
  return (
    <details className="element">
      <summary>Voir les fiches déjà présentes dans une zone</summary>
      <label>Zone<ChoixZone valeur={zone} onChange={setZone} /></label>
      {zone && (
        <Etat charge={charge}>
          {(l) => (l.length ? (
            <ul className="liste-simple">{l.map((f) => <li key={f.id}><strong>{f.nom}</strong> {f.repere} <span className="badge">{libelleStatut[f.statut]}</span></li>)}</ul>
          ) : <p className="petit">Aucune fiche dans cette zone.</p>)}
        </Etat>
      )}
    </details>
  );
}

function Envoyee({ id }: { id: string }) {
  const navigate = useNavigate();
  const action = useAction();
  const charge = useCharge(async () => {
    const collecte = (await mesCollectes()).find((c) => c.id === id);
    return collecte ? { collecte, fiche: await getFichePrivee(collecte.ficheId) } : null;
  }, [id]);
  return (
    <section>
      <h1>Recensement envoyé</h1>
      <Etat charge={charge}>
        {(d) => {
          if (!d) return <Message>Collecte introuvable.</Message>;
          return (
            <>
              <p><strong>{d.fiche.nom}</strong> <span className="badge">{libelleStatut[d.fiche.statut]}</span></p>
              {d.fiche.statut !== 'publiee' && <Photos ficheId={d.fiche.id} />}
              {d.fiche.statut === 'a_corriger' && (
                <>
                  <Message>Correction demandée : {d.collecte.motifDecision}</Message>
                  <FicheForm key={d.fiche.version} mode="agent" initial={versBrouillon(d.fiche)} consentementInitial statut={d.fiche.statut} sansBrouillon
                    envoiEnCours={action.occupe}
                    onSubmit={(v) => action.lancer(() => corrigerCollecte(id, v, d.fiche.version), undefined, () => navigate('/espace'))} />
                  <Retour info={action.info} />
                </>
              )}
            </>
          );
        }}
      </Etat>
    </section>
  );
}

function Photos({ ficheId }: { ficheId: string }) {
  const action = useAction();
  const [n, setN] = useState(0);
  const [accord, setAccord] = useState(false);
  return (
    <div className="element">
      <h2>Photos</h2>
      <label className="case">
        <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} />
        La personne recensée accepte la publication de ces photos.
      </label>
      <label>Ajouter une photo
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!accord || action.occupe} onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void action.lancer(() => ajouterMedia(ficheId, 'galerie', f), 'Photo envoyée. Elle sera visible après relecture.', () => setN((x) => x + 1));
        }} />
      </label>
      {n > 0 && <p className="petit">{n} photo(s) ajoutée(s).</p>}
      <Retour info={action.info} />
    </div>
  );
}
