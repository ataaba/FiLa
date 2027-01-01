import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ErreurApi } from '../api/http';
import { messageErreur } from '../lib/format';
import type { Info } from '../lib/requetes';

export default function Message({ type = 'info', children }: { type?: 'info' | 'erreur' | 'succes'; children: ReactNode }) {
  return <div className={`message message-${type}`} role={type === 'erreur' ? 'alert' : 'status'}>{children}</div>;
}

/** Refus du serveur, avec la suite à donner quand il y en a une. */
export function Erreur({ erreur }: { erreur: unknown }) {
  if (!erreur) return null;
  const code = erreur instanceof ErreurApi ? erreur.code : '';
  return (
    <Message type="erreur">
      {messageErreur(erreur)}
      {code === 'offre_insuffisante' && <> <Link to="/offres">Voir les offres</Link></>}
      {code === 'authentification_renforcee' && <> <Link to="/compte">Activer la double authentification</Link></>}
      {code === 'non_authentifie' && <> <Link to="/connexion">Se connecter</Link></>}
    </Message>
  );
}

/** Résultat d'une action (voir useAction). */
export function Retour({ info }: { info: Info | null }) {
  if (!info) return null;
  if (info.erreur) return <Erreur erreur={info.erreur} />;
  return <Message type={info.type}>{info.texte}</Message>;
}
