import { mesFavoris, retirerFavori } from '../api/client';
import Etat from '../components/Etat';
import FicheCard from '../components/FicheCard';
import Message, { Retour } from '../components/Message';
import { useAction, useCharge } from '../lib/requetes';

export default function Favoris() {
  const favoris = useCharge(mesFavoris, []);
  const action = useAction();
  return (
    <section>
      <h1>Mes favoris</h1>
      <Retour info={action.info} />
      <Etat charge={favoris}>
        {(l) => (l.length ? (
          <div className="liste">
            {l.map((f, i) => (
              <div key={f.id}>
                <FicheCard fiche={f} index={i} />
                <button type="button" className="btn-discret" disabled={action.occupe} aria-label={`Retirer ${f.nom} de mes favoris`}
                  onClick={() => action.lancer(() => retirerFavori(f.id), undefined, favoris.recharger)}>Retirer</button>
              </div>
            ))}
          </div>
        ) : <Message>Aucun favori. Ouvrez une fiche pour l’ajouter ici.</Message>)}
      </Etat>
    </section>
  );
}
