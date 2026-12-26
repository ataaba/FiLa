import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { envoyerCollecte, mesCollectes, mesFiches } from '../api/client';
import { libelleStatut, messageErreur, nomZone } from '../lib/format';
import { lireBrouillons, supprimerLocal, synchroniser, type BrouillonLocal } from '../lib/offline';
import { useEnLigne } from '../lib/useEnLigne';
import Message from '../components/Message';
import type { Collecte, Fiche } from '../types';

export default function Espace() {
  const { user } = useAuth();
  if (user?.role === 'agent') return <Recensement />;
  return <MaFiche />;
}

/* ---------- Prestataire : ses fiches ---------- */

function MaFiche() {
  const { user } = useAuth();
  const [fiches, setFiches] = useState<Fiche[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (user) mesFiches(user).then(setFiches).catch((e) => setErreur(messageErreur(e)));
  }, [user]);

  return (
    <section>
      <h1>Mes fiches</h1>
      {erreur && <Message type="erreur">{erreur}</Message>}
      {fiches?.length === 0 && (
        <Message>Vous n’avez pas encore de fiche. Créez-la pour apparaître dans l’annuaire.</Message>
      )}
      <ul className="liste-simple">
        {fiches?.map((f) => (
          <li key={f.id} className="fiche-carte">
            <strong>{f.nom}</strong> — {nomZone(f.zoneId)}
            <p className="badges"><span className="badge">{libelleStatut[f.statut]}</span></p>
            {f.motifDecision && <p className="petit">Motif : {f.motifDecision}</p>}
            <Link className="btn-secondaire" to={`/espace/fiches/${f.id}`}>Modifier</Link>
          </li>
        ))}
      </ul>
      <Link className="btn-principal" to="/espace/fiches/nouvelle">Créer une fiche</Link>
    </section>
  );
}

/* ---------- Agent : collecte terrain ---------- */

type LigneCollecte = { cle: string; nom: string; zone: string; statut: string; origine: 'local' | 'serveur'; id: string };

function Recensement() {
  const { user } = useAuth();
  const enLigne = useEnLigne();
  const [serveur, setServeur] = useState<Collecte[]>([]);
  const [locaux, setLocaux] = useState<BrouillonLocal[]>([]);
  const [info, setInfo] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const [sync, setSync] = useState(false);

  const charger = () => {
    if (!user) return;
    setLocaux(lireBrouillons(user.id));
    mesCollectes(user.id).then(setServeur).catch(() => undefined);
  };

  const synchroniserMaintenant = async () => {
    if (!user) return;
    setSync(true);
    const r = await synchroniser(user.id, (b) => envoyerCollecte(user.id, b.brouillon, b.consentement));
    setSync(false);
    charger();
    if (r.envoyes + r.echecs > 0) {
      setInfo({ type: r.echecs ? 'erreur' : 'succes', texte: `${r.envoyes} collecte(s) envoyée(s)${r.echecs ? `, ${r.echecs} en échec (nouvel essai plus tard)` : ''}.` });
    }
  };

  useEffect(() => { charger(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Synchronisation automatique au retour du réseau.
  useEffect(() => {
    if (enLigne && lireBrouillons(user?.id ?? '').length > 0) synchroniserMaintenant();
  }, [enLigne]); // eslint-disable-line react-hooks/exhaustive-deps

  const lignes: LigneCollecte[] = [
    ...locaux.map((b) => ({ cle: b.id, id: b.id, nom: b.brouillon.nom || '(sans nom)', zone: nomZone(b.brouillon.zoneId), statut: 'Sur l’appareil', origine: 'local' as const })),
    ...serveur.map((c) => ({ cle: c.id, id: c.id, nom: c.brouillon.nom, zone: nomZone(c.brouillon.zoneId), statut: c.statut === 'recu' ? 'Reçue par le serveur' : 'Envoyée', origine: 'serveur' as const })),
  ];

  return (
    <section>
      <h1>Mes recensements</h1>
      {info && <Message type={info.type}>{info.texte}</Message>}
      {locaux.length > 0 && (
        <div className="actions-formulaire">
          <button className="btn-secondaire" disabled={!enLigne || sync} onClick={synchroniserMaintenant}>
            {sync ? 'Envoi…' : `Envoyer les brouillons (${locaux.length})`}
          </button>
          {!enLigne && <span className="petit">Disponible à la reconnexion.</span>}
        </div>
      )}
      {lignes.length === 0 && <Message>Aucun recensement pour le moment.</Message>}
      <ul className="liste-simple">
        {lignes.map((l) => (
          <li key={l.cle} className="fiche-carte">
            <strong>{l.nom}</strong> — {l.zone}
            <p className="badges"><span className="badge">{l.statut}</span></p>
            {l.origine === 'local' && (
              <button className="btn-discret" onClick={() => { supprimerLocal(l.id); charger(); }}>Supprimer le brouillon</button>
            )}
          </li>
        ))}
      </ul>
      <Link className="btn-principal" to="/espace/recensement/nouveau">Nouveau recensement</Link>
    </section>
  );
}
