import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useEnLigne } from '../lib/useEnLigne';

export default function Layout() {
  const { user, deconnecter } = useAuth();
  const navigate = useNavigate();
  const enLigne = useEnLigne();

  return (
    <>
      <a className="lien-evitement" href="#contenu">Aller au contenu</a>
      <header className="entete">
        <div className="entete-ligne">
          <Link to="/" className="marque">FiLa</Link>
          {user ? (
            <button className="btn-discret" onClick={() => { deconnecter(); navigate('/'); }}>Quitter</button>
          ) : (
            <Link className="btn-discret" to="/connexion">Connexion</Link>
          )}
        </div>
        <nav className="nav" aria-label="Navigation principale">
          <NavLink to="/annuaire">Annuaire</NavLink>
          {user?.role === 'prestataire' && <NavLink to="/espace">Ma fiche</NavLink>}
          {user?.role === 'agent' && <NavLink to="/espace">Recensement</NavLink>}
          {user?.role === 'admin' && <NavLink to="/admin">Administration</NavLink>}
        </nav>
      </header>
      {!enLigne && <div className="bandeau-hors-ligne" role="status">Hors ligne : les brouillons restent sur l’appareil.</div>}
      <main id="contenu" className="contenu">
        <Outlet />
      </main>
      <footer className="pied">
        <p>FiLa, un service d’ATAABA Expertise.</p>
      </footer>
    </>
  );
}
