import { useState } from 'react';
import { ajouterMedia, mediasFiche, supprimerMedia } from '../../api/client';
import Confirmer from '../../components/Confirmer';
import Etat from '../../components/Etat';
import { MediaPrive } from '../../components/Media';
import Message, { Retour } from '../../components/Message';
import { libelleModeration } from '../../lib/format';
import { useAction, useCharge } from '../../lib/requetes';
import type { UsageMedia } from '../../types';
import { Recours } from './Gestion';

const USAGES: Record<UsageMedia, { libelle: string; accepte: string; aide: string }> = {
  galerie: { libelle: 'Photo ou vidéo', accepte: 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime', aide: 'Photo : 8 Mo au plus. Vidéo MP4 : 20 Mo au plus.' },
  logo: { libelle: 'Logo', accepte: 'image/jpeg,image/png,image/webp', aide: '8 Mo au plus.' },
  preuve: { libelle: 'Justificatif (privé)', accepte: 'image/jpeg,image/png,image/webp,application/pdf', aide: 'Visible seulement de vous et de l’équipe FiLa. PDF : 5 Mo au plus.' },
};
const Mo = 1024 * 1024;

export default function Medias({ ficheId }: { ficheId: string }) {
  const charge = useCharge(() => mediasFiche(ficheId), [ficheId]);
  const action = useAction();
  const [usage, setUsage] = useState<UsageMedia>('galerie');
  const [droits, setDroits] = useState(false);

  const envoyer = (f: File) => {
    const max = f.type.startsWith('video/') ? 20 : f.type === 'application/pdf' ? 5 : 8;
    if (f.size > max * Mo) return action.setInfo({ type: 'erreur', texte: `Ce fichier dépasse ${max} Mo.` });
    void action.lancer(() => ajouterMedia(ficheId, usage, f), usage === 'preuve' ? 'Justificatif enregistré.' : 'Fichier envoyé. Il sera visible après relecture.', charge.recharger);
  };

  return (
    <>
      <div className="element">
        <h2>Ajouter un fichier</h2>
        <label>Type
          <select value={usage} onChange={(e) => setUsage(e.target.value as UsageMedia)}>
            {Object.entries(USAGES).map(([k, u]) => <option key={k} value={k}>{u.libelle}</option>)}
          </select>
        </label>
        <label className="case">
          <input type="checkbox" checked={droits} onChange={(e) => setDroits(e.target.checked)} />
          J’ai le droit de publier ce contenu.
        </label>
        <label>Fichier
          <input type="file" accept={USAGES[usage].accepte} disabled={!droits || action.occupe}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) envoyer(f); }} />
        </label>
        <p className="petit">{action.occupe ? 'Envoi en cours…' : USAGES[usage].aide}</p>
        <Retour info={action.info} />
      </div>
      <Etat charge={charge}>
        {(l) => (l.length ? (
          <ul className="espace-liste offres">
            {l.map((m) => (
              <li key={m.id} className="element">
                <MediaPrive url={m.url} mime={m.mime} alt={USAGES[m.usage].libelle} />
                <p className="badges">
                  <span className="badge">{USAGES[m.usage].libelle}</span>
                  {m.usage !== 'preuve' && <span className={m.statut === 'publie' ? 'badge badge-ok' : m.statut === 'refuse' ? 'badge badge-alerte' : 'badge badge-or'}>{libelleModeration[m.statut]}</span>}
                </p>
                {m.statut === 'refuse' && <>{m.motif && <p className="petit">Motif : {m.motif}</p>}<Recours type="media" id={m.id} /></>}
                <Confirmer libelle="Supprimer" question="Supprimer ce fichier ?" disabled={action.occupe}
                  onConfirmer={() => action.lancer(() => supprimerMedia(m.id), 'Fichier supprimé.', charge.recharger)} />
              </li>
            ))}
          </ul>
        ) : <Message>Aucun fichier pour le moment.</Message>)}
      </Etat>
    </>
  );
}
