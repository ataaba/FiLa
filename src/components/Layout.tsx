import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useEnLigne } from '../lib/useEnLigne';
import Icon, { type NomIcone } from './Icon';

interface Onglet { to: string; libelle: string; icone: NomIcone; }

export default function Layout() {
  const { user, deconnecter } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const enLigne = useEnLigne();

  const onglets: Onglet[] = [
    { to: '/', libelle: 'Accueil', icone: 'home' },
    { to: '/annuaire', libelle: 'Annuaire', icone: 'search' },
  ];
  if (user?.role === 'prestataire') onglets.push({ to: '/espace', libelle: 'Ma fiche', icone: 'store' });
  if (user?.role === 'agent') onglets.push({ to: '/espace', libelle: 'Recensement', icone: 'pin' });
  if (user?.role === 'admin') onglets.push({ to: '/admin', libelle: 'Admin', icone: 'shield' });
  onglets.push(user
    ? { to: '/espace', libelle: 'Profil', icone: 'user' }
    : { to: '/connexion', libelle: 'Connexion', icone: 'user' });

  return (
    <div className="app" data-route={location.pathname.split('/')[1] || 'accueil'}>
      <a className="lien-evitement" href="#contenu">Aller au contenu</a>
      <header className="entete">
        <div className="entete-ligne">
          <Link to="/" className="marque" aria-label="FiLa, accueil">
            <img src="/logo.svg" alt="FiLa" className="logo" />
          </Link>
          <nav className="nav-bureau" aria-label="Navigation principale">
            {onglets.slice(0, -1).map((o) => (
              <NavLink key={o.to + o.libelle} to={o.to} end={o.to === '/'}>{o.libelle}</NavLink>
            ))}
          </nav>
          {user ? (
            <button className="btn-discret deconnexion" onClick={() => { deconnecter(); navigate('/'); }}>
              <Icon nom="logout" size={18} /><span>Quitter</span>
            </button>
          ) : (
            <Link className="btn-or" to="/connexion">Connexion</Link>
          )}
        </div>
      </header>

      {!enLigne && <div className="bandeau-hors-ligne" role="status">Hors ligne : les brouillons restent sur l’appareil.</div>}

      <main id="contenu" className="contenu">
        <div key={location.pathname} className="page-anim">
          <Outlet />
        </div>
      </main>

      <nav className="tabbar" aria-label="Navigation mobile">
        {onglets.map((o) => (
          <NavLink key={o.to + o.libelle} to={o.to} end={o.to === '/'} className="tab">
            <Icon nom={o.icone} size={22} />
            <span>{o.libelle}</span>
          </NavLink>
        ))}
      </nav>

      <footer className="pied">
        <img src="/logo-mark.svg" alt="" className="pied-logo" />
        <p>FiLa, un service d’ATAABA Expertise</p>
      </footer>
    </div>
  );
}
