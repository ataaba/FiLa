import { Link } from 'react-router-dom';
import { demandesEnvoyees, demandesRecues } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import Etat from '../components/Etat';
import Message from '../components/Message';
import Onglets, { useOnglet, type Onglet } from '../components/Onglets';
import { dateFr, dateHeureFr, libelleDemande, libelleStatutDemande } from '../lib/format';
import { useCharge } from '../lib/requetes';

type Vue = 'envoyees' | 'recues';
const ENVOYEES: Onglet<Vue> = { id: 'envoyees', libelle: 'Envoyées' };
const RECUES: Onglet<Vue> = { id: 'recues', libelle: 'Reçues' };

export default function Demandes() {
  const { aLeRole } = useAuth();
  // Un professionnel ouvre d'abord ce qu'il a reçu.
  const onglets = aLeRole('prestataire', 'livreur') ? [RECUES, ENVOYEES] : [ENVOYEES, RECUES];
  const [vue, choisir] = useOnglet(onglets);
  const charge = useCharge(vue === 'recues' ? demandesRecues : demandesEnvoyees, [vue]);
  return (
    <section>
      <h1>Demandes</h1>
      <Onglets libelle="Demandes" onglets={onglets} actif={vue} onChange={choisir} />
      <Etat charge={charge}>
        {(liste) => (liste.length ? (
          <ul className="espace-liste">
            {liste.map((d) => (
              <li key={d.id} className="element">
                <Link className="element-titre" to={`/demandes/${d.id}`}>{libelleDemande[d.type]} : {d.ficheNom}</Link>
                <p className="badges"><span className={d.statut === 'acceptee' ? 'badge badge-ok' : 'badge'}>{libelleStatutDemande[d.statut]}</span></p>
                <p className="petit">{d.debut ? `Rendez-vous le ${dateHeureFr(d.debut)}` : `Envoyée le ${dateFr(d.creeLe)}`}</p>
              </li>
            ))}
          </ul>
        ) : <Message>{vue === 'recues' ? 'Aucune demande reçue.' : 'Aucune demande. Ouvrez une fiche pour demander un devis, un rendez-vous ou une livraison.'}</Message>)}
      </Etat>
    </section>
  );
}
