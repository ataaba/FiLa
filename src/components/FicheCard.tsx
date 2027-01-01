import { Link } from 'react-router-dom';
import { urlMedia } from '../api/http';
import { distanceFr, estOuvert, libelleDisponibilite, libelleVehicule } from '../lib/format';
import { iconeSecteur } from '../lib/icones';
import { useReferentiels } from '../lib/referentiels';
import type { Fiche, ProfilLivreur } from '../types';
import Etoiles from './Etoiles';
import Icon from './Icon';

export default function FicheCard({ fiche, livreur, index = 0 }: { fiche: Fiche; livreur?: ProfilLivreur; index?: number }) {
  const { nomZone, nomCategorie, secteurDe } = useReferentiels();
  const ouvert = estOuvert(fiche);
  return (
    <article className="fiche-carte" style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}>
      <div className="fiche-icone" aria-hidden="true">
        {fiche.logo ? <img src={urlMedia(fiche.logo)} alt="" loading="lazy" /> : <Icon nom={iconeSecteur(secteurDe(fiche.categorieIds[0])?.nom)} size={22} />}
      </div>
      <div className="fiche-corps">
        <Link to={`/fiche/${fiche.id}`} className="fiche-titre">{fiche.nom}</Link>
        <p className="meta">
          {fiche.categorieIds.map(nomCategorie).join(' · ')} · {nomZone(fiche.zoneId)}
          {fiche.distanceM !== undefined && ` · à ${distanceFr(fiche.distanceM)}`}
        </p>
        <p className="badges">
          {fiche.sponsorise && <span className="badge badge-or">Sponsorisé</span>}
          {fiche.horaires.length > 0 && (
            <span className={ouvert ? 'badge badge-ok' : 'badge'}>
              <span className={ouvert ? 'point point-vivant' : 'point'} aria-hidden="true" />
              {ouvert ? 'Ouvert' : 'Fermé'}
            </span>
          )}
          {fiche.disponibilite !== 'non_renseigne' && (
            <span className={fiche.disponibilite === 'disponible' ? 'badge badge-ok' : 'badge'}>{libelleDisponibilite[fiche.disponibilite]}</span>
          )}
          {fiche.verifiee && <span className="badge badge-info"><Icon nom="check" size={14} /> Vérifiée</span>}
          {livreur?.vehicules.map((v) => <span key={v} className="badge">{libelleVehicule[v]}</span>)}
        </p>
        {fiche.notes.moyenne !== null && <Etoiles note={fiche.notes.moyenne} nombre={fiche.notes.nombre} />}
        {fiche.description && <p className="resume">{fiche.description}</p>}
      </div>
    </article>
  );
}
