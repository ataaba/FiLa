import { Link } from 'react-router-dom';
import type { Fiche } from '../types';
import { nomCategorie, nomZone } from '../lib/format';
import { estOuvert } from '../api/client';
import Icon, { type NomIcone } from './Icon';

/** Icône selon la catégorie principale (repli : épingle). */
export function iconeCategorie(categorieIds: string[]): NomIcone {
  const id = categorieIds[0] ?? '';
  if (id.startsWith('c-alim')) return 'store';
  if (id.startsWith('c-art')) return 'tool';
  if (id.startsWith('c-sante')) return 'heart';
  return 'pin';
}

export default function FicheCard({ fiche, index = 0 }: { fiche: Fiche; index?: number }) {
  const ouvert = estOuvert(fiche, new Date());
  return (
    <article className="fiche-carte" style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}>
      <div className="fiche-icone" aria-hidden="true">
        <Icon nom={iconeCategorie(fiche.categorieIds)} size={22} />
      </div>
      <div className="fiche-corps">
        <Link to={`/fiche/${fiche.id}`} className="fiche-titre">{fiche.nom}</Link>
        <p className="meta">
          {fiche.categorieIds.map(nomCategorie).join(' · ')} · {nomZone(fiche.zoneId)}
        </p>
        <p className="badges">
          <span className={ouvert ? 'badge badge-ok' : 'badge'}>
            <span className={ouvert ? 'point point-vivant' : 'point'} aria-hidden="true" />
            {ouvert ? 'Ouvert' : 'Fermé'}
          </span>
          {fiche.verifiee && <span className="badge badge-info"><Icon nom="check" size={14} /> Vérifiée</span>}
        </p>
        <p className="resume">{fiche.description}</p>
      </div>
    </article>
  );
}
