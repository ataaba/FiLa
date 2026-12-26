import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import type { Role } from '../types';

/** Contrôle d'accès côté interface. La vérification réelle se fait sur le serveur à chaque requête. */
export default function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, aLeRole } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/connexion" state={{ de: location.pathname }} replace />;
  if (!aLeRole(...roles)) {
    return (
      <section className="carte">
        <h1>Accès refusé</h1>
        <p>Cette page n’est pas accessible avec votre profil.</p>
      </section>
    );
  }
  return <>{children}</>;
}
