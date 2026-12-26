import { Link } from 'react-router-dom';
import type { Fiche } from '../types';
import { nomCategorie, nomZone } from '../lib/format';
import { estOuvert } from '../api/client';

export default function FicheCard({ fiche }: { fiche: Fiche }) {
  const ouvert = estOuvert(fiche, new Date());
  return (
    <article className="fiche-carte">
      <Link to={`/fiche/${fiche.id}`} className="fiche-titre">{fiche.nom}</Link>
      <p className="meta">
        {fiche.categorieIds.map(nomCategorie).join(' · ')} — {nomZone(fiche.zoneId)}
      </p>
      <p className="badges">
        <span className={ouvert ? 'badge badge-ok' : 'badge'}>{ouvert ? 'Ouvert' : 'Fermé'}</span>
        {fiche.verifiee && <span className="badge badge-info">Vérifiée</span>}
      </p>
      <p className="resume">{fiche.description}</p>
    </article>
  );
}
